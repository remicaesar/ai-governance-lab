import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import mapJson from "@/data/signal-map/v1.json";
import crosswalkJson from "@/data/frameworks/crosswalk.json";
import { ANNEX_III_AREAS, QUESTIONS, screen, type ScreeningAnswers, type ScreeningResult } from "@/lib/assessment/classification";
import { CORPORA } from "@/lib/corpus";
import { DETECTORS } from "@/lib/repo-scan/detectors/registry";
import { APPROVAL_CALL_DETECTOR } from "@/lib/repo-scan/detectors/oversight";
import { DATA_FLOW_DETECTOR, GATE_PATH_DETECTOR, MODEL_CALL_LOG_DETECTOR, buildCallGraphFindings } from "@/lib/repo-scan/callgraph";
import { detectApprovalCalls, detectFile } from "@/lib/repo-scan/scan";
import { FINDING_CATEGORIES, type RawFinding } from "@/lib/repo-scan/types";
import { CROSSWALK, SIGNAL_MAP, crosswalkWithStatus, entryApplies, registryCategories, signalMapWithStatus, signalMatches } from "@/lib/signal-map";
import { crosswalkFileSchema, signalMapFileSchema } from "@/lib/signal-map/schema";
import { FRAMEWORK_IDS, frameworkEntry, frameworkList } from "@/lib/signal-map/frameworks";
import { renderSignalMapView, SIGNAL_MAP_VIEW_PATH } from "@/lib/signal-map/view";
import { signalMapWithStatusFromDb } from "@/lib/services/signal-map";
import { upsertProvisionChecks } from "@/lib/services/provisions";
import { covers, parseProvisions } from "@/lib/sources/provisions";
import sourcesFile from "@/data/seed/sources.json";
import { memoryDb } from "./helpers";

/**
 * The obligation-to-signal map v1 and the crosswalk scaffold (detection
 * research plan §5.3, §5.4; milestone M7). The map is lab interpretation
 * (a draft view): these tests hold it to the corpus, the Library and the
 * detector registry, never to a view of the law.
 */

const chunkIds = new Set(CORPORA.flatMap((c) => c.chunks.map((k) => k.chunkId)));
const seedIds = new Set((sourcesFile as { sources: { id: string }[] }).sources.map((s) => s.id));

/**
 * One fictional file per signal the map names (category|subject pattern): the
 * real detectors must report a finding that the signal matches. A signal with
 * no fixture here fails the test, so a map entry can never name a signal the
 * scanner does not produce.
 */
const pkg = (deps: Record<string, string>) => JSON.stringify({ name: "fixture", dependencies: deps }, null, 2);
const FIXTURES: Record<string, { path: string; text: string }[]> = {
  "logging|tracing:*": [{ path: "package.json", text: pkg({ langfuse: "^3.0.0" }) }],
  "logging|logging:*": [{ path: "package.json", text: pkg({ pino: "^9.0.0" }) }],
  "logging|audit-log": [{ path: "src/audit.ts", text: "export function record(entry: Entry) {\n  auditLog.push(entry);\n}\n" }],
  "data|retention": [{ path: "config/app.yaml", text: "log_retention_days: 180\n" }],
  "data|personal-data:*": [{ path: "db/schema.sql", text: "CREATE TABLE applicants (\n  email TEXT,\n  id INTEGER\n);\n" }],
  "data|personal-data:special_category": [{ path: "db/schema.sql", text: "CREATE TABLE applicants (\n  ethnicity TEXT\n);\n" }],
  "oversight|approval-gate:*": [{ path: "src/review.ts", text: "export async function requireHumanReview(id: string): Promise<boolean> {\n  return queue.ask(id);\n}\n" }],
  "oversight|approval-call:*": [
    { path: "src/review.ts", text: "export async function requireHumanReview(id: string): Promise<boolean> {\n  return queue.ask(id);\n}\n" },
    { path: "src/refund.ts", text: "export async function refund(id: string) {\n  if (!(await requireHumanReview(id))) return;\n  await pay(id);\n}\n" },
  ],
  "oversight|gated-path:*": [
    { path: "src/review.ts", text: "export async function requireHumanReview(id: string): Promise<boolean> {\n  return queue.ask(id);\n}\n" },
    { path: "src/tools.ts", text: 'server.registerTool("refund", {}, async ({ id }) => {\n  if (!(await requireHumanReview(id))) return;\n  await stripe.refunds.create({ charge: id });\n});\n' },
  ],
  "oversight|ungated-path:*": [{ path: "src/tools.ts", text: 'server.registerTool("refund", {}, async ({ id }) => {\n  await stripe.refunds.create({ charge: id });\n});\n' }],
  "data|personal-data-to-provider:*": [
    { path: "src/llm.ts", text: 'import Anthropic from "@anthropic-ai/sdk";\nconst client = new Anthropic();\nexport async function greet(user: { email: string }) {\n  return client.messages.create({ model: "m", max_tokens: 9, messages: [{ role: "user", content: user.email }] });\n}\n' },
  ],
  "logging|model-call-logged:*": [
    { path: "src/llm.ts", text: 'import OpenAI from "openai";\nconst client = new OpenAI();\nexport async function ask(q: string) {\n  const r = await client.responses.create({ model: "m", input: q });\n  logger.info({ id: r.id });\n  return r;\n}\n' },
  ],
  "logging|model-call-unlogged:*": [
    { path: "src/llm.ts", text: 'import OpenAI from "openai";\nconst client = new OpenAI();\nexport async function ask(q: string) {\n  return client.responses.create({ model: "m", input: q });\n}\n' },
  ],
  "oversight|kill-switch": [{ path: "src/agent.ts", text: 'export function run() {\n  if (process.env.AI_ENABLED !== "true") return null;\n  return loop();\n}\n' }],
  "evaluation|eval:*": [{ path: "package.json", text: pkg({ promptfoo: "^0.100.0" }) }],
  "model|model-card": [{ path: "MODEL_CARD.md", text: "# Model card\n\nIntended use: fictional.\n" }],
  "model|datasheet": [{ path: "DATASHEET.md", text: "# Datasheet\n\nFictional data set.\n" }],
  "model|ml:*": [{ path: "requirements.txt", text: "scikit-learn==1.5.0\n" }],
  "model|ml-training": [{ path: "train.py", text: "from sklearn.linear_model import LogisticRegression\nclf = LogisticRegression()\nclf.fit(X, y)\n" }],
  "model|ml-inference": [{ path: "score.py", text: "from sklearn.linear_model import LogisticRegression\np = clf.predict_proba(X)\n" }],
  "model|model:*": [{ path: "load.py", text: 'from transformers import AutoModel\nm = AutoModel.from_pretrained("example-org/example-model")\n' }],
  "guardrail|guardrail:*": [{ path: "requirements.txt", text: "guardrails-ai==0.5.0\n" }],
  "monitoring|monitoring:*": [{ path: "requirements.txt", text: "evidently==0.4.0\n" }],
  "disclosure|ai-disclosure": [{ path: "src/chat.ts", text: 'export const NOTICE = "You are chatting with an AI assistant.";\n' }],
  "disclosure|ai-content-label": [{ path: "src/label.ts", text: 'export const LABEL = "This summary was generated by AI.";\n' }],
  "provenance|content-provenance:*": [{ path: "requirements.txt", text: "c2pa-python==0.5.0\n" }],
  "biometric|biometric:*": [{ path: "requirements.txt", text: "deepface==0.0.90\n" }],
  "decision|threshold:*": [{ path: "src/decide.ts", text: "export function decide(score: number) {\n  if (score > APPROVAL_THRESHOLD) return approve();\n  return decline();\n}\n" }],
  "provider|*": [{ path: "package.json", text: pkg({ openai: "^5.0.0" }) }],
  "framework|*": [{ path: "package.json", text: pkg({ langchain: "^0.3.0" }) }],
  "provider|model:*": [{ path: "src/llm.ts", text: 'export const MODEL = "gpt-4o-mini";\nconst r = await client.responses.create({ model: MODEL });\n' }],
  "provider|trust-remote-code": [{ path: "load.py", text: 'from transformers import AutoModel\nm = AutoModel.from_pretrained("example-org/example-model", trust_remote_code=True)\n' }],
  "provider|model-load:*": [{ path: "load.py", text: 'import torch\nweights = torch.load("weights.pt")\n' }],
  "provider|model-artifact": [{ path: "models/classifier.pkl", text: "not really a pickle" }],
  "mcp|mcp-server:*": [{ path: ".mcp.json", text: JSON.stringify({ mcpServers: { files: { command: "npx", args: ["files-server"] } } }, null, 2) }],
  "mcp|mcp-sdk": [{ path: "package.json", text: pkg({ "@modelcontextprotocol/sdk": "^1.0.0" }) }],
  "tool|tool:*": [{ path: "src/tools.ts", text: 'server.registerTool("delete_record", { description: "Deletes a record" }, handler);\n' }],
  "tool|action:payment": [{ path: "src/pay.ts", text: "export async function refund(charge: string) {\n  await stripe.refunds.create({ charge });\n}\n" }],
  "tool|payments:stripe": [{ path: "package.json", text: pkg({ stripe: "^17.0.0" }) }],
  "agent|agent-loop": [{ path: "src/loop.ts", text: 'while (response.stop_reason === "tool_use") {\n  response = await step(response);\n}\n' }],
  "prompt|system-prompt": [{ path: "src/prompt.ts", text: 'export const SYSTEM_PROMPT = "You are a careful assistant who answers questions about refunds.";\n' }],
  "prompt|prompt-template": [{ path: "prompts/answer.prompt", text: "Answer the customer's question politely using the context below.\n" }],
  "vector_store|*": [{ path: ".env.example", text: "PINECONE_API_KEY=\n" }],
  "infrastructure|iac:*": [{ path: "infra/main.tf", text: 'resource "aws_bedrock_guardrail" "g" {\n  name = "fixture"\n}\n' }],
};

