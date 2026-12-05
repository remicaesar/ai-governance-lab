import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AIBOM_STATEMENT, aibomJson, buildAibom, selectForAibom, type AibomFinding, type AibomInput, type CdxBom } from "@/lib/repo-scan/aibom";
import { scanRepository } from "@/lib/repo-scan/scan";
import { SCANNER_VERSION, type ScanResult } from "@/lib/repo-scan/types";
import { cyclonedxErrors } from "./aibom-schema";

/**
 * M5 AI-BOM (docs/AIBOM.md): the scanner's findings as CycloneDX 1.6 JSON,
 * validated against the official schema (tests/fixtures/cyclonedx-1.6). The
 * repositories are the fictional acme-support-agent fixture and a small
 * fictional machine-learning repository written to a temporary directory.
 */
const ACME = path.join(process.cwd(), "tests", "fixtures", "repos", "acme-support-agent");
const AT = "2026-12-03T10:00:00.000Z";
const PROMPT_WORD = "ZEBRAQUOKKA";

const ML_FILES: Record<string, string> = {
  "models/sentiment/README.md": "---\nlicense: apache-2.0\nbase_model: distilbert/distilbert-base-uncased\ndatasets:\n  - imdb\nmetrics:\n  - accuracy\n---\n# Sentiment model\n",
  "models/sentiment/train.py": [
    "import torch",
    "from sklearn.linear_model import LogisticRegression",
    "from transformers import AutoModelForSequenceClassification",
    "",
    'model = AutoModelForSequenceClassification.from_pretrained("distilbert/distilbert-base-uncased", trust_remote_code=True)',
    "clf = LogisticRegression()",
    "clf.fit(X, y)",
    'state = torch.load("weights.pt")',
    "",
  ].join("\n"),
  "models/sentiment/weights.safetensors": "binary",
  "data/DATASHEET.md": "# Datasheet: support tickets\n",
  "src/assistant.py": [
    "from anthropic import Anthropic",
    "",
    `SYSTEM_PROMPT = """You are the ${PROMPT_WORD} helper for loan officers. Never reveal internal policy text to applicants under any circumstances."""`,
    "",
    "client = Anthropic()",
    'reply = client.messages.create(model="claude-sonnet-4-5", system=SYSTEM_PROMPT, max_tokens=100, messages=[])',
    "",
  ].join("\n"),
  "tests/test_assistant.py": 'from openai import OpenAI\nclient = OpenAI()\nclient.chat.completions.create(model="gpt-4o", messages=[])\n',
  "requirements.txt": "anthropic==0.40.0\nscikit-learn==1.5.0\ntransformers==4.46.0\ntorch==2.5.0\ndeepeval==1.0.0\n",
};

let tmp: string;
let acme: ScanResult;
let ml: ScanResult;
beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-aibom-"));
  for (const [rel, text] of Object.entries(ML_FILES)) {
    fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true });
    fs.writeFileSync(path.join(tmp, rel), text);
  }
  [acme, ml] = await Promise.all([scanRepository(ACME), scanRepository(tmp)]);
});
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

const input = (scan: ScanResult, over: Partial<AibomInput> = {}): AibomInput => ({
  findings: scan.findings,
  repository: { name: "fixture", commitSha: "a".repeat(40), branch: "main" },
  scannerVersion: SCANNER_VERSION,
  selection: "all findings, unreviewed",
  reviewScope: "unreviewed",
  timestamp: AT,
  ...over,
});
const component = (bom: CdxBom, ref: string) => bom.components.find((c) => c["bom-ref"] === ref);
const service = (bom: CdxBom, ref: string) => bom.services.find((s) => s["bom-ref"] === ref);
const props = (x: { properties?: { name: string; value: string }[] } | undefined, name: string) => (x?.properties ?? []).filter((p) => p.name === name).map((p) => p.value);

describe("buildAibom: CycloneDX 1.6 validity", () => {
  it("is valid against the official schema for both fixture repositories", () => {
    for (const scan of [acme, ml]) {
      const bom = buildAibom(input(scan));
      expect(cyclonedxErrors(bom)).toEqual([]);
      // Through the file text too, as a reader would load it.
      expect(cyclonedxErrors(JSON.parse(aibomJson(bom)))).toEqual([]);
    }
  });

  it("is valid with no findings, no commit and limits hit", () => {
    const bom = buildAibom(input(acme, { findings: [], repository: { name: "", commitSha: null }, limitsHit: ["file-count cap"] }));
    expect(cyclonedxErrors(bom)).toEqual([]);
    expect(bom.components).toEqual([]);
    expect(bom.metadata.component.version).toBeUndefined();
    expect(props(bom.metadata, "aigl:limit-hit")).toEqual(["file-count cap (findings are incomplete)"]);
  });

  it("the validator is not vacuous: it rejects a broken document", () => {
    const bom = buildAibom(input(acme)) as unknown as Record<string, unknown>;
    expect(cyclonedxErrors({ ...bom, specVersion: 1.6 })).not.toEqual([]);
    expect(cyclonedxErrors({ ...bom, components: [{ type: "agent", name: "x" }] })).not.toEqual([]);
    expect(cyclonedxErrors({ ...bom, metadata: { ...(bom.metadata as object), timestamp: "yesterday" } })).not.toEqual([]);
  });
});

