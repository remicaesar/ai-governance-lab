/**
 * The security and risk framework identifiers the obligation-to-signal map
 * and the crosswalk refer to (data/frameworks/framework-ids.json; detection
 * research plan §5.1 Tier 2 and §5.4, milestone M12): OWASP's Top 10 lists
 * for LLM and agentic applications, MITRE ATLAS and the NIST AI RMF 1.0 Core.
 *
 * Each list was read from the publisher's copy on the date it records. Only
 * ids and short titles are kept (decision D9(a)); no status is stored: each
 * list's status is its Library record's.
 */
import idsJson from "@/data/frameworks/framework-ids.json";
import { z } from "zod";

export const FRAMEWORK_IDS_FORMAT = "aigl-framework-ids/1";
const prose = z.string().trim().min(1);

export const frameworkIdsFileSchema = z
  .object({
    format: z.literal(FRAMEWORK_IDS_FORMAT),
    asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    note: prose,
    frameworks: z
      .array(
        z
          .object({
            key: z.string().regex(/^[a-z0-9][a-z0-9.-]*$/),
            /** The Library record the list belongs to. */
            sourceId: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
            title: prose,
            idForm: prose,
            licence: z.object({ name: prose, handling: prose, attribution: prose }).strict(),
            read: z.object({ url: z.string().regex(/^https:\/\/\S+$/), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), by: prose, sha256: z.string().regex(/^[0-9a-f]{64}$/).optional() }).strict(),
            /** Ids, with the publisher's short title where the licence allows it (never a description). */
            ids: z.array(z.object({ id: z.string().min(1), title: z.string().min(1).max(120).optional(), kind: z.string().min(1).optional() }).strict()).min(1),
          })
          .strict(),
      )
      .min(1),
  })
  .strict();
export type FrameworkIdsFile = z.infer<typeof frameworkIdsFileSchema>;
export type FrameworkList = FrameworkIdsFile["frameworks"][number];

export const FRAMEWORK_IDS: FrameworkIdsFile = frameworkIdsFileSchema.parse(idsJson);

/** The list a key names ("owasp-llm-2025", "mitre-atlas-2026.11", "nist-ai-rmf-1.0"). */
export function frameworkList(key: string): FrameworkList {
  const l = FRAMEWORK_IDS.frameworks.find((f) => f.key === key);
  if (!l) throw new Error(`No framework list ${key} in data/frameworks/framework-ids.json.`);
  return l;
}

/** The list an id of the signal map's `owasp`, `atlas` or `nist` arrays belongs to: OWASP LLM ids carry their edition ("LLM01:2025"). */
export function listForId(id: string): FrameworkList | null {
  const llm = /^LLM\d{2}:(\d{4})$/.exec(id);
  const key = llm ? `owasp-llm-${llm[1]}` : /^ASI\d{2}$/.test(id) ? "owasp-agentic-2026" : /^AML\./.test(id) ? "mitre-atlas-2026.11" : /^(?:GOVERN|MAP|MEASURE|MANAGE) /.test(id) ? "nist-ai-rmf-1.0" : null;
  return key ? (FRAMEWORK_IDS.frameworks.find((f) => f.key === key) ?? null) : null;
}

/** The id's entry in its list (with its title), or null when no list holds it. */
export function frameworkEntry(id: string): { list: FrameworkList; id: string; title?: string; kind?: string } | null {
  const list = listForId(id);
  const e = list?.ids.find((x) => x.id === id);
  return list && e ? { list, ...e } : null;
}