/** Runs the real scanner over a fixture: every detector for each file, then the scan-level approval-call and gate-path (call graph, M11a) passes. */
async function scanFixture(files: { path: string; text: string }[]): Promise<RawFinding[]> {
  const findings = files.flatMap((f) => detectFile(f.path, f.text));
  const { calls } = detectApprovalCalls(findings, files.map((f) => ({ path: f.path, lines: f.text.split("\n") })));
  const graph = await buildCallGraphFindings(files, [...findings, ...calls]);
  return [...findings, ...calls, ...graph.findings];
}

const signalKey = (s: { category: string; subject: string }) => `${s.category}|${s.subject}`;

describe("signal map v1: format and content", () => {
  it("parses against its schema, with about 25 uniquely named entries (plan §5.3)", () => {
    const map = signalMapFileSchema.parse(mapJson);
    expect(map.entries.length).toBeGreaterThanOrEqual(24);
    expect(map.entries.length).toBeLessThanOrEqual(30);
    expect(new Set(map.entries.map((e) => e.id)).size).toBe(map.entries.length);
    expect(SIGNAL_MAP.entries.map((e) => e.id)).toEqual(map.entries.map((e) => e.id));
  });

  it("is labelled a draft view of lab interpretation, and every entry says what absence does not prove", () => {
    expect(SIGNAL_MAP.draftView).toBe(true);
    expect(SIGNAL_MAP.interpretation).toMatch(/interpretation/i);
    expect(SIGNAL_MAP.absenceRule).toMatch(/absence/i);
    for (const e of SIGNAL_MAP.entries) {
      expect(e.interpretation.length, e.id).toBeGreaterThan(40);
      expect(e.presenceMeans.length, e.id).toBeGreaterThan(20);
      expect(e.absenceDoesNotProve.length, e.id).toBeGreaterThan(20);
      expect(e.evidence.length, e.id).toBeGreaterThan(0);
    }
  });

  it("refuses an entry with no provision at all, a change naming a signal the entry does not list, and an equivalence edge", () => {
    const e = SIGNAL_MAP.entries.find((x) => x.signals.length > 0)!;
    const bad = (entry: object) => signalMapFileSchema.safeParse({ ...mapJson, entries: [entry] }).success;
    expect(bad(e)).toBe(true);
    expect(bad({ ...e, provisions: [], notYetInCorpus: [] })).toBe(false);
    expect(bad({ ...e, changesToRate: [{ change: "removed", signals: ["logging|nonexistent-subject"], note: "x" }] })).toBe(false);
    expect(bad({ ...e, appliesIf: { ...e.appliesIf, tier: "screening-answers", answers: [{ question: "d_personal_data", oneOf: ["yes"] }] } })).toBe(false);
    expect(bad({ ...e, owasp: ["LLM01: Prompt Injection"] })).toBe(false);
    // An OWASP LLM id carries its edition: the 2026 list renumbered the 2025 items, so a bare "LLM01" is ambiguous.
    expect(bad({ ...e, owasp: ["LLM01"] })).toBe(false);
    expect(bad({ ...e, owasp: ["LLM01:2025", "ASI01"] })).toBe(true);
    expect(bad({ ...e, draftView: false })).toBe(false);
    const edge = CROSSWALK.edges[0];
    expect(crosswalkFileSchema.safeParse({ ...crosswalkJson, edges: [{ ...edge, relation: "equivalent" }] }).success).toBe(false);
  });
});