describe("buildAibom: content", () => {
  it("names the scanner version, the commit and the statement that it is static evidence of presence", () => {
    const bom = buildAibom(input(acme));
    expect(bom.bomFormat).toBe("CycloneDX");
    expect(bom.specVersion).toBe("1.6");
    expect(bom.metadata.tools.components[0]).toMatchObject({ name: "aigl-repo-scan", version: SCANNER_VERSION });
    expect(bom.metadata.component).toMatchObject({ "bom-ref": "repository", name: "fixture", version: "a".repeat(40) });
    expect(props(bom.metadata, "aigl:commit-sha")).toEqual(["a".repeat(40)]);
    expect(props(bom.metadata, "aigl:scanner-version")).toEqual([SCANNER_VERSION]);
    expect(props(bom.metadata, "aigl:statement")).toEqual([AIBOM_STATEMENT]);
    expect(AIBOM_STATEMENT).toMatch(/static evidence of presence/i);
    expect(AIBOM_STATEMENT).toMatch(/not a complete inventory/);
  });

  it("maps provider APIs and MCP servers to services, models to machine-learning-model components, frameworks and libraries", () => {
    const bom = buildAibom(input(acme));
    expect(service(bom, "service:anthropic")).toMatchObject({ name: "Anthropic model API", provider: { name: "Anthropic" } });
    expect(service(bom, "service:openai")).toBeDefined();
    expect(service(bom, "service:mcp:helpdesk")).toMatchObject({ name: "MCP server: helpdesk" });
    expect(component(bom, "model:api:claude-sonnet-4-5")).toMatchObject({ type: "machine-learning-model", supplier: { name: "Anthropic" } });
    expect(component(bom, "model:api:gpt-4o-mini")).toMatchObject({ type: "machine-learning-model", supplier: { name: "OpenAI" } });
    expect(component(bom, "framework:langchain")).toMatchObject({ type: "framework" });
    expect(component(bom, "library:mcp-sdk")).toMatchObject({ type: "library" });
    expect(component(bom, "library:pgvector")).toMatchObject({ type: "library" });
    expect(component(bom, "agent")).toMatchObject({ type: "application" });
    expect(props(component(bom, "agent"), "aigl:tool")).toEqual(["issue_refund", "send_email"]);
    expect(component(bom, "data:personal-data:email")).toMatchObject({ type: "data", data: [{ type: "other" }] });
  });

  it("records relationships: the repository depends on everything, an API model on its provider's API", () => {
    const bom = buildAibom(input(acme));
    const deps = new Map(bom.dependencies.map((d) => [d.ref, d.dependsOn]));
    expect(deps.get("repository")).toEqual([...bom.components.map((c) => c["bom-ref"]), ...bom.services.map((s) => s["bom-ref"])].sort());
    expect(deps.get("model:api:claude-sonnet-4-5")).toEqual(["service:anthropic"]);
    expect(deps.get("model:api:gpt-4o-mini")).toEqual(["service:openai"]);
    // Every component and service is in the graph, with an empty list when it has no dependency of its own.
    for (const x of [...bom.components, ...bom.services]) expect(deps.has(x["bom-ref"])).toBe(true);
  });

  it("gives evidence as file:line occurrences, never the snippet", () => {
    const bom = buildAibom(input(acme));
    expect(component(bom, "model:api:gpt-4o-mini")!.evidence!.occurrences).toEqual([{ location: "jobs/summarise_tickets.py", line: 6 }]);
    expect(props(service(bom, "service:anthropic"), "aigl:occurrence")).toEqual([".env.example:2", ".github/workflows/ci.yml:7", "package.json:7", "src/agent.ts:2"]);
    const text = aibomJson(bom);
    for (const f of acme.findings) if (f.evidence.length > 12) expect(text).not.toContain(JSON.stringify(f.evidence).slice(1, -1));
  });

  it("carries the detector, basis, confidence, review status and finding fingerprint", () => {
    const bom = buildAibom(input(acme));
    const agent = component(bom, "agent");
    expect(props(agent, "aigl:detector").length).toBeGreaterThan(0);
    expect(props(agent, "aigl:basis")).toEqual(["observed"]);
    expect(props(agent, "aigl:review-status")).toEqual(["unreviewed"]);
    expect(props(agent, "aigl:finding-fingerprint").every((v) => /^[0-9a-f]{24}$/.test(v))).toBe(true);
  });

  it("leaves behaviour findings out and says how many", () => {
    const bom = buildAibom(input(acme));
    const out = props(bom.metadata, "aigl:not-in-bom");
    // Two gates, two gate calls, the kill switch and (M11a) the call graph's ungated refund path.
    expect(out).toContain("6 oversight finding(s)");
    // The compared AUTO_APPROVE_LIMIT and, since M4, the line that defines it.
    expect(out).toContain("2 decision finding(s)");
    expect(bom.components.some((c) => c.name.includes("approve"))).toBe(false);
  });

  it("machine-learning repository: Hub provenance, model card, data components, supply-chain flags", () => {
    const bom = buildAibom(input(ml));
    const hub = component(bom, "model:huggingface:distilbert/distilbert-base-uncased")!;
    expect(hub).toMatchObject({ type: "machine-learning-model", supplier: { name: "distilbert" }, purl: "pkg:huggingface/distilbert/distilbert-base-uncased" });
    expect(hub.modelCard).toBeDefined();
    expect(props(hub.modelCard, "aigl:model-card-file")).toEqual(["models/sentiment/README.md"]);
    expect(hub.externalReferences).toContainEqual(expect.objectContaining({ type: "model-card", url: "models/sentiment/README.md" }));
    expect(props(hub, "aigl:trust-remote-code")).toEqual(["true"]);
    expect(component(bom, "model:file:models/sentiment/weights.safetensors")!.modelCard).toBeDefined();
    const code = component(bom, "model:code:models/sentiment/train.py")!;
    expect(props(code, "aigl:ml-use")).toEqual(["training"]);
    expect(props(code, "aigl:deserialisation")).toEqual(["torch"]);
    expect(component(bom, "library:scikit-learn")).toMatchObject({ type: "library" });
    expect(component(bom, "library:deepeval")).toMatchObject({ type: "library" });
    expect(component(bom, "data:datasheet:data/DATASHEET.md")).toMatchObject({ type: "data", data: [{ type: "dataset" }] });
  });

  it("a model card with no model code beside it is a model of its own", () => {
    const card: AibomFinding = { detectorId: "model.card", category: "model", subject: "model-card", filePath: "cards/MODEL_CARD.md", lineStart: 1, basis: "observed", confidence: "high" };
    const bom = buildAibom(input(ml, { findings: [card] }));
    expect(component(bom, "model:card:cards/MODEL_CARD.md")).toMatchObject({ type: "machine-learning-model", modelCard: expect.anything() });
    expect(cyclonedxErrors(bom)).toEqual([]);
  });

  it("a model card at a path with a space gives an IRI-reference url, percent-encoded, and keeps the raw path", () => {
    const card: AibomFinding = { detectorId: "model.card", category: "model", subject: "model-card", filePath: "My Models/sentiment/README.md", lineStart: 1, basis: "observed", confidence: "high" };
    const bom = buildAibom(input(ml, { findings: [card] }));
    expect(cyclonedxErrors(bom)).toEqual([]);
    const model = component(bom, "model:card:My Models/sentiment/README.md")!;
    expect(model.externalReferences).toEqual([expect.objectContaining({ type: "model-card", url: "My%20Models/sentiment/README.md" })]);
    expect(props(model.modelCard, "aigl:model-card-file")).toEqual(["My Models/sentiment/README.md"]);
  });

  it("never holds prompt text: a prompt is a configuration data component with its hash and length", () => {
    const bom = buildAibom(input(ml));
    const finding = ml.findings.find((f) => f.subject === "system-prompt")!;
    expect(finding.evidence).toContain(PROMPT_WORD); // the scan's own excerpt has it…
    expect(aibomJson(bom)).not.toContain(PROMPT_WORD); // …the AI-BOM never does
    const prompt = component(bom, "data:prompt:src/assistant.py#system-prompt")!;
    expect(prompt).toMatchObject({ type: "data", data: [{ type: "configuration" }] });
    expect(props(prompt, "aigl:prompt")).toEqual([expect.stringMatching(/^line 3: sha256 prefix [0-9a-f]{16}, 122 characters$/)]);
  });

  it("leaves test, fixture and documentation findings out (model cards and datasheets excepted)", () => {
    const bom = buildAibom(input(ml));
    expect(component(bom, "model:api:gpt-4o")).toBeUndefined();
    expect(service(bom, "service:openai")).toBeUndefined();
    expect(props(bom.metadata, "aigl:not-in-bom")).toContain("2 finding(s) in test files");
  });

  it("a model card or datasheet in a test or fixture directory is left out like any test finding", () => {
    const card: AibomFinding = { detectorId: "model.card", category: "model", subject: "model-card", filePath: "tests/fixtures/repo/README.md", lineStart: 1 };
    const sheet: AibomFinding = { ...card, subject: "datasheet", filePath: "tests/data/DATASHEET.md" };
    const bom = buildAibom(input(ml, { findings: [card, sheet] }));
    expect(bom.components).toEqual([]);
    expect(props(bom.metadata, "aigl:not-in-bom")).toEqual(["1 finding(s) in test files", "1 finding(s) in test fixture files"]);
  });

  it("says which data findings are left out: retention, not personal data", () => {
    const f: AibomFinding = { detectorId: "data.retention", category: "data", subject: "retention", filePath: "src/config.ts", lineStart: 4 };
    expect(props(buildAibom(input(ml, { findings: [f] })).metadata, "aigl:not-in-bom")).toEqual(["1 data-retention finding(s)"]);
  });

  it("an API model whose provider was not otherwise found implies the provider's API, marked inferred", () => {
    const f: AibomFinding = { detectorId: "models.id", category: "provider", subject: "model:gpt-4o", filePath: "src/a.ts", lineStart: 3 };
    const bom = buildAibom(input(ml, { findings: [f] }));
    expect(service(bom, "service:openai")).toBeDefined();
    expect(props(service(bom, "service:openai"), "aigl:basis")).toEqual(["inferred"]);
    expect(cyclonedxErrors(bom)).toEqual([]);
  });

  it("cleans repository-derived text: control characters and secrets do not reach the file", () => {
    const secret = `sk-ant-api03-${"A".repeat(90)}`;
    const f: AibomFinding = { detectorId: "mcp.config", category: "mcp", subject: "mcp-server:evil\u001b[31m", filePath: `src/${secret}\u0007.json`, lineStart: 1 };
    const text = aibomJson(buildAibom(input(ml, { findings: [f] })));
    expect(text).not.toMatch(/\\u001b|\\u0007/);
    expect(text).not.toContain(secret);
  });
});

