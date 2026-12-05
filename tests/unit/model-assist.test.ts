/**
 * M11.5 model assist (docs/ARCHITECTURE.md, "Model assist"). Every test runs
 * without an API key and without the network: the model is a stub that
 * records the request body it was handed and returns canned text.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { listAudit } from "@/lib/services/audit";
import { fullBackup } from "@/lib/services/backup";
import * as c from "@/lib/services/compliance";
import { systemReport } from "@/lib/reports/compliance-report";
import { buildRepoAssessment } from "@/lib/reports/repo-assessment-report";
import { getModelService } from "@/lib/services/llm";
import { MatterStore } from "@/lib/services/matters";
import * as ma from "@/lib/services/model-assist";
import * as ra from "@/lib/services/repo-assessment";
import { main as assistMain, type ModelClient } from "@/scripts/assist";
import { main as keyMain } from "@/scripts/assist-key";
import { assertApiKeyShape } from "@/lib/model-assist/key";
import type { TokenStore } from "@/lib/repo-fetch/token";
import { fakeSecrets } from "./repo-scan-fixtures";
import { memoryDb } from "./helpers";

// All organisations, systems, repositories and people below are fictional.
const ACME = path.join(process.cwd(), "tests", "fixtures", "repos", "acme-support-agent");

async function scanned(db: DB) {
  const org = c.createOrganization(db, { name: "Acme Support Ltd (fictional)", orgType: "fictional", jurisdiction: "UK" });
  const conn = await ra.addConnection(db, { label: "acme-support-agent", localPath: ACME, organizationId: org.id });
  const scan = await ra.runScan(db, conn.id);
  return { org, conn, scan, findings: ra.listFindings(db, scan.id) };
}

/** A stub client: records each body it receives and answers with `reply(body)`. */
function stubClient(reply: (body: ma.AssistRequestBody) => string, opts: { stopReason?: string } = {}) {
  const calls: { body: ma.AssistRequestBody; apiKey: string }[] = [];
  const client: ModelClient = async (body, apiKey) => {
    calls.push({ body: JSON.parse(JSON.stringify(body)), apiKey });
    return { model: body.model, stopReason: opts.stopReason ?? "end_turn", text: reply(body), requestId: "req_stub" };
  };
  return { client, calls };
}

const FAKE_KEY = "sk-ant-api03-" + "FAKEKEY0123456789abcdefghijklmnopqrstuvwxyz";
const memKeyStore = (key: string | null): TokenStore & { value: string | null } => {
  const st = {
    value: key,
    where: "a stub keychain",
    async get() {
      return st.value;
    },
    async set(k: string) {
      st.value = k;
    },
    async clear() {
      const had = st.value !== null;
      st.value = null;
      return had;
    },
  };
  return st;
};

const sentIds = (body: ma.AssistRequestBody) => (JSON.parse(body.messages[0].content).findings as { id: number }[]).map((f) => f.id);

describe("the app never calls a model", () => {
  it("llm.ts still refuses rubric grading and says the assist runs only from the command line", async () => {
    const svc = getModelService();
    expect(svc.status().enabled).toBe(false);
    expect(svc.status()).toMatchObject({ reason: expect.stringMatching(/npm run assist/) });
    await expect(svc.rubricFeedback({ prompt: "p", answer: "a", rubric: [] })).rejects.toThrow(/disabled/);
  });
});