describe("signal map v1: every provision is in the corpus or in the Library", () => {
  it("cites only provisions the corpus holds, by chunk id", () => {
    for (const e of SIGNAL_MAP.entries) for (const p of e.provisions) expect(chunkIds.has(p), `${e.id}: ${p}`).toBe(true);
    expect(SIGNAL_MAP.entries.filter((e) => e.provisions.length > 0).length).toBeGreaterThanOrEqual(15);
  });

  it("names a provision the corpus lacks only as not yet in the corpus: an existing Library record, a parsable reference, never cited", () => {
    for (const e of SIGNAL_MAP.entries) {
      for (const g of e.notYetInCorpus) {
        expect(seedIds.has(g.sourceId), `${e.id}: ${g.sourceId}`).toBe(true);
        // A reference parses as one, or is empty: the whole record, for a record that names no provision.
        if (g.reference !== "") expect(parseProvisions(g.reference).structured, `${e.id}: ${g.reference}`).toBe(true);
        // If the corpus already holds it, it must be cited instead.
        expect(chunkIds.has(`${g.sourceId}#${g.reference}`), `${e.id}: ${g.reference} is in the corpus`).toBe(false);
      }
    }
  });

  it("stores no status: the schemas refuse a status on the file, an entry, a named provision, a crosswalk node and an edge", () => {
    const e = SIGNAL_MAP.entries.find((x) => x.notYetInCorpus.length > 0)!;
    const mapWith = (over: object) => signalMapFileSchema.safeParse({ ...mapJson, ...over }).success;
    expect(mapWith({})).toBe(true);
    expect(mapWith({ status: "VERIFIED" })).toBe(false);
    expect(mapWith({ entries: [{ ...e, status: "VERIFIED" }] })).toBe(false);
    expect(mapWith({ entries: [{ ...e, notYetInCorpus: [{ ...e.notYetInCorpus[0], verificationStatus: "VERIFIED" }] }] })).toBe(false);
    const cwWith = (over: object) => crosswalkFileSchema.safeParse({ ...crosswalkJson, ...over }).success;
    expect(cwWith({})).toBe(true);
    expect(cwWith({ nodes: CROSSWALK.nodes.map((n, i) => (i === 0 ? { ...n, status: "VERIFIED" } : n)) })).toBe(false);
    expect(cwWith({ edges: [{ ...CROSSWALK.edges[0], status: "VERIFIED" }] })).toBe(false);
  });

  it("reads each provision's status from the Library's reference data: the statuses the seed's recorded checks give", () => {
    const withStatus = signalMapWithStatus().entries;
    const cited = (id: string, ref: string) => withStatus.find((e) => e.id === id)!.provisions.find((x) => x.reference === ref)!.status;
    const named = (id: string, sourceId: string, ref: string) => withStatus.find((e) => e.id === id)!.notYetInCorpus.find((x) => x.sourceId === sourceId && x.reference === ref)!.status;
    // data/seed/sources.json, eu-ai-act-2024-1689: "Art. 10(1)" REQUIRES_UPDATE, "Art. 11(1)" REQUIRES_UPDATE, "Art. 72(3)" REQUIRES_UPDATE,
    // "Art. 12(1)-(3)" VERIFIED (agent re-check of 2026-12-10, aigl-edu-aiact-core).
    expect(cited("aia-10-data-governance", "Art. 10(1)")).toBe("REQUIRES_UPDATE");
    expect(cited("aia-11-technical-documentation", "Art. 11(1)")).toBe("REQUIRES_UPDATE");
    expect(cited("aia-72-post-market-monitoring", "Art. 72(3)")).toBe("REQUIRES_UPDATE");
    expect(cited("aia-12-logging", "Art. 12(1)")).toBe("VERIFIED");
    // The same record checks "Art. 50(1)-(2)" and "Art. 26(1),(2),(4),(5),(6)" as verified.
    expect(named("aia-50-1-interaction-disclosure", "eu-ai-act-2024-1689", "Art. 50(1)")).toBe("VERIFIED");
    expect(named("aia-26-1-deployer-instructions", "eu-ai-act-2024-1689", "Art. 26(1)")).toBe("VERIFIED");
    // cjeu-c-634-21 checks "GDPR Art. 22(1)"; us-nyc-ll144-aedt names no provision.
    expect(named("gdpr-22-automated-decisions", "cjeu-c-634-21", "GDPR Art. 22(1)")).toBe("VERIFIED");
    // Corpus v2 (M12): GDPR and CRA provisions are cited. The GDPR record's Art. 22(1)-(4) check (2026-11-01) is VERIFIED;
    // the corpus v2 checks (CRA Art. 12) are agent proposals, so UNVERIFIED. GDPR Arts. 5 and 28 were re-checked by an agent
    // on 2026-12-10 (aigl-edu-week6, counsel to re-check) and are VERIFIED.
    expect(cited("gdpr-22-automated-decisions", "Art. 22(1)")).toBe("VERIFIED");
    expect(cited("retention-and-deletion", "Art. 5(1)(e)")).toBe("VERIFIED");
    expect(cited("gdpr-personal-data-to-providers", "Art. 28(1)")).toBe("VERIFIED");
    expect(cited("aia-15-robustness-cybersecurity", "Art. 12(1)")).toBe("UNVERIFIED");
    expect(cited("aia-annex-iv-third-party-components", "Annex I Part II(1)")).toBe("UNVERIFIED");
    expect(named("annex-iii-4-employment", "us-nyc-ll144-aedt", "")).toBe("UNVERIFIED");
    for (const e of withStatus) expect(e.citable, e.id).toBe(e.provisions.length > 0);
  });

  /**
   * The provisions each row of the plan's §5.3 table names (the plan, as the
   * M7 brief restates it), on the Library record that holds them. Where the
   * plan names an instrument only (ECOA, Regulation B, Colorado SB26-189,
   * CJEU C-634/21), the reference is the provision that record names in
   * data/seed/sources.json; NYC LL144's record names none, so it is the whole
   * record (""). Row 25 names "Art. 4 as replaced": the seed's AI Act record
   * says Art. 4 was replaced by Regulation (EU) 2026/1744 Art. 1(5). A row
   * may be split across entries (row 21): the entries together cover it.
   */
  const AIA = "eu-ai-act-2024-1689";
  const GDPR = "eu-gdpr-2016-679";
  const CO = "us-colorado-sb26-189";
  const PLAN_ROWS: Record<number, { provisions: [string, string][]; owasp?: string[] }> = {
    1: { provisions: [[AIA, "Art. 12(1)-(2)"], [AIA, "Art. 19(1)"], [AIA, "Art. 26(6)"]] },
    2: { provisions: [[AIA, "Art. 14(4)(d)-(e)"]] },
    3: { provisions: [[AIA, "Art. 14(4)(b)-(c)"], [AIA, "Art. 13(3)(b)(iv)"]] },
    4: { provisions: [[AIA, "Art. 15(1), (3)"], [AIA, "Art. 13(3)(b)(ii)"], [AIA, "Annex IV point 2(g)"]] },
    5: { provisions: [[AIA, "Art. 15(4)-(5)"], ["eu-cra-2024-2847", "Art. 12"]], owasp: ["LLM01:2025", "LLM05:2025", "LLM06:2025", "ASI01", "ASI02", "ASI03", "ASI04", "ASI05"] },
    6: { provisions: [[AIA, "Art. 10(2)-(4)"], [AIA, "Art. 4a"]] },
    7: { provisions: [[AIA, "Art. 11"], [AIA, "Annex IV point 1"], [AIA, "Annex IV point 2"], [AIA, "Annex IV point 3"], [AIA, "Annex IV point 4"], [AIA, "Annex IV point 5"], [AIA, "Annex IV point 6"]] },
    8: { provisions: [[AIA, "Annex IV point 2(a)"], ["eu-cra-2024-2847", "Annex I Part II(1)"]] },
    9: { provisions: [[AIA, "Art. 50(1)"]] },
    10: { provisions: [[AIA, "Art. 50(2)"]] },
    11: { provisions: [[AIA, "Art. 5(1)(f)-(g)"], [AIA, "Art. 50(3)"], [AIA, "Annex III point 1"]] },
    12: { provisions: [[AIA, "Annex III point 5(b)"], ["eu-ccd2-2023-2225", "Art. 18"], ["us-ecoa-15-usc-1691", "Sec. 1691(a)"], ["us-ecoa-15-usc-1691", "Sec. 1691(d)(2)"], ["us-reg-b-12-cfr-1002", "Sec. 1002.9"], [CO, "Sec. 1"]] },
    13: { provisions: [[AIA, "Annex III point 4"], ["us-nyc-ll144-aedt", ""]] },
    14: { provisions: [[AIA, "Art. 72"]] },
    15: { provisions: [[AIA, "Art. 73"]] },
    16: { provisions: [[AIA, "Art. 3(23)"], [AIA, "Art. 25(1)"], [AIA, "Art. 43(4)"]] },
    17: { provisions: [[AIA, "Art. 53(1)(a)-(d)"]] },
    18: { provisions: [[AIA, "Art. 26(1)"]] },
    19: { provisions: [[GDPR, "Art. 28"], [GDPR, "Arts. 44-49"]] },
    20: { provisions: [[GDPR, "Art. 22"], ["cjeu-c-634-21", "GDPR Art. 22(1)"], [CO, "Sec. 1"]] },
    21: { provisions: [[GDPR, "Art. 5(1)(e)"], [CO, "Sec. 1"]] },
    22: { provisions: [], owasp: ["LLM01:2025", "LLM07:2025"] },
    23: { provisions: [], owasp: ["LLM06:2025", "ASI02", "ASI03"] },
    24: { provisions: [], owasp: ["LLM03:2025", "ASI04"] },
    25: { provisions: [["eu-ai-omnibus-2026-1744", "Art. 1(5)"]] },
  };

  it("names every provision and OWASP id its row of the plan's §5.3 table gives, cited or not yet in the corpus", () => {
    const overlap = (x: string, y: string) => covers(x, y) || covers(y, x);
    expect(Object.keys(PLAN_ROWS).length).toBe(25);
    for (const e of SIGNAL_MAP.entries) expect(e.draftView, e.id).toBe(true);
    for (const [rowNo, row] of Object.entries(PLAN_ROWS)) {
      const entries = SIGNAL_MAP.entries.filter((e) => e.planRow === Number(rowNo));
      expect(entries.length, `row ${rowNo}`).toBeGreaterThan(0);
      const named = entries.flatMap((e) => [...e.provisions.map((c) => c.split("#") as [string, string]), ...e.notYetInCorpus.map((g) => [g.sourceId, g.reference] as [string, string])]);
      for (const [sourceId, ref] of row.provisions) {
        const onRecord = named.filter(([sid]) => sid === sourceId).map(([, r]) => r);
        if (ref === "") expect(onRecord, `row ${rowNo}: ${sourceId} (whole record)`).toContain("");
        else {
          const refs = onRecord.flatMap((r) => (r === "" ? [] : parseProvisions(r).refs));
          for (const x of parseProvisions(ref).refs) expect(refs.some((y) => overlap(x, y)), `row ${rowNo}: ${sourceId} ${x}`).toBe(true);
        }
      }
      expect(entries.flatMap((e) => e.owasp), `row ${rowNo}`).toEqual(expect.arrayContaining(row.owasp ?? []));
    }
  });

  it("reads the statuses from a study database, so a sign-off recorded in the app shows at once", () => {
    const db = memoryDb();
    const before = signalMapWithStatusFromDb(db).entries.find((e) => e.id === "aia-12-logging")!;
    const p = before.provisions.find((x) => x.chunkId.endsWith("#Art. 12(1)"))!;
    expect(p.status).toBe("VERIFIED");
    upsertProvisionChecks(db, "eu-ai-act-2024-1689", [{ provision: "Art. 12(1)", status: "REQUIRES_UPDATE", note: "Fictional re-check recorded by this test only.", verifiedBy: "Test owner", verifiedDate: "2026-12-11" }]);
    const after = signalMapWithStatusFromDb(db).entries.find((e) => e.id === "aia-12-logging")!;
    expect(after.provisions.find((x) => x.chunkId.endsWith("#Art. 12(1)"))!.status).toBe("REQUIRES_UPDATE");
  });
});