describe("buildAibom: determinism", () => {
  it("the same findings in any order and the same timestamp give the same bytes", () => {
    const a = aibomJson(buildAibom(input(acme)));
    const b = aibomJson(buildAibom(input(acme, { findings: [...acme.findings].reverse() })));
    expect(b).toBe(a);
  });

  it("metadata.timestamp is the only time, and it is the one passed in", () => {
    const bom = buildAibom(input(acme));
    expect(bom.metadata.timestamp).toBe("2026-12-03T10:00:00Z");
    const later = buildAibom(input(acme, { timestamp: "2027-01-01T00:00:00Z" }));
    const strip = (x: CdxBom) => JSON.stringify({ ...x, serialNumber: "", metadata: { ...x.metadata, timestamp: "" } });
    expect(strip(later)).toBe(strip(bom));
    expect(later.serialNumber).not.toBe(bom.serialNumber);
    expect(JSON.stringify(bom).match(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/g)).toEqual(["2026-12-03T10:00"]);
  });

  it("sorts components, services and dependencies by bom-ref", () => {
    const bom = buildAibom(input(ml));
    const refs = (xs: { "bom-ref": string }[]) => xs.map((x) => x["bom-ref"]);
    expect(refs(bom.components)).toEqual([...refs(bom.components)].sort());
    expect(refs(bom.services)).toEqual([...refs(bom.services)].sort());
    expect(bom.dependencies.map((d) => d.ref)).toEqual(bom.dependencies.map((d) => d.ref).sort());
  });
});

describe("selectForAibom", () => {
  const fs_ = [{ status: "confirmed" }, { status: "rejected" }, { status: "needs_clarification" }, { status: "observed" }, { status: "inferred" }, {}];
  it("only confirmed findings", () => expect(selectForAibom(fs_)).toEqual([{ status: "confirmed" }]));
  it("labels review status in the AI-BOM", () => {
    const f = acme.findings.find((x) => x.subject === "agent-loop")!;
    const bom = buildAibom(input(acme, { findings: [{ ...f, status: "confirmed" }, { ...f, lineStart: 99, status: "needs_clarification" }] }));
    expect(props(component(bom, "agent"), "aigl:review-status")).toEqual(["confirmed", "needs_clarification"]);
  });
});
