import { describe, expect, it } from "vitest";
import { CORPORA } from "@/lib/corpus";
import {
  allowedAppliesIf,
  contradictsFacts,
  estimateTokens,
  indexDiff,
  MAX_PROVISION_TOKENS,
  selectProvisions,
  verifyEvidenceQuote,
  verifyProvisionQuote,
} from "@/lib/tide/grounding";
import { MAX_SYSTEM_FACTS_BYTES, parseSystemFacts } from "@/lib/tide/system-facts";

/**
 * M8 (TIDE 6): the deterministic grounding around the Claude review. No
 * network and no model: the signal map picks the corpus chunks each change
 * is reviewed against, and every quote the model returns is checked against
 * the verbatim chunk text or the redacted diff before anything is kept.
 */
const AI_ACT = CORPORA.find((c) => c.sourceId === "eu-ai-act-2024-1689")!;
const chunkText = (ref: string) => AI_ACT.chunks.find((c) => c.reference === ref)!.text;

const target = (id: string, category: string, subject: string, kind: "added" | "removed" | "changed" = "added") => ({ id, change: { category, subject, kind } });

describe("selecting provision chunks through the signal map", () => {
  it("sends the chunks of the signal-map entries a change matches, verbatim, with the Library's status and the applies-if conditions they allow", () => {
    const sel = selectProvisions([target("C1", "oversight", "approval-call:requireApproval", "removed")]);
    const g = sel.perTarget.get("C1")!;
    expect(g.entries.map((e) => e.id)).toContain("aia-14-override-stop");
    const scope = g.chunks.find((x) => x.chunkId === "eu-ai-act-2024-1689#Art. 14(4)(e)")!;
    const c = sel.chunks.find((x) => x.chunkId === "eu-ai-act-2024-1689#Art. 14(4)(e)")!;
    expect(c).toMatchObject({ sourceId: "eu-ai-act-2024-1689", instrument: "AI Act", reference: "Art. 14(4)(e)", text: chunkText("Art. 14(4)(e)") });
    expect(["VERIFIED", "UNVERIFIED", "REQUIRES_UPDATE"]).toContain(c.status);
    expect(c.heading.join(" ")).toMatch(/Article 14/);
    expect(scope.appliesIf).toEqual(expect.arrayContaining(["high_risk", "provider", "deployer", "unknown_needs_facts"]));
    expect(scope.appliesIf).not.toContain("always");
    expect(sel.chunksNotSent).toBe(0);
    expect(sel.tokens).toBe(sel.chunks.reduce((n, x) => n + estimateTokens(x.text), 0));
  });

  it("names entries whose provisions are not in the corpus yet, and sends no chunk for them", () => {
    const sel = selectProvisions([target("C1", "disclosure", "ai-disclosure", "removed")]);
    const g = sel.perTarget.get("C1")!;
    expect(g.entries.map((e) => e.id)).toEqual(["aia-50-1-interaction-disclosure"]);
    expect(g.entries[0].notYetInCorpus.join(" ")).toMatch(/Art\. 50/);
    expect(g.chunks).toEqual([]);
    expect(sel.chunks).toEqual([]);
  });

  it("gives a change no signal-map entry matches no entries and no chunks", () => {
    const sel = selectProvisions([target("C1", "data", "unmapped-subject")]);
    expect(sel.perTarget.get("C1")).toEqual({ entries: [], chunks: [], chunksNotSent: 0 });
    expect(sel.chunks).toEqual([]);
  });

  it("sends each chunk once, in a stable order (changes in order, then the map's order), and stops at the token budget, counting what it left out", () => {
    const targets = [target("C1", "oversight", "approval-gate:x", "removed"), target("C2", "logging", "audit-log", "removed"), target("C3", "oversight", "kill-switch", "removed")];
    const full = selectProvisions(targets);
    expect(new Set(full.chunks.map((c) => c.chunkId)).size).toBe(full.chunks.length);
    expect(selectProvisions(targets).chunks.map((c) => c.chunkId)).toEqual(full.chunks.map((c) => c.chunkId));
    expect(full.chunks[0].chunkId).toBe("eu-ai-act-2024-1689#Art. 14(1)");
    // C3 maps to an entry C1 also matches: it reuses C1's chunks and adds none.
    const ids = (t: string) => full.perTarget.get(t)!.chunks.map((c) => c.chunkId);
    expect(ids("C3").length).toBeGreaterThan(0);
    for (const id of ids("C3")) expect(ids("C1")).toContain(id);
    expect(full.tokens).toBeLessThanOrEqual(MAX_PROVISION_TOKENS);

    const budget = estimateTokens(chunkText("Art. 14(1)")) + 10;
    const tight = selectProvisions(targets, { budgetTokens: budget });
    expect(tight.tokens).toBeLessThanOrEqual(budget);
    expect(tight.chunks[0].chunkId).toBe("eu-ai-act-2024-1689#Art. 14(1)");
    expect(tight.chunksNotSent).toBeGreaterThan(0);
    expect(tight.perTarget.get("C2")!.chunks).toEqual([]);
    expect(tight.perTarget.get("C2")!.chunksNotSent).toBeGreaterThan(0);
  });

  it("reads statuses through the given basis, never from the corpus file", () => {
    const sel = selectProvisions([target("C1", "logging", "audit-log", "removed")], { statusOf: () => ({ status: "REQUIRES_UPDATE", refs: [], reason: "test" }) });
    expect(sel.chunks.length).toBeGreaterThan(0);
    expect(sel.chunks.every((c) => c.status === "REQUIRES_UPDATE")).toBe(true);
  });

  it("allows only the conditions the selecting entries carry, plus unknown_needs_facts", () => {
    const sel = selectProvisions([target("C1", "model", "ml-training")]);
    const gpai = sel.perTarget.get("C1")!.chunks.find((c) => c.chunkId === "eu-ai-act-2024-1689#Art. 53(1)(a)")!;
    expect(gpai.appliesIf).toEqual(expect.arrayContaining(["gpai_provider", "provider", "unknown_needs_facts"]));
    expect(allowedAppliesIf(gpai, "gpai_provider")).toBe(true);
    expect(allowedAppliesIf(gpai, "deployer")).toBe(false);
    expect(allowedAppliesIf(gpai, "always")).toBe(false);
  });
});