describe("signal map v1: every signal and category is in the detector registry", () => {
  const registryIds = new Set([...DETECTORS.map((d) => d.id), APPROVAL_CALL_DETECTOR.id, GATE_PATH_DETECTOR.id, DATA_FLOW_DETECTOR.id, MODEL_CALL_LOG_DETECTOR.id]);

  it("names only finding categories that a registered detector declares", () => {
    const declared = registryCategories();
    expect(declared.size).toBe(FINDING_CATEGORIES.length);
    for (const e of SIGNAL_MAP.entries) for (const s of e.signals) expect(declared.has(s.category), `${e.id}: ${s.category}`).toBe(true);
  });

  it("names only signals the real detectors report: each has a fixture that produces a matching finding", async () => {
    const used = new Set(SIGNAL_MAP.entries.flatMap((e) => e.signals.map(signalKey)));
    for (const key of used) {
      const fixture = FIXTURES[key];
      expect(fixture, `no fixture for signal ${key}`).toBeDefined();
      const [category, subject] = key.split("|");
      const findings = await scanFixture(fixture);
      const hit = findings.find((f) => signalMatches({ category: category as RawFinding["category"], subject }, f));
      expect(hit, `${key}: ${JSON.stringify(findings.map((f) => `${f.detectorId} ${f.category} ${f.subject}`))}`).toBeDefined();
      expect(registryIds.has(hit!.detectorId)).toBe(true);
    }
    for (const key of Object.keys(FIXTURES)) expect(used.has(key), `fixture ${key} is not used by any entry`).toBe(true);
  });

  it("matches a subject exactly, or by prefix when the pattern ends in *, and never across categories", () => {
    const f = { category: "logging", subject: "tracing:langfuse" } as const;
    expect(signalMatches({ category: "logging", subject: "tracing:*" }, f)).toBe(true);
    expect(signalMatches({ category: "logging", subject: "tracing:langfuse" }, f)).toBe(true);
    expect(signalMatches({ category: "logging", subject: "tracing" }, f)).toBe(false);
    expect(signalMatches({ category: "monitoring", subject: "tracing:*" }, f)).toBe(false);
    expect(signalMatches({ category: "logging", subject: "*" }, f)).toBe(true);
  });

  it("says where no detector reports what the plan names, instead of naming a signal that does not exist", () => {
    for (const e of SIGNAL_MAP.entries) if (e.signals.length === 0) expect(e.detectorGaps.length + (e.noCodeSignal ? 1 : 0), e.id).toBeGreaterThan(0);
    const literacy = SIGNAL_MAP.entries.find((e) => e.id === "aia-4-ai-literacy")!;
    expect(literacy.signals).toEqual([]);
    expect(literacy.noCodeSignal).toBeTruthy();
  });
});