describe("building the request", () => {
  it("is deterministic, minimal (metadata and redacted snippets, no review notes, no repository name or path) and capped", async () => {
    const db = memoryDb();
    const { scan, findings, conn } = await scanned(db);
    ra.reviewFinding(db, findings[0].id, { decision: "rejected", note: "CLIENT-PRIVATE-NOTE do not send" });
    const a = ma.buildAssistRequest(db, scan.id, "group");
    const b = ma.buildAssistRequest(db, scan.id, "group");
    expect(a.text).toBe(b.text);
    expect(a.text).toBe(JSON.stringify(a.body, null, 2));
    expect(a.body.model).toBe(ma.DEFAULT_ASSIST_MODEL);
    expect(a.body.output_config.format.type).toBe("json_schema");
    expect(a.text).not.toContain("CLIENT-PRIVATE-NOTE");
    expect(a.text).not.toContain(conn.label);
    expect(a.text).not.toContain(ACME);
    const sent = JSON.parse(a.body.messages[0].content);
    expect(Object.keys(sent.findings[0]).sort()).toEqual(["basis", "category", "confidence", "detector", "evidence", "id", "lines", "path", "review", "subject"]);
    expect(sent.findings.every((f: { evidence: string }) => f.evidence.length <= 200)).toBe(true);
    // describe sends only confirmed findings
    expect(() => ma.buildAssistRequest(db, scan.id, "describe")).toThrow(/confirmed/);
    ra.reviewFinding(db, findings[1].id, { decision: "confirmed", note: "" });
    expect(sentIds(ma.buildAssistRequest(db, scan.id, "describe").body)).toEqual([findings[1].id]);
    // the model is configurable
    expect(ma.buildAssistRequest(db, scan.id, "questions", { model: "claude-sonnet-5-5" }).body.model).toBe("claude-sonnet-5-5");
  });

  it("never sends a secret, even one stored unredacted by an older scanner", async () => {
    const db = memoryDb();
    const { scan, findings } = await scanned(db);
    const sec = fakeSecrets();
    db.update(s.repoFindings)
      .set({ evidence: `const key = "${sec.anthropic}"; // ${sec.github}`, subject: `aws ${sec.aws}`, filePath: `config/${sec.jwt}.ts` })
      .where(eq(s.repoFindings.id, findings[0].id))
      .run();
    // describe sends confirmed findings only; label (M11c) sends call-graph candidates, not findings (tests/unit/repo-scan-labels.test.ts).
    for (const task of ma.ASSIST_TASKS.filter((t) => t !== "describe" && t !== "label")) {
      const { text } = ma.buildAssistRequest(db, scan.id, task);
      for (const v of Object.values(sec)) expect(text).not.toContain(v);
      expect(text).toContain("[REDACTED]");
    }
  });

  it("caps the number of findings and the size of the request and says how many were left out", async () => {
    const db = memoryDb();
    const { scan, findings } = await scanned(db);
    const extra = Array.from({ length: ma.TASK_CAPS.questions.maxFindings + 5 }, (_, i) => ({ ...findings[0], id: undefined, subject: `extra-${i}`, evidence: "x".repeat(200) }));
    for (const e of extra) db.insert(s.repoFindings).values(e).run();
    const r = ma.buildAssistRequest(db, scan.id, "questions");
    expect(r.findingIds.length).toBeLessThanOrEqual(ma.TASK_CAPS.questions.maxFindings);
    expect(r.omitted).toBe(findings.length + extra.length - r.findingIds.length);
    expect(r.body.messages[0].content.length).toBeLessThanOrEqual(ma.TASK_CAPS.questions.maxChars);
  });
});

describe("validating the model's output", () => {
  it("accepts schema-valid output that names only findings it was sent", async () => {
    const db = memoryDb();
    const { scan } = await scanned(db);
    const req = ma.buildAssistRequest(db, scan.id, "group");
    const ids = req.findingIds;
    const items = ma.parseAssistOutput(req, JSON.stringify({ groups: [{ title: "Model providers", rationale: "Calls to hosted models.", findingIds: ids.slice(0, 2) }] }));
    expect(items).toEqual([{ kind: "group", field: null, title: "Model providers", text: "Calls to hosted models.", findingIds: ids.slice(0, 2) }]);
  });

  it("rejects non-JSON, extra keys (a status, a classification), unknown finding ids and disallowed description fields", async () => {
    const db = memoryDb();
    const { scan, findings } = await scanned(db);
    const req = ma.buildAssistRequest(db, scan.id, "group");
    const id = req.findingIds[0];
    expect(() => ma.parseAssistOutput(req, "Sure! Here are the groups")).toThrow(/not valid JSON/);
    expect(() => ma.parseAssistOutput(req, JSON.stringify({ groups: [{ title: "t", rationale: "r", findingIds: [id], status: "confirmed" }] }))).toThrow(/schema/);
    expect(() => ma.parseAssistOutput(req, JSON.stringify({ groups: [], riskTier: "high-risk" }))).toThrow(/schema/);
    expect(() => ma.parseAssistOutput(req, JSON.stringify({ groups: [{ title: "t", rationale: "r", findingIds: [999999] }] }))).toThrow(/was not sent/);
    ra.reviewFinding(db, findings[0].id, { decision: "confirmed", note: "" });
    const dreq = ma.buildAssistRequest(db, scan.id, "describe");
    for (const field of ["euNexus", "lifecycleStage", "decisionRole", "businessPurpose", "humanOversight"])
      expect(() => ma.parseAssistOutput(dreq, JSON.stringify({ descriptions: [{ field, text: "x", findingIds: [findings[0].id] }] }))).toThrow(/schema/);
  });
});

