/**
 * The obligation-to-signal map (data/signal-map/v1.json) and the cross-regime
 * crosswalk scaffold (data/frameworks/crosswalk.json): detection research plan
 * §5.3 and §5.4, milestone M7. See docs/SIGNAL_MAP.md.
 *
 * Both files are lab interpretation, labelled as a draft view. Neither stores
 * a verification status: every status is read from the Library when the map
 * is used (lib/signal-map/index.ts, lib/services/signal-map.ts).
 */
import { z } from "zod";
import { FINDING_CATEGORIES } from "@/lib/repo-scan/types";

export const SIGNAL_MAP_FORMAT = "aigl-signal-map/1";
export const CROSSWALK_FORMAT = "aigl-crosswalk/1";

const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const sourceId = z.string().regex(/^[a-z0-9][a-z0-9-]*$/);
/** A corpus chunk id: `<source id>#<reference>` (lib/corpus/schema.ts). */
const chunkId = z.string().regex(/^[a-z0-9][a-z0-9-]*#\S.*$/);
const prose = z.string().trim().min(1);

/** A finding subject, exact (`audit-log`), by prefix (`tracing:*`) or any subject of the category (`*`). */
export const subjectPattern = z.string().regex(/^(?:\*|[a-z0-9][a-z0-9_.:/@-]*\*?)$/);

/** The AI Act roles the screening records (ScreeningResult.roles). */
export const SIGNAL_MAP_ROLES = ["provider", "deployer"] as const;
/**
 * The screening fact an entry's tier is read from:
 * - `high-risk`: ScreeningResult.highRisk.status, and the AI Act applicability (the screening rates the high-risk route on its own facts);
 * - `gpai-model`: the answer to `g_is_gpai_model` (the organisation places a general-purpose AI model on the market), together with the AI Act's reach: ScreeningResult.euNexus and no Art. 2 exclusion (`excluded_scope`). Not applicability, which also needs an AI system (Art. 3(1)), which a model need not be;
 * - `any-ai-system`: ScreeningResult.applicability (the AI Act applies at all);
 * - `screening-answers`: the screening answers alone, for obligations outside the AI Act (GDPR, Colorado, CCD2, ECOA, NYC LL144): neither AI Act applicability nor AI Act roles are read.
 */
export const SIGNAL_MAP_TIERS = ["high-risk", "gpai-model", "any-ai-system", "screening-answers"] as const;
export type SignalMapRole = (typeof SIGNAL_MAP_ROLES)[number];
export type SignalMapTier = (typeof SIGNAL_MAP_TIERS)[number];

export const signalSchema = z
  .object({
    category: z.enum(FINDING_CATEGORIES),
    subject: subjectPattern,
    /** What a finding of this signal is, in a few words. */
    reads: prose,
  })
  .strict();
export type Signal = z.infer<typeof signalSchema>;
/** A signal's key, `<category>|<subject>`, as a change to rate names it. */
export const signalKey = (s: { category: string; subject: string }) => `${s.category}|${s.subject}`;

export const appliesIfSchema = z
  .object({
    /** Any of these roles, as the screening records them. None for the `screening-answers` tier. */
    roles: z.array(z.enum(SIGNAL_MAP_ROLES)).default([]),
    tier: z.enum(SIGNAL_MAP_TIERS),
    /** Screening answers that must also hold (question id, accepted answers). */
    answers: z.array(z.object({ question: z.string().min(1), oneOf: z.array(z.string().min(1)).min(1) }).strict()).default([]),
    /** Whether every answer must hold (`all`) or one is enough (`any`). */
    answersMatch: z.enum(["all", "any"]).default("all"),
    /** The condition in words, including what the screening cannot tell. Interpretation. */
    note: prose,
  })
  .strict()
  .superRefine((c, ctx) => {
    if (c.tier === "screening-answers") {
      if (c.roles.length) ctx.addIssue({ code: "custom", path: ["roles"], message: "The screening-answers tier reads no AI Act role." });
      if (!c.answers.length) ctx.addIssue({ code: "custom", path: ["answers"], message: "The screening-answers tier needs at least one screening answer." });
    } else if (!c.roles.length) ctx.addIssue({ code: "custom", path: ["roles"], message: "An AI Act tier needs at least one role." });
    if (c.answersMatch === "any" && c.answers.length < 2) ctx.addIssue({ code: "custom", path: ["answersMatch"], message: "`any` needs at least two answers." });
  });

export const CHANGE_KINDS = ["added", "removed", "changed"] as const;

/**
 * Framework references, ids only (decision D9(a): no text), each held to data/frameworks/framework-ids.json by a test.
 * OWASP Top 10 for LLM applications with its edition, as OWASP writes it (`LLM01:2025`: the 2026 list renumbers the
 * items, so a bare `LLM01` would be ambiguous), and for agentic applications (`ASI01`, one edition so far).
 */
const owaspId = z.string().regex(/^(?:LLM\d{2}:20\d{2}|ASI\d{2})$/);
/** A MITRE ATLAS technique or mitigation id (`AML.T0051`). */
const atlasId = z.string().regex(/^AML\.[TM]\d{4}(?:\.\d{3})?$/);
/** A NIST AI RMF 1.0 subcategory id (`MEASURE 2.4`). */
const nistId = z.string().regex(/^(?:GOVERN|MAP|MEASURE|MANAGE) \d+\.\d+$/);

export const signalMapEntrySchema = z
  .object({
    id: slug,
    title: prose,
    /** The row of the plan's §5.3 table the entry comes from. */
    planRow: z.number().int().min(1).max(25),
    /** The obligation in one sentence. Interpretation. */
    obligation: prose,
    /** The provisions the entry cites: corpus chunk ids only (a test checks each exists). */
    provisions: z.array(chunkId),
    /** Provisions the obligation rests on that the corpus does not hold yet: named on their Library record, never cited, until the corpus adds them. An empty reference points at the whole record (one with no provision to name). */
    notYetInCorpus: z.array(z.object({ sourceId, reference: z.string(), note: prose }).strict()),
    appliesIf: appliesIfSchema,
    /** Detector signals whose presence is relevant evidence (a test checks the real detectors report each). */
    signals: z.array(signalSchema),
    /** What the plan names as a signal that no detector reports yet. */
    detectorGaps: z.array(prose).default([]),
    /** Set when the obligation has no code signal at all, saying why. */
    noCodeSignal: prose.optional(),
    /** What a matching finding suggests, and what it does not establish. */
    presenceMeans: prose,
    /** What a scan without a matching finding does not prove. */
    absenceDoesNotProve: prose,
    /** What a reviewer would ask to see to assess the obligation. */
    evidence: z.array(prose).min(1),
    /** Pull-request changes worth rating (input for M4; no significance is set here). */
    changesToRate: z.array(z.object({ change: z.enum(CHANGE_KINDS), signals: z.array(z.string().regex(/^[a-z_]+\|\S+$/)).min(1), note: prose }).strict()).default([]),
    /** The lab's reading of the provisions for this purpose, labelled as interpretation. */
    interpretation: prose,
    /** Security framework references the plan ties to the entry, ids only (D9(a)); not in the Library, never cited. */
    owasp: z.array(owaspId).default([]),
    atlas: z.array(atlasId).default([]),
    nist: z.array(nistId).default([]),
    draftView: z.literal(true),
  })
  .strict()
  .superRefine((e, ctx) => {
    if (e.provisions.length + e.notYetInCorpus.length === 0) ctx.addIssue({ code: "custom", path: ["provisions"], message: "An entry rests on at least one provision (in the corpus, or named as not yet in it)." });
    const own = new Set(e.signals.map(signalKey));
    e.changesToRate.forEach((c, i) => {
      for (const s of c.signals) if (!own.has(s)) ctx.addIssue({ code: "custom", path: ["changesToRate", i, "signals"], message: `${s} is not one of this entry's signals.` });
    });
    if (e.signals.length === 0 && e.detectorGaps.length === 0 && !e.noCodeSignal) ctx.addIssue({ code: "custom", path: ["signals"], message: "An entry without signals says why (detectorGaps or noCodeSignal)." });
  });
export type SignalMapEntry = z.infer<typeof signalMapEntrySchema>;

export const signalMapFileSchema = z
  .object({
    format: z.literal(SIGNAL_MAP_FORMAT),
    version: z.string().regex(/^\d+\.\d+\.\d+$/),
    title: prose,
    /** The date the entries were drafted, and the legal position they assume. */
    asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    lawAsOf: prose,
    draftedBy: prose,
    draftView: z.literal(true),
    /** The label every view of the map shows. */
    interpretation: prose,
    /** Absence of a signal proves nothing; written once here and per entry. */
    absenceRule: prose,
    /** How to read statuses: never stored here. */
    statusNote: prose,
    entries: z.array(signalMapEntrySchema).min(1),
  })
  .strict();
export type SignalMapFile = z.infer<typeof signalMapFileSchema>;

// ---------------------------------------------------------------- crosswalk

/** The AI Act and the CRA (nodes are corpus chunks), NIST AI RMF 1.0, ISO/IEC 42001, and (M12) the OWASP Top 10 lists and MITRE ATLAS, whose ids data/frameworks/framework-ids.json holds. */
export const CROSSWALK_FRAMEWORKS = ["ai-act", "cra", "nist-ai-rmf", "iso-iec-42001", "owasp-llm", "owasp-agentic", "mitre-atlas"] as const;
/** How `from` relates to `to`. Never equivalence (plan §5.4). */
export const CROSSWALK_RELATIONS = ["addresses", "partially addresses", "related"] as const;

export const crosswalkNodeSchema = z
  .object({
    /** `<framework>:<ref>`. */
    id: z.string().min(1),
    framework: z.enum(CROSSWALK_FRAMEWORKS),
    /** The Library record the node belongs to; its status is read there. */
    sourceId,
    /** The provision or identifier on that record ("Art. 12(1)", "MEASURE 2.4", "FDIS B.6.2.8", "LLM01:2025", "AML.T0051"). For the AI Act and the CRA, a corpus chunk's reference. */
    ref: z.string().min(1),
    /** A short title (ISO/IEC: the clause title as the cited crosswalk gives it; OWASP and ATLAS: the item's title as the list gives it; never text). */
    title: z.string().min(1).max(120).optional(),
    /** A short attributed quote, only from an open-licence text (NIST). */
    quote: z.object({ text: z.string().min(1).max(300), attribution: z.string().min(1) }).strict().optional(),
  })
  .strict()
  .superRefine((n, ctx) => {
    if (n.id !== `${n.framework}:${n.ref}`) ctx.addIssue({ code: "custom", path: ["id"], message: "A node id is <framework>:<ref>." });
    if (n.framework !== "nist-ai-rmf" && n.quote) ctx.addIssue({ code: "custom", path: ["quote"], message: "Only open-licence NIST text is quoted; AI Act and CRA text is in the corpus, ISO/IEC text is never reproduced, and OWASP (CC BY-SA) and ATLAS items are ids and titles only." });
  });

export const crosswalkFileSchema = z
  .object({
    format: z.literal(CROSSWALK_FORMAT),
    title: prose,
    asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    draftView: z.literal(true),
    note: prose,
    /** How each framework's material is handled (decision D9(a): ids, titles and short attributed quotes only). */
    licences: z.array(z.object({ framework: z.enum(CROSSWALK_FRAMEWORKS), handling: prose }).strict()).min(1),
    /** Published crosswalks an edge relies on, with the copy read. */
    publishedCrosswalks: z
      .array(
        z
          .object({
            key: slug,
            title: prose,
            publisher: prose,
            url: z.string().regex(/^https:\/\/\S+$/),
            fetchedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
            sha256: z.string().regex(/^[0-9a-f]{64}$/),
            note: prose,
          })
          .strict(),
      )
      .default([]),
    nodes: z.array(crosswalkNodeSchema).min(1),
    edges: z
      .array(
        z
          .object({
            from: z.string().min(1),
            to: z.string().min(1),
            relation: z.enum(CROSSWALK_RELATIONS),
            note: prose,
            draftView: z.literal(true),
            basis: z
              .discriminatedUnion("kind", [
                z.object({ kind: z.literal("published-crosswalk"), document: slug, locator: prose }).strict(),
                z.object({ kind: z.literal("lab-interpretation") }).strict(),
                z.object({ kind: z.literal("statutory"), chunk: z.string().min(1), quote: prose }).strict(),
              ])
              .optional(),
            /** Who checked the edge against which texts: an agent proposal, never a verification. */
            check: z.object({ by: prose, date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), what: prose }).strict().optional(),
          })
          .strict(),
      )
      .min(1),
  })
  .strict();
export type CrosswalkFile = z.infer<typeof crosswalkFileSchema>;
export type CrosswalkNode = z.infer<typeof crosswalkNodeSchema>;