describe("signal map v1: applies-if conditions are screening facts", () => {
  it("names only screening questions that exist, with answers they accept", () => {
    for (const e of SIGNAL_MAP.entries) {
      for (const a of e.appliesIf.answers) {
        const q = QUESTIONS.find((x) => x.id === a.question);
        expect(q, `${e.id}: ${a.question}`).toBeDefined();
        const allowed: string[] = q!.kind === "select" ? ANNEX_III_AREAS.map((x) => x.value) : ["yes", "no", "na"];
        for (const v of a.oneOf) expect(allowed, `${e.id}: ${a.question}=${v}`).toContain(v);
      }
    }
  });

  const screening = (over: Partial<ScreeningResult> = {}): ScreeningResult =>
    ({
      rulesetVersion: "test",
      disclaimer: "",
      applicability: "indicated",
      roles: { provider: "indicated", deployer: "not_indicated_on_answers", notes: [] },
      prohibited: { status: "not_indicated_on_answers", flags: [] },
      highRisk: { status: "indicated", route: null, findings: [], applicationDate: null },
      transparency: [],
      gpai: [],
      privacy: [],
      sectoral: [],
      outstandingQuestions: [],
      ...over,
    }) as ScreeningResult;
  const entry = (id: string) => SIGNAL_MAP.entries.find((e) => e.id === id)!;

  it("applies a high-risk provider duty to a screened high-risk provider, and not to a system screened out", () => {
    expect(entryApplies(entry("aia-12-logging"), screening(), {})).toBe("indicated");
    expect(entryApplies(entry("aia-12-logging"), screening({ highRisk: { status: "not_indicated_on_answers", route: null, findings: [], applicationDate: null } }), {})).toBe("not_indicated_on_answers");
    expect(entryApplies(entry("aia-12-logging"), screening({ highRisk: { status: "undetermined", route: null, findings: [], applicationDate: null } }), {})).toBe("undetermined");
  });

  it("reads the role from the screening: a deployer-only duty does not apply to a provider that does not deploy", () => {
    expect(entryApplies(entry("aia-26-1-deployer-instructions"), screening(), {})).toBe("not_indicated_on_answers");
    expect(entryApplies(entry("aia-26-1-deployer-instructions"), screening({ roles: { provider: "not_indicated_on_answers", deployer: "indicated", notes: [] } }), {})).toBe("indicated");
  });

  it("reads screening answers: the interaction disclosure needs a system that interacts with people", () => {
    const anyTier = screening({ highRisk: { status: "not_indicated_on_answers", route: null, findings: [], applicationDate: null } });
    const answers: ScreeningAnswers = { t_interacts: "yes" };
    expect(entryApplies(entry("aia-50-1-interaction-disclosure"), anyTier, answers)).toBe("indicated");
    expect(entryApplies(entry("aia-50-1-interaction-disclosure"), anyTier, { t_interacts: "no" })).toBe("not_indicated_on_answers");
    expect(entryApplies(entry("aia-50-1-interaction-disclosure"), anyTier, {})).toBe("undetermined");
  });

  it("applies an obligation outside the AI Act on its own screening facts: a rule-based credit engine still meets GDPR Art. 22", () => {
    const notAi = screening({ applicability: "not_indicated_on_answers", roles: { provider: "not_indicated_on_answers", deployer: "not_indicated_on_answers", notes: [] }, highRisk: { status: "not_indicated_on_answers", route: null, findings: [], applicationDate: null } });
    const answers: ScreeningAnswers = { is_ai_system: "no", d_personal_data: "yes", d_solely_automated: "yes" };
    expect(entryApplies(entry("gdpr-22-automated-decisions"), notAi, answers)).toBe("indicated");
    expect(entryApplies(entry("gdpr-personal-data-to-providers"), notAi, answers)).toBe("indicated");
    expect(entryApplies(entry("retention-and-deletion"), notAi, answers)).toBe("indicated");
    expect(entryApplies(entry("aia-retention-logs-and-bias-data"), notAi, answers)).toBe("not_indicated_on_answers");
    expect(entryApplies(entry("gdpr-22-automated-decisions"), notAi, { ...answers, d_solely_automated: "no" })).toBe("not_indicated_on_answers");
    // An AI Act entry on the same screening does not apply.
    expect(entryApplies(entry("aia-12-logging"), notAi, answers)).toBe("not_indicated_on_answers");
  });

  it("applies the credit entry on a credit decision the screening records, without the AI Act applying", () => {
    const notAi = screening({ applicability: "not_indicated_on_answers", roles: { provider: "not_indicated_on_answers", deployer: "not_indicated_on_answers", notes: [] } });
    const credit = entry("annex-iii-5b-credit-scoring");
    expect(entryApplies(credit, notAi, { us_nexus: "yes", us_credit_decisions: "yes", s_consumer_credit: "no" })).toBe("indicated");
    expect(entryApplies(credit, notAi, { s_consumer_credit: "yes", us_nexus: "no" })).toBe("indicated");
    expect(entryApplies(credit, notAi, { s_consumer_credit: "no", us_nexus: "yes", us_credit_decisions: "no" })).toBe("not_indicated_on_answers");
    expect(entryApplies(credit, notAi, { us_nexus: "no" })).toBe("undetermined");
  });

  it("does not apply an AI Act high-risk duty to a system outside the AI Act, on the screening's own result", () => {
    // screen() rates the Annex III route on its own (a rule-based Annex III point 5(b) engine is still
    // screened high-risk), so the high-risk tier must also need the AI Act to apply (Art. 2(1), Art. 3(1)).
    // Oracle: AI Act Art. 2(1) and 3(1) — no EU nexus, no AI system or an Art. 2 exclusion means no AI Act duty.
    const inScope: ScreeningAnswers = { nx_placed_in_eu: "yes", nx_deployer_in_eu: "yes", nx_output_in_eu: "yes", is_ai_system: "yes", excluded_scope: "no", role_provider: "yes", role_deployer: "no", hr_annex_i: "no", hr_annex_iii_area: "5", hr_annex_iii_listed: "yes", hr_profiling: "yes", d_personal_data: "yes", d_solely_automated: "yes", s_consumer_credit: "yes", us_nexus: "no" };
    expect(entryApplies(entry("aia-12-logging"), screen(inScope), inScope)).toBe("indicated");
    for (const over of [{ is_ai_system: "no" }, { nx_placed_in_eu: "no", nx_deployer_in_eu: "no", nx_output_in_eu: "no" }, { excluded_scope: "yes" }] satisfies ScreeningAnswers[] as ScreeningAnswers[]) {
      const answers: ScreeningAnswers = { ...inScope, ...over };
      const result = screen(answers);
      expect(result.highRisk.status, JSON.stringify(over)).toBe("indicated");
      for (const e of SIGNAL_MAP.entries.filter((x) => x.appliesIf.tier === "high-risk")) expect(entryApplies(e, result, answers), `${e.id} ${JSON.stringify(over)}`).toBe("not_indicated_on_answers");
      // GDPR Art. 22 does not depend on the AI Act.
      expect(entryApplies(entry("gdpr-22-automated-decisions"), result, answers)).toBe("indicated");
    }
  });

  it("does not apply the credit entry to other Annex III point 5 systems: insurance pricing and public benefits make no credit decision", () => {
    // Annex III point 5 also covers public assistance benefits (5(a)) and life and health insurance pricing (5(c)).
    const area5 = screening({ highRisk: { status: "indicated", route: null, findings: [], applicationDate: null } });
    const credit = entry("annex-iii-5b-credit-scoring");
    const insurancePricing: ScreeningAnswers = { hr_annex_iii_area: "5", hr_annex_iii_listed: "yes", s_consumer_credit: "no", us_nexus: "no" };
    const publicBenefits: ScreeningAnswers = { hr_annex_iii_area: "5", hr_annex_iii_listed: "yes", s_consumer_credit: "no", us_nexus: "no" };
    expect(entryApplies(credit, area5, insurancePricing)).toBe("not_indicated_on_answers");
    expect(entryApplies(credit, area5, publicBenefits)).toBe("not_indicated_on_answers");
  });

  it("applies the biometric entry only on a biometric fact the screening records, not to every AI system in scope", () => {
    // Oracle: the provisions the entry names — Art. 5(1)(f) (emotion recognition at work or in education), Art. 5(1)(g)
    // (biometric categorisation inferring sensitive traits), Art. 50(3) (emotion recognition or biometric categorisation)
    // and Annex III point 1 (biometrics) — each have their own screening question; a system answering no to all of them
    // engages none of them. Driven through the real screen() on an in-scope AI credit scorer.
    const biometric = entry("aia-biometric-emotion");
    const creditScorer: ScreeningAnswers = { nx_placed_in_eu: "yes", nx_deployer_in_eu: "yes", nx_output_in_eu: "yes", is_ai_system: "yes", excluded_scope: "no", role_provider: "yes", role_deployer: "no", p_emotion_work_edu: "no", p_biometric_categorisation: "no", t_emotion_biometric: "no", hr_annex_i: "no", hr_annex_iii_area: "5", hr_annex_iii_listed: "yes", hr_profiling: "yes", s_consumer_credit: "yes", us_nexus: "no" };
    const result = screen(creditScorer);
    expect(result.applicability).toBe("indicated");
    expect(entryApplies(biometric, result, creditScorer)).toBe("not_indicated_on_answers");
    for (const over of [{ p_emotion_work_edu: "yes" }, { p_biometric_categorisation: "yes" }, { t_emotion_biometric: "yes" }, { hr_annex_iii_area: "1" }] satisfies ScreeningAnswers[] as ScreeningAnswers[]) {
      const answers: ScreeningAnswers = { ...creditScorer, ...over };
      expect(entryApplies(biometric, screen(answers), answers), JSON.stringify(over)).toBe("indicated");
    }
    // Still an AI Act entry: no biometric fact makes it apply outside the AI Act.
    const notAi = { ...creditScorer, is_ai_system: "no", t_emotion_biometric: "yes" } as ScreeningAnswers;
    expect(entryApplies(biometric, screen(notAi), notAi)).toBe("not_indicated_on_answers");
  });

  it("applies the GPAI provider duties on a yes to the GPAI-model question within the AI Act's reach, on the screening's own result", () => {
    // Oracle: AI Act Art. 2(1)(a) (placing a GPAI model on the EU market) and Art. 2(3) exclusions; a GPAI model is not an
    // AI system (Art. 3(63) vs 3(1)), so is_ai_system does not gate it.
    const gpai = entry("aia-53-gpai-provider");
    const model: ScreeningAnswers = { nx_placed_in_eu: "yes", nx_deployer_in_eu: "no", nx_output_in_eu: "no", is_ai_system: "unknown", excluded_scope: "no", role_provider: "yes", role_deployer: "no", g_is_gpai_model: "yes" };
    expect(screen(model).applicability).not.toBe("indicated");
    expect(entryApplies(gpai, screen(model), model)).toBe("indicated");
    const no = (over: ScreeningAnswers) => {
      const answers: ScreeningAnswers = { ...model, ...over };
      return entryApplies(gpai, screen(answers), answers);
    };
    expect(no({ g_is_gpai_model: "no" })).toBe("not_indicated_on_answers");
    expect(no({ nx_placed_in_eu: "no", nx_deployer_in_eu: "no", nx_output_in_eu: "no" })).toBe("not_indicated_on_answers");
    expect(no({ excluded_scope: "yes" })).toBe("not_indicated_on_answers");
  });
});

