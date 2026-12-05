/**
 * A personal-data flow's hop path as structured data (M11d), stored with its
 * `personal-data-to-provider:` finding (lib/repo-scan/callgraph/dataflow.ts)
 * beside the display evidence. The evidence is for people and may elide
 * middle hops to stay within 200 characters; this keeps every hop, so the
 * diff (lib/repo-scan/diff.ts) reads the files a flow passes through from it
 * and never parses the evidence text. A module of its own, with no parser,
 * so the diff, the scan types and the database schema can import it.
 *
 * A hop's label is code text (a field read, a called name), redacted like a
 * snippet; files are root-relative paths, as a finding's own path.
 */
import { z } from "zod";
import { snippet } from "../redact";

/** At most this many hops (the analysis keeps paths of at most 16 hops plus the provider call), and characters per label. */
export const MAX_FLOW_PATH_HOPS = 17;
export const MAX_HOP_LABEL = 120;

export const flowHopSchema = z.object({ file: z.string().min(1).max(1000), line: z.number().int().positive(), label: z.string().max(MAX_HOP_LABEL) });
export const flowPathSchema = z.object({
  hops: z.array(flowHopSchema).min(1).max(MAX_FLOW_PATH_HOPS),
  /** Whether the display evidence elided middle hops (`…`); the hops here are always all of them. */
  elided: z.boolean(),
});
export type FlowHop = z.infer<typeof flowHopSchema>;
export type FlowPath = z.infer<typeof flowPathSchema>;

/** A hop label as stored: redacted, control characters removed, cut to MAX_HOP_LABEL characters. */
export function hopLabel(text: string): string {
  const s = snippet(text);
  return s.length > MAX_HOP_LABEL ? `${s.slice(0, MAX_HOP_LABEL - 1)}…` : s;
}
