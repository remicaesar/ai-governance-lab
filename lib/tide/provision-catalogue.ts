/**
 * The AI Act provisions TIDE's model review may cite (TIDE 5, docs/TIDE.md):
 * exactly the provisions the lab records on its reference record of
 * Regulation (EU) 2024/1689 (data/seed/sources.json, `eu-ai-act-2024-1689`),
 * each with the status the lab's recorded checks support
 * (deriveProvisionBasis, as for an obligation's cited provision).
 *
 * The model chooses provisions only from this list (the output schema's enum)
 * and never sets a status: the status shown is always this catalogue's, so a
 * model review can neither cite a provision the lab does not record nor
 * upgrade one to verified. Pure data, no database import, so the checker
 * bundle and the server read the same list.
 */
import sourcesFile from "@/data/seed/sources.json";
import type { VerificationStatus } from "@/lib/models/taxonomy";
import { deriveProvisionBasis, parseProvisions, type ProvisionCheck } from "@/lib/sources/provisions";

export const CATALOGUE_SOURCE_ID = "eu-ai-act-2024-1689";
export const CATALOGUE_INSTRUMENT = "AI Act";

export type CatalogueProvision = { provision: string; status: VerificationStatus };

type SeedEntry = string | { provision: string; status?: string };
type SeedRecord = { id: string; title: string; verificationStatus: string; provisions?: string[]; verifiedProvisions?: SeedEntry[] };

function build(): CatalogueProvision[] {
  const rec = (sourcesFile as { sources: SeedRecord[] }).sources.find((x) => x.id === CATALOGUE_SOURCE_ID);
  if (!rec) throw new Error(`The reference record ${CATALOGUE_SOURCE_ID} is missing from data/seed/sources.json.`);
  // A seed string is a VERIFIED check; an object carries its own status (lib/validation/sources.ts).
  const checks: ProvisionCheck[] = [];
  for (const e of rec.verifiedProvisions ?? []) {
    const entry = typeof e === "string" ? { provision: e, status: "VERIFIED" } : { provision: e.provision, status: e.status ?? "VERIFIED" };
    for (const ref of parseProvisions(entry.provision).refs) checks.push({ provision: ref, status: entry.status });
  }
  const refs = new Map<string, string>();
  for (const text of [...(rec.provisions ?? []), ...checks.map((c) => c.provision)]) for (const ref of parseProvisions(text).refs) if (!refs.has(ref.toLowerCase())) refs.set(ref.toLowerCase(), ref);
  return [...refs.values()]
    .map((provision) => ({ provision, status: deriveProvisionBasis(rec, checks, provision).status }))
    .sort((a, b) => a.provision.localeCompare(b.provision, "en", { numeric: true }));
}

/** Every provision the model review may cite, in reading order, with the lab's status for it. */
export const PROVISION_CATALOGUE: readonly CatalogueProvision[] = build();

const byRef = new Map(PROVISION_CATALOGUE.map((p) => [p.provision, p]));

/** The lab's status for a catalogue provision; null when the lab does not record it. */
export function catalogueStatus(provision: string): VerificationStatus | null {
  return byRef.get(provision)?.status ?? null;
}