describe("crosswalk scaffold (plan §5.4)", () => {
  it("parses, links only nodes it declares, and asserts no equivalence", () => {
    const cw = crosswalkFileSchema.parse(crosswalkJson);
    const nodes = new Set(cw.nodes.map((n) => n.id));
    expect(nodes.size).toBe(cw.nodes.length);
    expect(cw.edges.length).toBeGreaterThanOrEqual(5);
    for (const e of cw.edges) {
      expect(nodes.has(e.from), e.from).toBe(true);
      expect(nodes.has(e.to), e.to).toBe(true);
      expect(["addresses", "partially addresses", "related"]).toContain(e.relation);
      expect(e.draftView).toBe(true);
    }
  });

  it("covers the AI Act, the CRA, NIST AI RMF, ISO/IEC 42001, OWASP and MITRE ATLAS, each node on its Library record (AI Act and CRA nodes are corpus chunks)", () => {
    const fw = new Set(CROSSWALK.nodes.map((n) => n.framework));
    expect([...fw].sort()).toEqual(["ai-act", "cra", "iso-iec-42001", "mitre-atlas", "nist-ai-rmf", "owasp-agentic", "owasp-llm"]);
    const record: Record<string, string> = { "ai-act": "eu-ai-act-2024-1689", cra: "eu-cra-2024-2847", "nist-ai-rmf": "nist-ai-rmf-1-0", "iso-iec-42001": "iso-iec-42001-2023", "owasp-agentic": "owasp-agentic-top10-2026", "mitre-atlas": "mitre-atlas-2026-11" };
    for (const n of CROSSWALK.nodes) {
      expect(seedIds.has(n.sourceId), n.id).toBe(true);
      if (n.framework === "owasp-llm") expect(n.sourceId, n.id).toBe(`owasp-llm-top10-${n.ref.slice(-4)}`);
      else expect(n.sourceId, n.id).toBe(record[n.framework]);
      if (n.framework === "ai-act" || n.framework === "cra") expect(chunkIds.has(`${n.sourceId}#${n.ref}`), n.id).toBe(true);
      // OWASP, ATLAS and NIST nodes are ids the publisher's list holds, with the title it gives.
      if (["owasp-llm", "owasp-agentic", "mitre-atlas", "nist-ai-rmf"].includes(n.framework)) {
        const f = frameworkEntry(n.ref);
        expect(f, n.id).not.toBeNull();
        expect(f!.list.sourceId, n.id).toBe(n.sourceId);
        if (n.framework !== "nist-ai-rmf") expect(n.title, n.id).toBe(f!.title);
      }
    }
    // The one statutory link is the CRA's "deemed to comply", and it is drawn as a partial link, never an equivalence.
    const cra = CROSSWALK.edges.find((e) => e.from === "cra:Art. 12(1)")!;
    expect(cra).toMatchObject({ to: "ai-act:Art. 15(5)", relation: "partially addresses" });
    expect(cra.note).toMatch(/deemed to comply/);
  });

  it("respects licences (D9(a)): ISO nodes carry an id and a short title and never a quote; NIST quotes are short and attributed", () => {
    for (const n of CROSSWALK.nodes) {
      if (n.title) expect(n.title.length, n.id).toBeLessThanOrEqual(120);
      if (n.framework === "iso-iec-42001") expect(n.quote, n.id).toBeUndefined();
      if (n.quote) {
        expect(n.quote.text.length, n.id).toBeLessThanOrEqual(300);
        expect(n.quote.attribution.length, n.id).toBeGreaterThan(10);
      }
      if (n.framework === "ai-act") expect(n.quote, n.id).toBeUndefined(); // the corpus holds the text
    }
  });

  it("grounds every edge in a published crosswalk it records (with the document hash), the law's own words, or labels it lab interpretation", () => {
    const docs = new Map(CROSSWALK.publishedCrosswalks.map((d) => [d.key, d]));
    for (const e of CROSSWALK.edges) {
      expect(e.basis, `${e.from} -> ${e.to}`).toBeDefined();
      expect(e.check, `${e.from} -> ${e.to}`).toBeDefined();
      if (!e.basis || !e.check) continue;
      if (e.basis.kind === "published-crosswalk") {
        const d = docs.get(e.basis.document);
        expect(d, e.basis.document).toBeDefined();
        expect(d!.sha256).toMatch(/^[0-9a-f]{64}$/);
      } else if (e.basis.kind === "statutory") {
        expect(chunkIds.has(e.basis.chunk), e.basis.chunk).toBe(true);
      } else expect(e.basis.kind).toBe("lab-interpretation");
      expect(e.check.by).toMatch(/counsel to re-check/);
    }
    expect(CROSSWALK.edges.some((e) => e.basis?.kind === "published-crosswalk")).toBe(true);
    expect(CROSSWALK.edges.some((e) => e.basis?.kind === "lab-interpretation")).toBe(true);
  });

  it("quotes a statutory basis verbatim from the corpus chunk it names, and marks the CRA's 'deemed to comply' as statutory", () => {
    const norm = (s: string) => s.replace(/\s+/g, " ").trim();
    const text = new Map(CORPORA.flatMap((c) => c.chunks.map((k) => [k.chunkId, norm(k.text)] as const)));
    const statutory = CROSSWALK.edges.flatMap((e) => (e.basis?.kind === "statutory" ? [{ edge: e, basis: e.basis }] : []));
    expect(statutory.length).toBeGreaterThan(0);
    for (const { edge, basis } of statutory) {
      expect(text.has(basis.chunk), `${edge.from} -> ${edge.to}: ${basis.chunk}`).toBe(true);
      expect(text.get(basis.chunk), `${edge.from} -> ${edge.to}`).toContain(norm(basis.quote));
    }
    // CRA Art. 12(1) (OJ L, 2024/2847): "shall be deemed to comply with the cybersecurity requirements set out in Article 15 of that Regulation".
    const cra = CROSSWALK.edges.find((e) => e.from === "cra:Art. 12(1)" && e.to === "ai-act:Art. 15(5)")!;
    expect(cra.basis).toEqual({
      kind: "statutory",
      chunk: "eu-cra-2024-2847#Art. 12(1)",
      quote: "shall be deemed to comply with the cybersecurity requirements set out in Article 15 of that Regulation",
    });
    expect(cra.relation).toBe("partially addresses");
    const parsed = crosswalkFileSchema.safeParse({
      ...crosswalkJson,
      edges: [{ ...crosswalkJson.edges[0], basis: { kind: "statutory", chunk: "eu-cra-2024-2847#Art. 12(1)" } }],
    });
    expect(parsed.success).toBe(false);
  });

  it("reads node statuses live from the Library, so no node is VERIFIED unless a recorded check makes it so", () => {
    // data/seed/sources.json records "Art. 12(1)-(3)" and "Art. 72(1)-(2),(4)" as VERIFIED (2026-12-10) and "Art. 72(3)" as
    // REQUIRES_UPDATE on the AI Act record.
    const nodes = new Map(crosswalkWithStatus().nodes.map((n) => [n.id, n]));
    expect(nodes.get("ai-act:Art. 12(1)")!.status).toBe("VERIFIED");
    expect(nodes.get("ai-act:Art. 72(2)")!.status).toBe("VERIFIED");
    // ISO/IEC 42001 is a metadata-only, UNVERIFIED record; NIST subcategories are not among its recorded checks.
    for (const n of crosswalkWithStatus().nodes.filter((x) => x.framework !== "ai-act")) expect(n.status, n.id).toBe("UNVERIFIED");
  });
});