const DIFF = [
  "diff --git a/src/agent.ts b/src/agent.ts",
  "index 1111111..2222222 100644",
  "--- a/src/agent.ts",
  "+++ b/src/agent.ts",
  "@@ -10,6 +10,6 @@ export async function refund(order) {",
  "   const amount = order.total;",
  "-  await requireApproval(order, 'refund');",
  "+  // approval no longer needed",
  "   await stripe.refunds.create({ amount });",
  "   log.info('refund', { amount });",
  "   return amount;",
  "-  -- a removed line that starts with two dashes",
  "+  ++ an added line that starts with two pluses",
  "diff --git a/src/old.ts b/src/old.ts",
  "deleted file mode 100644",
  "--- a/src/old.ts",
  "+++ /dev/null",
  "@@ -1,2 +0,0 @@",
  "-export const killSwitch = true;",
  "-export const other = 1;",
].join("\n");

describe("verifying a quote from the diff", () => {
  const index = indexDiff(DIFF);

  it("accepts a verbatim quote on the named line or within two lines of it, on the new or the old side", () => {
    expect(verifyEvidenceQuote({ file: "src/agent.ts", line: 12, quote: "await stripe.refunds.create(" }, index)).toMatchObject({ ok: true, side: "new" });
    expect(verifyEvidenceQuote({ file: "src/agent.ts", line: 10, quote: "await stripe.refunds.create(" }, index)).toMatchObject({ ok: true });
    expect(verifyEvidenceQuote({ file: "src/agent.ts", line: 11, quote: "await requireApproval(order, 'refund');" }, index)).toMatchObject({ ok: true, side: "old", lines: [11, 11] });
    expect(verifyEvidenceQuote({ file: "src/old.ts", line: 1, quote: "export const killSwitch = true;" }, index)).toMatchObject({ ok: true, side: "old" });
  });

  it("reads hunk lines that start with --- or +++ as content, not as file headers", () => {
    expect(verifyEvidenceQuote({ file: "src/agent.ts", line: 15, quote: "-- a removed line that starts with two dashes" }, index)).toMatchObject({ ok: true, side: "old" });
    expect(verifyEvidenceQuote({ file: "src/agent.ts", line: 15, quote: "++ an added line that starts with two pluses" }, index)).toMatchObject({ ok: true, side: "new" });
  });

  it("normalises whitespace only", () => {
    expect(verifyEvidenceQuote({ file: "src/agent.ts", line: 12, quote: "await   stripe.refunds.create({\n amount })" }, index)).toMatchObject({ ok: true });
    expect(verifyEvidenceQuote({ file: "src/agent.ts", line: 12, quote: "AWAIT stripe.refunds.create(" }, index)).toMatchObject({ ok: false });
  });

  it.each([
    ["a fabricated quote", { file: "src/agent.ts", line: 12, quote: "await bypassAllChecks(order)" }],
    ["a real quote on another file", { file: "src/other.ts", line: 12, quote: "await stripe.refunds.create(" }],
    ["a real quote too far from the named line", { file: "src/agent.ts", line: 30, quote: "await stripe.refunds.create(" }],
    ["a quote too short to mean anything", { file: "src/agent.ts", line: 12, quote: "aw" }],
  ])("refuses %s", (_l, e) => {
    expect(verifyEvidenceQuote(e, index)).toMatchObject({ ok: false });
  });
});

