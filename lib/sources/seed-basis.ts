/**
 * The status the reference data (data/seed/sources.json) supports for a
 * provision of one of its records: the same rule as an obligation's cited
 * provision (deriveProvisionBasis), applied to the record's seed provision
 * checks. Pure data, no database import, so the TIDE checker bundle and the
 * corpus read it without a study database; the app reads the study database
 * instead (lib/services/provisions.ts, lib/services/corpus.ts).
 */
import sourcesFile from "@/data/seed/sources.json";
import { deriveProvisionBasis, parseProvisions, type ProvisionBasis, type ProvisionCheck } from "./provisions";

type SeedEntry = string | { provision: string; status?: string; deleted?: boolean };
export type SeedBasisRecord = { id: string; title: string; verificationStatus: string; provisions?: string[]; verifiedProvisions?: SeedEntry[] };

export function seedRecord(sourceId: string): SeedBasisRecord {
  const rec = (sourcesFile as { sources: SeedBasisRecord[] }).sources.find((x) => x.id === sourceId);
  if (!rec) throw new Error(`The reference record ${sourceId} is missing from data/seed/sources.json.`);
  return rec;
}

/** The record's provision checks, one per canonical reference; a seed string is a VERIFIED check, an object carries its own status (lib/validation/sources.ts). */
export function seedChecks(rec: SeedBasisRecord): ProvisionCheck[] {
  const checks: ProvisionCheck[] = [];
  for (const e of rec.verifiedProvisions ?? []) {
    const entry = typeof e === "string" ? { provision: e, status: "VERIFIED" } : { provision: e.provision, status: e.status ?? "VERIFIED" };
    for (const ref of parseProvisions(entry.provision).refs) checks.push({ provision: ref, status: entry.status });
  }
  return checks;
}

/** Lower-cased canonical references of the record's checks marked deleted (provisions an amending act deleted). */
export function seedDeletedProvisions(rec: SeedBasisRecord): Set<string> {
  const out = new Set<string>();
  for (const e of rec.verifiedProvisions ?? []) if (typeof e !== "string" && e.deleted) for (const ref of parseProvisions(e.provision).refs) out.add(ref.toLowerCase());
  return out;
}

/** A provision's basis on a seed record. */
export function seedProvisionBasis(rec: SeedBasisRecord, provision: string, checks: ProvisionCheck[] = seedChecks(rec)): ProvisionBasis {
  return deriveProvisionBasis(rec, checks, provision);
}