describe("the readable view (docs/SIGNAL_MAP_VIEW.md)", () => {
  it("is generated from the map and the crosswalk, and the committed file is up to date (npm run signal-map:view)", () => {
    const committed = fs.readFileSync(path.join(process.cwd(), SIGNAL_MAP_VIEW_PATH), "utf8");
    expect(committed).toBe(renderSignalMapView());
  });

  it("shows every entry, labels the map interpretation and says absence proves nothing", () => {
    const view = renderSignalMapView();
    for (const e of SIGNAL_MAP.entries) expect(view).toContain(`\`${e.id}\``);
    expect(view).toMatch(/draft view/i);
    expect(view).toMatch(/interpretation/i);
    expect(view).toMatch(/absence/i);
  });

  it("names the instrument of every cited provision in the entries table, so a GDPR or CRA article never reads as the AI Act's", () => {
    const rows = new Map(
      renderSignalMapView()
        .split("\n")
        .filter((l) => /^\| \d+ \| `/.test(l))
        .map((l) => [l.match(/`([^`]+)`/)![1], l.split(" | ")[3]] as const),
    );
    expect(rows.get("retention-and-deletion")).toBe("GDPR Art. 5(1)(e) (Verified); GDPR Art. 5(2) (Verified)");
    expect(rows.get("gdpr-22-automated-decisions")).toMatch(/^GDPR Art\. 22\(1\) \(Verified\)/);
    expect(rows.get("aia-retention-logs-and-bias-data")).toMatch(/^AI Act Art\. 19\(1\)/);
    const instrument: Record<string, string> = { "eu-ai-act-2024-1689": "AI Act", "eu-gdpr-2016-679": "GDPR", "eu-cra-2024-2847": "CRA", "eu-pld-2024-2853": "PLD" };
    for (const e of signalMapWithStatus().entries) for (const x of e.provisions) expect(rows.get(e.id), `${e.id} ${x.reference}`).toContain(`${instrument[x.sourceId]} ${x.reference}`);
  });
});

