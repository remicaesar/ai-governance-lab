/**
 * M13 (docs/CORPUS.md, "Freshness"): chunk-level freshness and the watch list.
 *
 * - A chunk is "basis may have changed" when a pending development (a
 *   watch-list item) names a provision that contains it or that it contains,
 *   or when a newer successful reading of the text it was cut from hashes its
 *   provision differently (or, when the provision is not hashed, the document
 *   differs). In the app it also is when its provision changed since
 *   verified. Nothing here changes a status.
 * - The watch list is data under the developments mechanism
 *   (data/seed/developments.json): each pending item names its official
 *   source and next expected date, and none is verified.
 * - TIDE's grounded review sends each chunk's freshness; a stale chunk is
 *   never the sole basis of a claim (the checker removes it, counted as
 *   stale_basis_sole_basis) and, cited beside a current one, the pull
 *   request comment marks the claim itself.
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import developmentsFile from "@/data/seed/developments.json";
import sourcesFile from "@/data/seed/sources.json";
import { CORPORA, corpusWithStatus } from "@/lib/corpus";
import { BASIS_MAY_HAVE_CHANGED, chunkFreshness, corpusFreshness, type FreshnessCheck, type FreshnessDevelopment } from "@/lib/corpus/freshness";
import type { CorpusChunk } from "@/lib/corpus/schema";
import * as s from "@/lib/db/schema";
import { corpusChunksWithStatus } from "@/lib/services/corpus";
import { addDevelopment } from "@/lib/services/policy";
import { applyReferenceSeed, buildReferenceSeed, loadReferenceSeed, stateHashOfDevelopment } from "@/lib/services/reference-data";
import { insertCheck } from "@/lib/services/source-checks";
import { libraryChunkFreshness, type RunReview } from "@/lib/services/tide-review";
import comparisonFile from "@/data/jurisdictions/comparison.json";
import type { BasisOf } from "@/lib/signal-map";
import { indexDiff, selectProvisions } from "@/lib/tide/grounding";
import { buildReviewRequest, parseReviewReply, prepareDiff, reviewMarkdown, reviewTargets } from "@/lib/tide/model-review";
import { GROUNDED_REVIEW_FORMAT, type ChangeInput, type GroundedReviewInput } from "@/lib/tide/schema";
import { extractProvision } from "@/lib/sources/excerpt";
import { sha256 } from "@/lib/sources/normalise";
import { parseProvisions } from "@/lib/sources/provisions";
import { memoryDb } from "./helpers";

const AIA = "eu-ai-act-2024-1689";
const FILE = CORPORA.find((c) => c.sourceId === AIA)!;
const chunk = (ref: string) => FILE.chunks.find((c) => c.reference === ref)!;

const dev = (over: Partial<FreshnessDevelopment> = {}): FreshnessDevelopment => ({
  key: "watch-pmm",
  title: "Commission guidance and template on the post-market monitoring plan",
  eventType: "guidance",
  eventDate: "2027-09-02",
  sourceId: "eu-ai-omnibus-2026-1744",
  verificationStatus: "UNVERIFIED",
  pending: true,
  affects: [`${AIA}#Art. 72(3)`],
  ...over,
});

const read = (over: Partial<FreshnessCheck> = {}): FreshnessCheck => ({
  sourceId: FILE.textFrom.sourceId,
  checkedAt: "2027-01-10T08:00:00.000Z",
  outcome: "changed",
  endpoint: FILE.textFrom.endpoint,
  documentHash: "f".repeat(64),
  provisionHashes: {},
  ...over,
});

const none = { developments: [], checks: [] };

// The exact text the corpus was cut from (written by corpus:build), and the provision hashes `sources:refresh` would record on a text (lib/sources/refresh.ts).
const SNAPSHOT = zlib.gunzipSync(fs.readFileSync(path.join(process.cwd(), "tests", "fixtures", "corpus", `${FILE.textFrom.sourceId}.txt.gz`))).toString("utf8");
const refreshHashes = (text: string): Record<string, string | null> =>
  Object.fromEntries(FILE.chunks.map((c) => {
    const ex = extractProvision(text, c.reference);
    return [c.reference, ex ? sha256(ex.text) : null];
  }));

describe("chunk freshness from pending developments", () => {
  it("marks the affected provision, its points and the paragraph containing an affected point, and nothing else", () => {
    const inputs = { developments: [dev(), dev({ key: "watch-point", title: "A point-level item", affects: [`${AIA}#Art. 14(4)(e)`] })], checks: [] };
    const st = (ref: string) => chunkFreshness(FILE, chunk(ref), inputs).state;
    expect(st("Art. 72(3)")).toBe(BASIS_MAY_HAVE_CHANGED);
    expect(st("Art. 72(2)")).toBe("current");
    expect(st("Art. 14(4)(e)")).toBe(BASIS_MAY_HAVE_CHANGED);
    // The paragraph that contains the affected point contains its text.
    expect(st("Art. 14(4)")).toBe(BASIS_MAY_HAVE_CHANGED);
    expect(st("Art. 14(4)(d)")).toBe("current");
    expect(st("Art. 14(1)")).toBe("current");
    // A whole article affects every chunk of it, points included.
    const whole = { developments: [dev({ affects: [`${AIA}#Art. 13`] })], checks: [] };
    for (const c of FILE.chunks.filter((x) => x.reference.startsWith("Art. 13("))) expect(chunkFreshness(FILE, c, whole).state, c.reference).toBe(BASIS_MAY_HAVE_CHANGED);
    expect(chunkFreshness(FILE, chunk("Art. 12(1)"), whole).state).toBe("current");
  });

  it("says why, with the item's title, expected date and verification status, in one deterministic note", () => {
    const f = chunkFreshness(FILE, chunk("Art. 72(3)"), { developments: [dev()], checks: [] });
    expect(f.reasons).toEqual([expect.objectContaining({ kind: "pending_development", key: "watch-pmm", expected: "2027-09-02", verificationStatus: "UNVERIFIED", sourceId: "eu-ai-omnibus-2026-1744" })]);
    expect(f.note).toMatch(/^Basis may have changed: /);
    expect(f.note).toContain("Commission guidance and template on the post-market monitoring plan");
    expect(f.note).toContain("expected 2027-09-02");
    expect(f.note).toContain("unverified");
    expect(chunkFreshness(FILE, chunk("Art. 72(3)"), { developments: [dev()], checks: [] })).toEqual(f);
    expect(chunkFreshness(FILE, chunk("Art. 72(2)"), none)).toEqual({ state: "current", reasons: [], note: "" });
  });

  it("ignores a development that is not pending, one about another record, and one naming the record alone only when it is another record", () => {
    const st = (d: FreshnessDevelopment) => chunkFreshness(FILE, chunk("Art. 72(3)"), { developments: [d], checks: [] }).state;
    expect(st(dev({ pending: false }))).toBe("current");
    expect(st(dev({ affects: [`eu-gdpr-2016-679#Art. 72(3)`] }))).toBe("current");
    expect(st(dev({ affects: [] }))).toBe("current");
    // An item naming the record without a provision affects every chunk of it; the text and citation records count as the chunk's.
    expect(st(dev({ affects: [AIA] }))).toBe(BASIS_MAY_HAVE_CHANGED);
    expect(st(dev({ affects: [FILE.textFrom.sourceId] }))).toBe(BASIS_MAY_HAVE_CHANGED);
    expect(st(dev({ affects: ["eu-ai-omnibus-2026-1744#Art. 72(3)"] }))).toBe("current");
    expect(st(dev({ affects: ["us-colorado-sb26-189"] }))).toBe("current");
  });
});

describe("chunk freshness from source checks", () => {
  it("marks a chunk whose provision a newer reading of the text hashes differently, or cannot locate, and not one it hashes the same", () => {
    const c = chunk("Art. 12(1)");
    const st = (r: FreshnessCheck, ch: CorpusChunk = c) => chunkFreshness(FILE, ch, { developments: [], checks: [r] });
    expect(st(read({ provisionHashes: { "Art. 12(1)": "0".repeat(64) } })).state).toBe(BASIS_MAY_HAVE_CHANGED);
    expect(st(read({ provisionHashes: { "Art. 12(1)": "0".repeat(64) } })).reasons).toEqual([expect.objectContaining({ kind: "provision_changed", sourceId: FILE.textFrom.sourceId, checkedAt: "2027-01-10T08:00:00.000Z" })]);
    expect(st(read({ provisionHashes: { "Art. 12(1)": null } })).state).toBe(BASIS_MAY_HAVE_CHANGED);
    // The newer reading hashes this provision as the build recorded the refresh would: the document changed elsewhere.
    expect(st(read({ provisionHashes: { "Art. 12(1)": c.refreshHash } })).state).toBe("current");
    // A chunk whose provision the refresh could not locate in the corpus's own text can only be compared as a document.
    expect(st(read({ provisionHashes: { "Art. 12(1)": "0".repeat(64) } }), { ...c, refreshHash: null }).reasons).toEqual([expect.objectContaining({ kind: "document_changed" })]);
    // Not hashed: the document is what can be compared.
    expect(st(read()).reasons).toEqual([expect.objectContaining({ kind: "document_changed" })]);
    expect(st(read()).note).toMatch(/newer reading/);
  });

  it("compares like with like: a newer reading hashing every provision as the refresh does on the corpus's own text marks none changed", () => {
    const all = corpusFreshness(FILE, { developments: [], checks: [read({ provisionHashes: refreshHashes(SNAPSHOT) })] });
    expect([...all.values()].filter((f) => f.reasons.some((r) => r.kind === "provision_changed"))).toEqual([]);
    // Only chunks the refresh's excerpt does not wholly hold (a lead-in without its points) fall back to the document comparison.
    const stale = [...all].filter(([, f]) => f.state !== "current").map(([id]) => id.slice(AIA.length + 1));
    expect(stale).toEqual(["Art. 13(3)(b)", "Art. 53(1)(b)"]);
    expect(stale.map((r) => all.get(`${AIA}#${r}`)!.reasons.map((x) => x.kind))).toEqual([["document_changed"], ["document_changed"]]);
  });

  it.each([
    ["Art. 12(1)", "automatic recording of events (logs) over the lifetime", "automatic keeping of events (logs) over the lifetime"],
    // A point under a point: the refresh's excerpt of Art. 13(3)(b) is its lead-in only, so its hash cannot vouch for (ii).
    ["Art. 13(3)(b)(ii)", "against which the high-risk AI system has been tested and validated", "against which the high-risk AI system has been tested and checked"],
  ])("a word changed in %s marks every chunk whose text holds it, and leaves unrelated ones current", (_ref, phrase, replacement) => {
    const edited = SNAPSHOT.replace(phrase, replacement);
    expect(edited).not.toBe(SNAPSHOT);
    const all = corpusFreshness(FILE, { developments: [], checks: [read({ provisionHashes: refreshHashes(edited) })] });
    const holding = FILE.chunks.filter((c) => c.text.includes(phrase));
    expect(holding.length).toBeGreaterThan(0);
    for (const c of holding) expect(all.get(c.chunkId)!.state, c.reference).toBe(BASIS_MAY_HAVE_CHANGED);
    const changed = [...all].filter(([, f]) => f.reasons.some((r) => r.kind === "provision_changed")).map(([id]) => id.slice(AIA.length + 1));
    for (const ref of changed) expect(extractProvision(SNAPSHOT, ref)!.text).toContain(phrase);
    expect(all.get(`${AIA}#Art. 14(1)`)!.state).toBe("current");
    expect(all.get(`${AIA}#Art. 12(2)`)!.state).toBe("current");
  });

  it("ignores a reading that is not newer than the corpus's, one of the same text, one that failed, and one of another record", () => {
    const st = (r: FreshnessCheck) => chunkFreshness(FILE, chunk("Art. 12(1)"), { developments: [], checks: [r] }).state;
    expect(st(read({ checkedAt: FILE.textFrom.checkedAt }))).toBe("current");
    expect(st(read({ checkedAt: "2026-01-01T00:00:00.000Z" }))).toBe("current");
    expect(st(read({ documentHash: FILE.textFrom.documentHash }))).toBe("current");
    expect(st(read({ outcome: "failed", documentHash: null }))).toBe("current");
    expect(st(read({ outcome: "blocked" }))).toBe("current");
    expect(st(read({ sourceId: "eu-gdpr-2016-679" }))).toBe("current");
    // Only the newest successful reading counts: an older changed one followed by a reading of the corpus's text is current.
    expect(chunkFreshness(FILE, chunk("Art. 12(1)"), { developments: [], checks: [read(), read({ checkedAt: "2027-02-01T00:00:00.000Z", outcome: "changed", documentHash: FILE.textFrom.documentHash })] }).state).toBe("current");
  });

  it("adds what the Library's own freshness found: a provision changed since verified", () => {
    const f = chunkFreshness(FILE, chunk("Art. 12(2)"), { developments: [], checks: [], changedSinceVerified: [{ sourceId: AIA, provisions: ["Art. 12"] }] });
    expect(f.reasons).toEqual([{ kind: "changed_since_verified", sourceId: AIA, provision: "Art. 12" }]);
    expect(chunkFreshness(FILE, chunk("Art. 13(1)"), { developments: [], checks: [], changedSinceVerified: [{ sourceId: AIA, provisions: ["Art. 12"] }] }).state).toBe("current");
  });

  it("computes the whole corpus at once, in document order", () => {
    const all = corpusFreshness(FILE, { developments: [dev()], checks: [] });
    expect([...all.keys()]).toEqual(FILE.chunks.map((c) => c.chunkId));
    expect([...all.values()].filter((f) => f.state === BASIS_MAY_HAVE_CHANGED)).toHaveLength(1);
  });
});

type SeedDev = { key: string; title: string; eventType: string; eventDate: string; instrumentStatus: string; sourceId: string; verificationStatus: string; pending?: boolean; affects?: string[] };
const WATCH = (developmentsFile.developments as SeedDev[]).filter((d) => d.pending);

describe("the watch list (data/seed/developments.json)", () => {
  it("keeps pending instruments as developments, each with its official source, its next expected date and nothing verified", () => {
    expect(WATCH.length).toBeGreaterThanOrEqual(10);
    const ids = new Set(sourcesFile.sources.map((x) => x.id));
    for (const d of WATCH) {
      expect(ids.has(d.sourceId), d.key).toBe(true);
      expect(d.eventDate, d.key).toMatch(/^\d{4}-\d{2}(-\d{2})?$/);
      expect(d.verificationStatus, d.key).toBe("UNVERIFIED");
      expect(d.instrumentStatus, d.key).toMatch(/^Pending/);
      for (const a of d.affects ?? []) {
        const [sourceId, reference] = a.split("#");
        expect(ids.has(sourceId), `${d.key}: ${a}`).toBe(true);
        if (reference !== undefined) expect(parseProvisions(reference), `${d.key}: ${a}`).toEqual({ refs: [reference], structured: true });
      }
    }
    // The kinds the plan names: AI Act delegated acts and guidance, harmonised standards, the GPAI Code of Practice, a state law in progress.
    const text = WATCH.map((d) => `${d.title} ${d.sourceId}`).join("\n");
    expect(text).toMatch(/delegated act/i);
    expect(text).toMatch(/post-market monitoring/i);
    expect(text).toMatch(/prEN 18229-1/);
    expect(text).toMatch(/Code of Practice/);
    expect(text).toMatch(/Colorado/);
  });

  it("the seed loader accepts pending and affects, and refuses an affects entry naming an unknown record or an unparsable provision", () => {
    expect(loadReferenceSeed().developments.filter((d) => d.pending).map((d) => d.key)).toEqual(WATCH.map((d) => d.key));
    const raw = (affects: string[]) => ({ ...developmentsFile, developments: [...developmentsFile.developments, { ...WATCH[0], key: "x-test", affects }] });
    expect(() => buildReferenceSeed({ sources: sourcesFile, developments: raw(["no-such-record#Art. 1"]), comparison: comparisonFile })).toThrow(/unknown source no-such-record/);
    expect(() => buildReferenceSeed({ sources: sourcesFile, developments: raw([`${AIA}#Art. 72(3) and 72(4)`]), comparison: comparisonFile })).toThrow();
  });

  it("marks the committed corpus from the seed: the provisions the watch list names are stale, the others current", () => {
    const withStatus = corpusWithStatus(FILE);
    const f = (ref: string) => withStatus.chunks.find((c) => c.reference === ref)!.freshness;
    for (const ref of ["Art. 72(3)", "Art. 11(1)", "Art. 9(10)", "Art. 73(1)", "Art. 12(1)", "Art. 12(2)(a)"]) expect(f(ref).state, ref).toBe(BASIS_MAY_HAVE_CHANGED);
    for (const ref of ["Art. 14(4)(e)", "Art. 14(1)", "Art. 13(3)(f)", "Art. 19(1)", "Annex IV point 2(a)", "Art. 72(1)"]) expect(f(ref).state, ref).toBe("current");
    expect(f("Art. 72(3)").note).toMatch(/post-market monitoring/);
    expect(f("Art. 72(3)").note).toContain("2027-09-02");
    // The status is unchanged by freshness.
    expect(withStatus.chunks.find((c) => c.reference === "Art. 72(3)")!.status).toBe("REQUIRES_UPDATE");
  });
});

describe("the watch list in a study database", () => {
  it("seeds pending items with what they affect, and the corpus reads freshness from the database", () => {
    const db = memoryDb();
    const row = db.select().from(s.regulatoryDevelopments).where(eq(s.regulatoryDevelopments.seedKey, WATCH[0].key)).get()!;
    expect(row.pending).toBe(true);
    expect(row.affects).toEqual(WATCH[0].affects ?? []);
    const chunks = corpusChunksWithStatus(db, AIA);
    expect(chunks.find((c) => c.reference === "Art. 72(3)")!.freshness.state).toBe(BASIS_MAY_HAVE_CHANGED);
    expect(chunks.find((c) => c.reference === "Art. 14(4)(e)")!.freshness.state).toBe("current");
  });

  it("follows the database: a resolved item clears, a local reading with new text marks the chunk", () => {
    const db = memoryDb();
    const key = (developmentsFile.developments as SeedDev[]).find((d) => d.pending && (d.affects ?? []).includes(`${AIA}#Art. 72(3)`))!.key;
    db.update(s.regulatoryDevelopments).set({ pending: false }).where(eq(s.regulatoryDevelopments.seedKey, key)).run();
    expect(corpusChunksWithStatus(db, AIA).find((c) => c.reference === "Art. 72(3)")!.freshness.state).toBe("current");
    insertCheck(db, {
      sourceId: FILE.textFrom.sourceId,
      checkedAt: "2027-01-10T08:00:00.000Z",
      origin: "refresh",
      recipe: "celex",
      endpoint: FILE.textFrom.endpoint,
      outcome: "changed",
      documentHash: "f".repeat(64),
      provisionHashes: { "Art. 14(1)": "0".repeat(64), "Art. 14(4)(e)": refreshHashes(SNAPSHOT)["Art. 14(4)(e)"] },
    });
    const after = corpusChunksWithStatus(db, AIA);
    expect(after.find((c) => c.reference === "Art. 14(1)")!.freshness.reasons.map((r) => r.kind)).toEqual(["provision_changed"]);
    expect(after.find((c) => c.reference === "Art. 14(4)(e)")!.freshness.state).toBe("current");
    expect(after.find((c) => c.reference === "Art. 19(1)")!.freshness.reasons.map((r) => r.kind)).toEqual(["document_changed"]);
    // Statuses never move.
    expect(after.find((c) => c.reference === "Art. 14(1)")!.status).toBe("UNVERIFIED");
  });

  it("gives the pull request's page the live freshness of each chunk the review cites", () => {
    const db = memoryDb();
    const obligation = (chunkId: string | null) => ({ chunkId, sourceId: chunkId ? AIA : null, provision: "p", status: "UNVERIFIED", appliesIf: "high_risk", quote: "q", why: "w" });
    const review = { review: {}, byChange: new Map([[1, { obligations: [obligation(`${AIA}#Art. 72(3)`), obligation(`${AIA}#Art. 14(1)`), obligation(null)] }]]) } as unknown as RunReview;
    const live = libraryChunkFreshness(db, review);
    expect([...live.keys()].sort()).toEqual([`${AIA}#Art. 14(1)`, `${AIA}#Art. 72(3)`]);
    expect(live.get(`${AIA}#Art. 72(3)`)!.state).toBe(BASIS_MAY_HAVE_CHANGED);
    expect(live.get(`${AIA}#Art. 14(1)`)!.state).toBe("current");
  });

  it("a development a person adds is not pending, and seeding the watch list leaves the hash of every other seeded development unchanged", () => {
    const db = memoryDb();
    expect(addDevelopment(db, { jurisdiction: "EU", title: "Something", eventType: "other", eventDate: "2027-01-01", sourceId: AIA }).pending).toBe(false);
    // A record that is not on the watch list hashes as it did before M13, so it never counts as edited locally.
    const plain = loadReferenceSeed().developments.find((d) => !d.pending)!;
    const row = db.select().from(s.regulatoryDevelopments).where(eq(s.regulatoryDevelopments.seedKey, plain.key)).get()!;
    expect(stateHashOfDevelopment(row)).toBe(row.seedHash);
    expect(stateHashOfDevelopment(row)).toBe(stateHashOfDevelopment({ ...row, pending: false, affects: [] }));
    // Applying the seed again changes nothing.
    expect(applyReferenceSeed(db, loadReferenceSeed())).toEqual({ inserted: 0, updated: 0, flagged: 0 });
  });
});

describe("TIDE's grounded review carries chunk freshness", () => {
  const logging = (over: Partial<ChangeInput> = {}): ChangeInput => ({
    kind: "removed",
    significance: "high",
    rule: "logging-removed",
    reason: "audit logging removed",
    category: "logging",
    subject: "audit-log",
    filePath: "src/agent.ts",
    lineStart: 11,
    lineEnd: 11,
    evidence: "auditLog.write(entry);",
    detectorId: "logging",
    changes: [],
    ...over,
  });
  const targets = reviewTargets([logging()]);

  it("sends each chunk's freshness with a note when its basis may have changed", () => {
    const selection = selectProvisions(targets);
    const stale = selection.chunks.find((c) => c.chunkId === `${AIA}#Art. 12(1)`)!;
    expect(stale.freshness.state).toBe(BASIS_MAY_HAVE_CHANGED);
    expect(selection.chunks.find((c) => c.chunkId === `${AIA}#Art. 19(1)`)!.freshness.state).toBe("current");
    const body = buildReviewRequest({ model: "claude-sonnet-5-5", diff: prepareDiff("+x", []), targets, notReviewed: 0, secrets: [], nonce: "n0nce", selection, facts: { state: "none", facts: null, note: "" } });
    const sent = JSON.parse(body.messages[0].content[0].text.slice(body.messages[0].content[0].text.indexOf("\n[") + 1)) as { chunk_id: string; freshness: string; freshness_note?: string }[];
    const art12 = sent.find((c) => c.chunk_id === `${AIA}#Art. 12(1)`)!;
    expect(art12.freshness).toBe(BASIS_MAY_HAVE_CHANGED);
    expect(art12.freshness_note).toMatch(/prEN 18229-1/);
    const art19 = sent.find((c) => c.chunk_id === `${AIA}#Art. 19(1)`)!;
    expect(art19).toMatchObject({ freshness: "current" });
    expect(art19.freshness_note).toBeUndefined();
    // The selection takes freshness from the caller when given (the app, or a test).
    const custom = selectProvisions(targets, { freshnessOf: () => ({ state: BASIS_MAY_HAVE_CHANGED, reasons: [], note: "Basis may have changed: test." }) });
    expect(custom.chunks.every((c) => c.freshness.note === "Basis may have changed: test.")).toBe(true);
  });

  describe("a stale chunk is never the sole basis of a claim", () => {
    const DIFF = ["diff --git a/src/agent.ts b/src/agent.ts", "--- a/src/agent.ts", "+++ b/src/agent.ts", "@@ -10,3 +10,2 @@", "   const entry = build();", "-  auditLog.write(entry);", "   return entry;"].join("\n");
    const ART_12_1 = `${AIA}#Art. 12(1)`;
    const ART_19_1 = `${AIA}#Art. 19(1)`;
    const art12 = { chunk_id: ART_12_1, provision_quote: "technically allow for the automatic recording of events", applies_if: "high_risk", why: "w" };
    const art19 = { chunk_id: ART_19_1, provision_quote: "shall keep the logs referred to in Article 12(1)", applies_if: "high_risk", why: "w" };
    const item = (obligations: unknown[]) => ({
      id: "C1",
      evidence: [{ file: "src/agent.ts", line: 11, quote: "auditLog.write(entry);" }],
      obligations,
      abstain: null,
      explanation: "e",
      controls: [],
      remediation: "r",
      accept_rationale: "a",
      confidence: "medium",
    });
    const parse = (obligations: unknown[], statusOf: BasisOf = () => ({ status: "UNVERIFIED", refs: [], reason: "test" })) =>
      parseReviewReply(JSON.stringify({ summary: "s", changes: [item(obligations)] }), { targets, selection: selectProvisions(targets, { statusOf }), diffIndex: indexDiff(DIFF), facts: null, isPromptLine: () => false });

    it("removes the provisions of a change review that rests only on a chunk whose basis may have changed, counted under their own reason", () => {
      const p = parse([art12]);
      expect(p.items).toHaveLength(1);
      expect(p.items[0].obligations).toEqual([]);
      expect(p.dropped).toEqual([{ reason: "stale_basis_sole_basis", count: 1 }]);
    });

    it("keeps a stale chunk cited beside a current one", () => {
      const p = parse([art12, art19]);
      expect(p.items[0].obligations!.map((o) => o.chunkId)).toEqual([ART_12_1, ART_19_1]);
      expect(p.dropped).toEqual([]);
    });

    it("removes a stale chunk cited only beside one that requires update, and keeps the Requires update reason when every chunk requires update", () => {
      const art19RequiresUpdate: BasisOf = (_s, r) => ({ status: r === "Art. 19(1)" ? "REQUIRES_UPDATE" : "UNVERIFIED", refs: [], reason: "test" });
      expect(parse([art12, art19], art19RequiresUpdate).dropped).toEqual([{ reason: "stale_basis_sole_basis", count: 2 }]);
      const allRequireUpdate: BasisOf = () => ({ status: "REQUIRES_UPDATE", refs: [], reason: "test" });
      expect(parse([art12, art19], allRequireUpdate).dropped).toEqual([{ reason: "requires_update_sole_basis", count: 2 }]);
    });
  });

  it("marks, in the pull request comment, every cited provision whose basis may have changed", () => {
    const review: GroundedReviewInput = {
      format: GROUNDED_REVIEW_FORMAT,
      generatedBy: "model",
      model: "claude-sonnet-5-5",
      requestedModel: "claude-sonnet-5-5",
      generatedAt: "2027-01-10T08:00:00.000Z",
      status: "ok",
      reason: "",
      summary: "Audit logging is removed.",
      items: [
        {
          change: 0,
          evidence: [{ file: "src/agent.ts", line: 11, side: "old", quote: "auditLog.write(entry);", withheld: false }],
          obligations: [
            { chunkId: `${AIA}#Art. 12(1)`, appliesIf: "high_risk", quote: "allow for the automatic recording of events", why: "w" },
            { chunkId: `${AIA}#Art. 19(1)`, appliesIf: "high_risk", quote: "keep the logs", why: "w" },
          ],
          abstain: null,
          explanation: "e",
          controls: [],
          remediation: "",
          acceptRationale: "",
          confidence: "medium",
        },
      ],
    } as GroundedReviewInput;
    const md = reviewMarkdown(review, [logging()]);
    const line = (ref: string) => md.split("\n").find((l) => l.startsWith(`- AI Act ${ref} `))!;
    expect(line("Art. 12(1)")).toMatch(/basis may have changed/i);
    expect(line("Art. 12(1)")).toMatch(/prEN 18229-1/);
    expect(line("Art. 19(1)")).not.toMatch(/basis may have changed/i);
  });
});