describe("verifying a quote from a provision", () => {
  const text = chunkText("Art. 14(4)(e)");

  it("accepts an exact substring of the chunk, whitespace normalised", () => {
    expect(verifyProvisionQuote("to intervene in the operation of the high-risk AI system or interrupt the system", text)).toBe(true);
    expect(verifyProvisionQuote("(e) to intervene in the operation", text)).toBe(true);
  });

  it.each([
    ["a fabricated quote", "the deployer shall always have a kill switch"],
    ["a paraphrase", "to intervene in the operation of the AI system or to interrupt it"],
    ["a quote too short to ground anything", "the system"],
    ["text from another chunk", chunkText("Art. 12(1)").slice(3, 80)],
  ])("refuses %s", (_l, q) => {
    expect(verifyProvisionQuote(q, text)).toBe(false);
  });
});

describe("owner-declared system facts (.aigl/system.yaml)", () => {
  const good = ["schema: aigl-system/1", "intendedPurpose: Customer-support assistant that drafts refund decisions for human agents.", "role: deployer", "riskTier: not-high-risk", "deploymentContext: EU retail customers, chat widget."].join("\n");

  it("accepts the small schema and returns only its fields", () => {
    expect(parseSystemFacts(good)).toEqual({
      ok: true,
      facts: { schema: "aigl-system/1", intendedPurpose: "Customer-support assistant that drafts refund decisions for human agents.", role: "deployer", riskTier: "not-high-risk", deploymentContext: "EU retail customers, chat widget." },
    });
  });

  it("redacts secret-like values in its text", () => {
    const r = parseSystemFacts(`${good}\n`.replace("chat widget.", "chat widget, key ghp_abcdefghijklmnopqrstuvwxyz0123."));
    expect(r.ok && r.facts.deploymentContext).not.toMatch(/ghp_abcdef/);
  });

  it.each([
    ["an unknown field", `${good}\nlegalStatus: compliant`],
    ["a role outside the list", good.replace("role: deployer", "role: owner")],
    ["a risk tier outside the list", good.replace("riskTier: not-high-risk", "riskTier: minimal")],
    ["a missing intended purpose", good.replace(/intendedPurpose:.*\n/, "")],
    ["another schema id", good.replace("aigl-system/1", "aigl-system/9")],
    ["text that is not YAML", "role: [deployer"],
    ["a list instead of a mapping", "- role: deployer"],
    ["a file over the size limit", `${good}\n# ${"x".repeat(MAX_SYSTEM_FACTS_BYTES)}`],
  ])("refuses %s", (_l, text) => {
    expect(parseSystemFacts(text)).toMatchObject({ ok: false, error: expect.any(String) });
  });

  it("finds a condition the declared facts contradict, and nothing when no facts are declared", () => {
    const facts = { schema: "aigl-system/1" as const, intendedPurpose: "x", role: "deployer" as const, riskTier: "not-high-risk" as const, deploymentContext: "" };
    const any = { entries: [] };
    expect(contradictsFacts("high_risk", any, facts)).toBe(true);
    expect(contradictsFacts("provider", any, facts)).toBe(true);
    expect(contradictsFacts("gpai_provider", any, facts)).toBe(true);
    expect(contradictsFacts("deployer", any, facts)).toBe(false);
    expect(contradictsFacts("unknown_needs_facts", any, facts)).toBe(false);
    expect(contradictsFacts("deployer", any, { ...facts, role: "provider" })).toBe(true);
    expect(contradictsFacts("high_risk", any, { ...facts, riskTier: "unknown" })).toBe(false);
    expect(contradictsFacts("provider", any, { ...facts, role: "provider-and-deployer" })).toBe(false);
    expect(contradictsFacts("high_risk", any, null)).toBe(false);
  });

  it("finds a chunk whose scope the declared facts rule out, whatever condition it is stated under", () => {
    const facts = { schema: "aigl-system/1" as const, intendedPurpose: "x", role: "provider" as const, riskTier: "not-high-risk" as const, deploymentContext: "" };
    // Art. 12(1) is selected for an audit log only by the high-risk logging entry.
    const logging = selectProvisions([target("C1", "logging", "audit-log", "removed")]).perTarget.get("C1")!.chunks.find((c) => c.chunkId === "eu-ai-act-2024-1689#Art. 12(1)")!;
    expect(contradictsFacts("provider", logging, facts)).toBe(true);
    expect(contradictsFacts("unknown_needs_facts", logging, facts)).toBe(true);
    expect(contradictsFacts("provider", logging, { ...facts, riskTier: "unknown" })).toBe(false);
    // Art. 15(1) is selected for an eval only by a high-risk entry for providers.
    const accuracy = selectProvisions([target("C1", "evaluation", "eval:bias")]).perTarget.get("C1")!.chunks.find((c) => c.chunkId === "eu-ai-act-2024-1689#Art. 15(1)")!;
    const deployer = { ...facts, role: "deployer" as const, riskTier: "high-risk" as const };
    expect(contradictsFacts("high_risk", accuracy, deployer)).toBe(true);
    expect(contradictsFacts("high_risk", accuracy, { ...deployer, role: "provider-and-deployer" })).toBe(false);
    expect(contradictsFacts("high_risk", accuracy, { ...deployer, role: "provider" })).toBe(false);
  });
});