describe("storing and deciding suggestions", () => {
  async function withSystem(db: DB) {
    const r = await scanned(db);
    const anthropic = r.findings.find((f) => f.subject === "anthropic")!;
    ra.reviewFinding(db, anthropic.id, { decision: "confirmed", note: "" });
    const { systemId } = ra.confirmCandidate(db, r.scan.id, { organizationId: r.org.id, name: "Acme support agent", businessPurpose: "Answers tickets (client's words).", jurisdiction: "UK" });
    return { ...r, anthropic, systemId };
  }

  it("stores suggestions with origin model, pending, and the exact request; nothing else changes", async () => {
    const db = memoryDb();
    const { scan, findings } = await scanned(db);
    const before = { findings: ra.listFindings(db, scan.id), systems: db.select().from(s.aiSystems).all(), cls: db.select().from(s.classifications).all() };
    const req = ma.buildAssistRequest(db, scan.id, "questions");
    const run = ma.recordAssistRun(db, req, { responseModel: "claude-opus-5-5", items: ma.parseAssistOutput(req, JSON.stringify({ questions: [{ question: "Is AGENT_ENABLED checked before each tool call?", why: "Kill-switch finding is inferred.", findingIds: [findings[0].id] }] })) });
    expect(run.request).toBe(req.text);
    expect(run.requestSha256).toBe(req.sha256);
    const list = ma.listSuggestions(db, scan.id);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ origin: "model", status: "pending", kind: "question", runId: run.id });
    expect({ findings: ra.listFindings(db, scan.id), systems: db.select().from(s.aiSystems).all(), cls: db.select().from(s.classifications).all() }).toEqual(before);
    expect(fullBackup(db).data).toHaveProperty("modelSuggestions");
  });

  it("accepting a question copies it into the review note as user-owned text, with an audit row, and never changes a review status", async () => {
    const db = memoryDb();
    const { scan, findings } = await scanned(db);
    const f = findings[0];
    const req = ma.buildAssistRequest(db, scan.id, "questions");
    ma.recordAssistRun(db, req, { responseModel: "claude-opus-5-5", items: [{ kind: "question", field: null, title: "", text: "Who approves refunds above the limit?", findingIds: [f.id] }] });
    const item = ma.listSuggestions(db, scan.id)[0];
    const accepted = ma.acceptSuggestion(db, item.id);
    expect(accepted.status).toBe("accepted");
    const after = ra.getFinding(db, f.id)!;
    expect(after.status).toBe(f.status);
    expect(after.reviewedBy).toBe(f.reviewedBy);
    expect(after.reviewNote).toContain("Who approves refunds above the limit?");
    expect(after.reviewNote).toMatch(new RegExp(`model suggestion S${item.id}`));
    const audit = listAudit(db);
    expect(audit.some((r) => r.entity === "repo_finding" && r.entityId === f.id && r.action === "update")).toBe(true);
    expect(audit.some((r) => r.entity === "model_suggestion" && r.entityId === item.id && r.action === "update")).toBe(true);
    expect(() => ma.acceptSuggestion(db, item.id)).toThrow(/already/);
  });

  it("accepting a description fills only the whitelisted (empty) field of the linked system and marks it model-generated wherever field origins are reported", async () => {
    const db = memoryDb();
    const { scan, anthropic, systemId } = await withSystem(db);
    const sys = c.getSystem(db, systemId)!;
    const req = ma.buildAssistRequest(db, scan.id, "describe");
    ma.recordAssistRun(db, req, { responseModel: "claude-opus-5-5", items: ma.parseAssistOutput(req, JSON.stringify({ descriptions: [{ field: "modelType", text: "Hosted general-purpose LLM (Anthropic API).", findingIds: [anthropic.id] }] })) });
    const item = ma.listSuggestions(db, scan.id)[0];
    ma.acceptSuggestion(db, item.id);
    const after = c.getSystem(db, systemId)!;
    expect(after.modelType).toBe("Hosted general-purpose LLM (Anthropic API).");
    for (const k of ["businessPurpose", "jurisdiction", "euNexus", "lifecycleStage", "decisionRole", "humanOversight"] as const) expect(after[k]).toBe(sys[k]);
    expect(ra.linkForScan(db, scan.id)!.fieldOrigins.modelType).toEqual({ origin: "model", findingIds: [anthropic.id], verified: false, suggestionId: item.id, acceptedBy: "owner", acceptedAt: expect.any(String) });
    expect(ra.modelDraftedFields(db, systemId)).toHaveProperty("modelType");
    expect(listAudit(db).some((r) => r.entity === "system" && r.entityId === systemId && r.action === "update")).toBe(true);
    // The two reports built from the record say the text is model-drafted, name the suggestion and who accepted it.
    for (const doc of [systemReport(db, systemId), buildRepoAssessment(db, systemId, "2026-12-01")]) expect(JSON.stringify(doc)).toContain(`model-drafted (suggestion S${item.id}), accepted by owner`);
  });

  it("labels an accepted field by its current text: accepted by the acceptor while unchanged, edited by whoever last changed it afterwards", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-assist-edited-"));
    const store = new MatterStore(dir);
    try {
      const db = store.create({ slug: "acme-edited", name: "Acme edited (fictional)", preparedBy: "Avery Acceptor" }).db;
      const { scan, anthropic, systemId } = await withSystem(db);
      const req = ma.buildAssistRequest(db, scan.id, "describe");
      ma.recordAssistRun(db, req, { responseModel: "m", items: [{ kind: "description", field: "toolsAndActions", title: "", text: "Issues refunds.", findingIds: [anthropic.id] }] });
      const item = ma.listSuggestions(db, scan.id)[0];
      ma.acceptSuggestion(db, item.id);
      const origin = () => ra.modelDraftedFields(db, systemId).toolsAndActions;
      const label = () => ra.modelOriginText(db, c.getSystem(db, systemId)!, "toolsAndActions", origin());
      const reports = () => [systemReport(db, systemId), buildRepoAssessment(db, systemId, "2026-12-01")].map((d) => JSON.stringify(d));
      expect(label()).toMatch(new RegExp(`^model-drafted \\(suggestion S${item.id}\\), accepted by Avery Acceptor on \\d{4}-\\d{2}-\\d{2}$`));
      for (const r of reports()) expect(r).toContain("accepted by Avery Acceptor");

      // A different person rewrites the field on the inventory record: the label names that editor, not the acceptor.
      store.update("acme-edited", { preparedBy: "Eden Editor" });
      const sys = c.getSystem(db, systemId)!;
      c.updateSystem(db, systemId, { ...sys, toolsAndActions: "Refunds up to 50 EUR after a person approves." } as Parameters<typeof c.updateSystem>[2]);
      expect(label()).toMatch(new RegExp(`^model-drafted \\(suggestion S${item.id}\\), edited by Eden Editor on \\d{4}-\\d{2}-\\d{2}$`));
      for (const r of reports()) {
        expect(r).toContain("edited by Eden Editor");
        expect(r).not.toContain("accepted by Avery Acceptor");
      }
      // Whitespace-only differences still count as the accepted text.
      c.updateSystem(db, systemId, { ...c.getSystem(db, systemId)!, toolsAndActions: "Issues refunds.\n" } as Parameters<typeof c.updateSystem>[2]);
      expect(label()).toContain("accepted by Avery Acceptor");
    } finally {
      store.closeAll();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("a description never silently overwrites existing inventory text: it is refused (text kept) unless replace is chosen", async () => {
    const db = memoryDb();
    const r = await scanned(db);
    const anthropic = r.findings.find((f) => f.subject === "anthropic")!;
    ra.reviewFinding(db, anthropic.id, { decision: "confirmed", note: "" });
    const { systemId } = ra.confirmCandidate(db, r.scan.id, { organizationId: r.org.id, name: "Acme support agent", businessPurpose: "Answers tickets.", jurisdiction: "UK", modelType: "Written by the reviewer." });
    const req = ma.buildAssistRequest(db, r.scan.id, "describe");
    ma.recordAssistRun(db, req, { responseModel: "m", items: [{ kind: "description", field: "modelType", title: "", text: "Hosted LLM.", findingIds: [anthropic.id] }] });
    const item = ma.listSuggestions(db, r.scan.id)[0];
    expect(() => ma.acceptSuggestion(db, item.id)).toThrow(/already has text, which was kept.*Replace/);
    expect(c.getSystem(db, systemId)!.modelType).toBe("Written by the reviewer.");
    expect(ma.listSuggestions(db, r.scan.id)[0].status).toBe("pending");
    expect(ma.acceptSuggestion(db, item.id, { replace: true }).status).toBe("accepted");
    expect(c.getSystem(db, systemId)!.modelType).toBe("Hosted LLM.");
    expect(ra.linkForScan(db, r.scan.id)!.fieldOrigins.modelType.origin).toBe("model");
  });

  it("every suggestion the output schema allows can be accepted: limits match the inventory fields and the 2000-character review note", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-assist-limits-"));
    const store = new MatterStore(dir);
    try {
      // The longest actor a matter allows (preparedBy, 200 characters) makes the longest acceptance label.
      const db = store.create({ slug: "acme-limits", name: "Acme limits (fictional)", preparedBy: "R".repeat(200) }).db;
      const r = await scanned(db);
      const f = r.findings[0];
      const greq = ma.buildAssistRequest(db, r.scan.id, "group");
      const longGroup = { title: "t".repeat(120), rationale: "r".repeat(1500), findingIds: [f.id] };
      expect(() => ma.parseAssistOutput(greq, JSON.stringify({ groups: [{ ...longGroup, rationale: "r".repeat(1501) }] }))).toThrow(/schema/);
      const qreq = ma.buildAssistRequest(db, r.scan.id, "questions");
      const longQuestion = { question: "q".repeat(800), why: "w".repeat(800), findingIds: [f.id] };
      expect(() => ma.parseAssistOutput(qreq, JSON.stringify({ questions: [{ ...longQuestion, why: "w".repeat(801) }] }))).toThrow(/schema/);
      ma.recordAssistRun(db, greq, { responseModel: "m", items: ma.parseAssistOutput(greq, JSON.stringify({ groups: [longGroup] })) });
      ma.recordAssistRun(db, qreq, { responseModel: "m", items: ma.parseAssistOutput(qreq, JSON.stringify({ questions: [longQuestion] })) });
      const [g, q] = ma.listSuggestions(db, r.scan.id);
      expect(ma.acceptSuggestion(db, g.id).status).toBe("accepted");
      ra.reviewFinding(db, f.id, { decision: "confirmed", note: "" });
      expect(ma.acceptSuggestion(db, q.id).status).toBe("accepted");

      // Description limits are systemInputSchema's: modelType 1000, toolsAndActions 8000, documentation 4000.
      const anthropic = r.findings.find((x) => x.subject === "anthropic")!;
      ra.reviewFinding(db, anthropic.id, { decision: "confirmed", note: "" });
      const { systemId } = ra.confirmCandidate(db, r.scan.id, { organizationId: r.org.id, name: "Acme", businessPurpose: "Tickets.", jurisdiction: "UK" });
      const dreq = ma.buildAssistRequest(db, r.scan.id, "describe");
      const limits = { modelType: 1000, toolsAndActions: 8000, documentation: 4000 } as const;
      for (const [field, n] of Object.entries(limits)) {
        expect(() => ma.parseAssistOutput(dreq, JSON.stringify({ descriptions: [{ field, text: "x".repeat(n + 1), findingIds: [anthropic.id] }] }))).toThrow(/schema/);
        expect(JSON.stringify(dreq.body.output_config.format.schema)).toContain(`${n} characters for ${field}`);
      }
      const items = ma.parseAssistOutput(dreq, JSON.stringify({ descriptions: Object.entries(limits).map(([field, n]) => ({ field, text: "x".repeat(n), findingIds: [anthropic.id] })) }));
      ma.recordAssistRun(db, dreq, { responseModel: "m", items });
      for (const s of ma.listSuggestions(db, r.scan.id).filter((x) => x.kind === "description")) expect(ma.acceptSuggestion(db, s.id).status).toBe("accepted");
      const sys = c.getSystem(db, systemId)!;
      for (const [field, n] of Object.entries(limits)) expect(sys[field as keyof typeof limits]).toHaveLength(n);
    } finally {
      store.closeAll();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("a description cannot be accepted before the scan is confirmed into the inventory; dismissing changes nothing else", async () => {
    const db = memoryDb();
    const { scan, findings } = await scanned(db);
    ra.reviewFinding(db, findings[0].id, { decision: "confirmed", note: "" });
    const req = ma.buildAssistRequest(db, scan.id, "describe");
    ma.recordAssistRun(db, req, { responseModel: "claude-opus-5-5", items: [{ kind: "description", field: "toolsAndActions", title: "", text: "Refunds", findingIds: [findings[0].id] }] });
    const item = ma.listSuggestions(db, scan.id)[0];
    expect(() => ma.acceptSuggestion(db, item.id)).toThrow(/confirm the scan into the inventory/i);
    const snapshot = ra.listFindings(db, scan.id);
    expect(ma.dismissSuggestion(db, item.id).status).toBe("dismissed");
    expect(ra.listFindings(db, scan.id)).toEqual(snapshot);
  });

  it("stays in the matter it was made in", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-assist-"));
    const store = new MatterStore(dir);
    try {
      const mdb = store.create({ slug: "acme-assist", name: "Acme assist (fictional)", preparedBy: "Reviewer" }).db;
      const study = memoryDb();
      const { scan, findings } = await scanned(mdb);
      const req = ma.buildAssistRequest(mdb, scan.id, "group");
      ma.recordAssistRun(mdb, req, { responseModel: "m", items: [{ kind: "group", field: null, title: "t", text: "r", findingIds: [findings[0].id] }] });
      expect(ma.listSuggestions(mdb, scan.id)).toHaveLength(1);
      expect(study.select().from(s.modelSuggestions).all()).toEqual([]);
    } finally {
      store.closeAll();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("npm run assist", () => {
  let dir: string;
  let env: Record<string, string>;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-assist-cli-"));
    env = { AIGL_DB_PATH: path.join(dir, "aigl.sqlite"), AIGL_MATTERS_DIR: path.join(dir, "matters") };
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  const io = () => {
    const out: string[] = [];
    const err: string[] = [];
    return { out, err, io: { out: (x: string) => out.push(x), err: (x: string) => err.push(x) } };
  };

  async function seeded() {
    const { openDatabase } = await import("@/lib/db/open");
    const db = openDatabase(env.AIGL_DB_PATH);
    const r = await scanned(db);
    db.$client.close();
    return r;
  }

  it("prints exactly the body it sends, sends it only with --yes-send, and stores the validated suggestions", async () => {
    const { scan, findings } = await seeded();
    const { client, calls } = stubClient(() => JSON.stringify({ groups: [{ title: "Providers", rationale: "Hosted model calls.", findingIds: [findings[0].id] }] }));
    const o = io();
    const code = await assistMain([String(scan.id), "--task", "group", "--yes-send"], o.io, { env, client, keyStore: memKeyStore(FAKE_KEY), isTTY: false });
    expect(o.err).toEqual([]);
    expect(code).toBe(0);
    expect(calls).toHaveLength(1);
    expect(calls[0].apiKey).toBe(FAKE_KEY);
    const shown = o.out.find((l) => l.startsWith("{"))!;
    expect(JSON.parse(shown)).toEqual(calls[0].body);
    for (const line of o.out) expect(line).not.toContain(FAKE_KEY);
    const { openDatabase } = await import("@/lib/db/open");
    const db = openDatabase(env.AIGL_DB_PATH);
    const stored = ma.listSuggestions(db, scan.id);
    expect(stored).toMatchObject([{ origin: "model", status: "pending", title: "Providers" }]);
    expect(ma.listAssistRuns(db, scan.id).find((r) => r.id === stored[0].runId)!.request).toBe(shown);
    db.$client.close();
  });

  it("--dry-run and a missing confirmation send nothing; a typed confirmation sends", async () => {
    const { scan, findings } = await seeded();
    const { client, calls } = stubClient(() => JSON.stringify({ questions: [{ question: "q?", why: "w", findingIds: [findings[0].id] }] }));
    expect(await assistMain([String(scan.id), "--task", "questions", "--dry-run"], io().io, { env, client, keyStore: memKeyStore(FAKE_KEY), isTTY: false })).toBe(0);
    const o = io();
    expect(await assistMain([String(scan.id), "--task", "questions"], o.io, { env, client, keyStore: memKeyStore(FAKE_KEY), isTTY: false })).toBe(1);
    expect(o.err.join("\n")).toMatch(/--yes-send/);
    expect(await assistMain([String(scan.id), "--task", "questions"], io().io, { env, client, keyStore: memKeyStore(FAKE_KEY), isTTY: true, confirm: async () => "no" })).toBe(1);
    expect(calls).toHaveLength(0);
    expect(await assistMain([String(scan.id), "--task", "questions"], io().io, { env, client, keyStore: memKeyStore(FAKE_KEY), isTTY: true, confirm: async () => "send" })).toBe(0);
    expect(calls).toHaveLength(1);
  });

  it("stores nothing when the output is schema-invalid or refused, and refuses to run without a key", async () => {
    const { scan } = await seeded();
    const bad = stubClient(() => JSON.stringify({ groups: [{ title: "t", rationale: "r", findingIds: [1], status: "confirmed" }] }));
    const o = io();
    expect(await assistMain([String(scan.id), "--task", "group", "--yes-send"], o.io, { env, client: bad.client, keyStore: memKeyStore(FAKE_KEY), isTTY: false })).toBe(1);
    expect(o.err.join("\n")).toMatch(/schema/);
    const refused = stubClient(() => "", { stopReason: "refusal" });
    expect(await assistMain([String(scan.id), "--task", "group", "--yes-send"], io().io, { env, client: refused.client, keyStore: memKeyStore(FAKE_KEY), isTTY: false })).toBe(1);
    const nokey = stubClient(() => "{}");
    const o2 = io();
    expect(await assistMain([String(scan.id), "--task", "group", "--yes-send"], o2.io, { env, client: nokey.client, keyStore: memKeyStore(null), isTTY: false })).toBe(1);
    expect(o2.err.join("\n")).toMatch(/npm run assist:key -- set/);
    expect(nokey.calls).toHaveLength(0);
    const { openDatabase } = await import("@/lib/db/open");
    const db = openDatabase(env.AIGL_DB_PATH);
    expect(ma.listSuggestions(db, scan.id)).toEqual([]);
    db.$client.close();
  });

  it("rejects bad usage", async () => {
    expect(await assistMain([], io().io, { env })).toBe(2);
    expect(await assistMain(["1", "--task", "classify"], io().io, { env })).toBe(2);
    expect(await assistMain(["1", "--task", "group", "--api-key", FAKE_KEY], io().io, { env })).toBe(2);
  });
});

describe("npm run assist:key", () => {
  it("reads the key from stdin only, checks its shape and never prints it", async () => {
    const out: string[] = [];
    const err: string[] = [];
    const io = { out: (x: string) => out.push(x), err: (x: string) => err.push(x) };
    const store = memKeyStore(null);
    expect(await keyMain(["set", FAKE_KEY], io, { store, platform: "darwin" })).toBe(2);
    expect(await keyMain(["set"], io, { store, platform: "darwin", readSecret: async () => "not-a-key" })).toBe(1);
    expect(store.value).toBeNull();
    expect(await keyMain(["set"], io, { store, platform: "darwin", readSecret: async () => FAKE_KEY })).toBe(0);
    expect(store.value).toBe(FAKE_KEY);
    expect(await keyMain(["status"], io, { store, platform: "darwin" })).toBe(0);
    expect(await keyMain(["clear"], io, { store, platform: "darwin" })).toBe(0);
    expect(store.value).toBeNull();
    expect(await keyMain(["status"], io, { store, platform: "linux" })).toBe(1);
    expect([...out, ...err].join("\n")).not.toContain(FAKE_KEY);
    expect(() => assertApiKeyShape("sk-ant-api03-short")).toThrow();
  });
});