describe("framework ids (M12, data/frameworks/framework-ids.json)", () => {
  it("holds each list as read from its publisher, on a Library record, with its licence and attribution", () => {
    const counts = (key: string, kind?: string) => frameworkList(key).ids.filter((i) => !kind || i.kind === kind || (kind === "technique" && i.kind === "sub-technique")).length;
    expect(counts("owasp-llm-2025")).toBe(10);
    expect(counts("owasp-llm-2026")).toBe(10);
    expect(counts("owasp-agentic-2026")).toBe(10);
    expect(counts("mitre-atlas-2026.11", "tactic")).toBe(16);
    expect(counts("mitre-atlas-2026.11", "technique")).toBe(235);
    expect(counts("mitre-atlas-2026.11", "mitigation")).toBe(44);
    expect(counts("nist-ai-rmf-1.0")).toBe(72);
    const ids = new Set(sourcesFile.sources.map((x) => x.id));
    for (const f of FRAMEWORK_IDS.frameworks) {
      expect(ids.has(f.sourceId), f.key).toBe(true);
      expect(new Set(f.ids.map((i) => i.id)).size, f.key).toBe(f.ids.length);
      expect(f.licence.attribution.length, f.key).toBeGreaterThan(20);
      expect(f.read.by).toMatch(/counsel to re-check/);
    }
    // OWASP is CC BY-SA 4.0: ids and short titles only (D9(a)).
    for (const key of ["owasp-llm-2025", "owasp-llm-2026", "owasp-agentic-2026"]) for (const i of frameworkList(key).ids) expect(i.title!.length, i.id).toBeLessThan(60);
    // The 2026 list renumbers the 2025 items: the same id names a different risk.
    expect(frameworkEntry("LLM06:2025")!.title).toBe("Excessive Agency");
    expect(frameworkEntry("LLM06:2026")!.title).toBe("Unbounded Consumption");
  });

  it("knows every OWASP, ATLAS and NIST id the signal map uses", () => {
    const used = SIGNAL_MAP.entries.flatMap((e) => [...e.owasp, ...e.atlas, ...e.nist].map((id) => [e.id, id] as const));
    expect(used.length).toBeGreaterThan(30);
    for (const [entry, id] of used) expect(frameworkEntry(id), `${entry}: ${id}`).not.toBeNull();
    // The map keeps the 2025 LLM list the plan used.
    for (const e of SIGNAL_MAP.entries) for (const id of e.owasp) if (id.startsWith("LLM")) expect(id, e.id).toMatch(/:2025$/);
    // M12 fills the NIST arrays (empty in v1) and the ATLAS ones.
    expect(SIGNAL_MAP.entries.filter((e) => e.nist.length).length).toBeGreaterThanOrEqual(8);
    expect(SIGNAL_MAP.entries.filter((e) => e.atlas.length).length).toBeGreaterThanOrEqual(8);
  });
});
