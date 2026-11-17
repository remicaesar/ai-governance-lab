/**
 * Freshness warnings, derived on read from a record, its provision checks and
 * its source checks. Pure: the caller loads the rows. Nothing here changes a
 * status; a warning is a prompt for a person (or an agent acting as Research
 * Source Verifier) to look.
 *
 * Baselines. "Changed since verified" compares the newest successful check
 * with the text as it stood when the record or provision was verified. The
 * app cannot know that text for a verification made before any check, so the
 * baseline is the first successful check made after the verification was
 * recorded (its timestamp; the verification date only for seed and migrated
 * records, which carry no time of their own), taken separately for each
 * endpoint and recipe and compared with that endpoint's newest reading: two
 * endpoints serve different markup, so their hashes are never compared, and a
 * change seen on one endpoint stays flagged whichever endpoint answers next.
 * Recording a new verification moves the baseline forward.
 */
import { addDays, cadenceDays, effectiveRecipe, type EffectiveRecipe } from "./recipes";

export const SUCCESS_OUTCOMES = ["ok", "unchanged", "changed"] as const;
export const CHECK_OUTCOMES = ["ok", "unchanged", "changed", "blocked", "failed"] as const;
export type CheckOutcome = (typeof CHECK_OUTCOMES)[number];
export const CHECK_OUTCOME_LABELS: Record<CheckOutcome, string> = {
  ok: "OK (first reading)",
  unchanged: "Unchanged",
  changed: "Changed",
  blocked: "Blocked",
  failed: "Failed",
};

export type WarningKind =
  | "requires_update"
  | "never_verified"
  | "review_overdue"
  | "changed_since_verified"
  | "check_failing"
  | "check_overdue"
  | "manual_check_due"
  | "newer_version_available";

export const WARNING_LABELS: Record<WarningKind, string> = {
  requires_update: "Requires update",
  never_verified: "No verification date",
  review_overdue: "Re-verification overdue",
  changed_since_verified: "Changed since verified",
  check_failing: "Check failing",
  check_overdue: "Check overdue",
  manual_check_due: "Manual check due",
  newer_version_available: "Newer version available",
};

export type Warning = { kind: WarningKind; message: string };

export type CheckLike = {
  id: number;
  checkedAt: string;
  outcome: string;
  recipe: string;
  endpoint: string;
  documentHash: string | null;
  provisionHashes: Record<string, string | null>;
  origin: string;
};

export type ProvisionLike = { provision: string; status: string; verifiedDate: string | null };

export type VerificationLike = { id: number; scope: string; method: string; provisions: string[]; verifiedDate: string | null; createdAt: string };

export type SourceLike = {
  sourceType: string;
  url: string | null;
  verificationStatus: string;
  lastVerifiedDate: string | null;
  reviewIntervalMonths: number;
  fetchRecipe: string | null;
  fetchTarget: string | null;
  licenceClass: string | null;
  fetchRecipeOrigin: string;
};

export type Freshness = {
  recipe: EffectiveRecipe;
  cadenceDays: number;
  /** Newest check of any outcome. */
  lastChecked: CheckLike | null;
  lastSuccessful: CheckLike | null;
  /** Date the next check is due (today or earlier when overdue). */
  nextDue: string;
  /** The document hash differs from its baseline. */
  documentChanged: boolean;
  /** Verified provisions whose excerpt hash differs from their baseline (or could no longer be located). */
  changedProvisions: string[];
  warnings: Warning[];
};

const isSuccess = (c: CheckLike) => (SUCCESS_OUTCOMES as readonly string[]).includes(c.outcome) && c.documentHash !== null;
const dateOf = (iso: string) => iso.slice(0, 10);

function addMonths(isoDate: string, months: number): string {
  const d = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

/** Ascending by time, then id. */
export function sortChecks<T extends CheckLike>(checks: T[]): T[] {
  return [...checks].sort((a, b) => (a.checkedAt === b.checkedAt ? a.id - b.id : a.checkedAt < b.checkedAt ? -1 : 1));
}

/** When a verification was recorded: its timestamp, or only its date for seed and migrated records. */
type Since = { at: string } | { date: string };

const TIMELESS_METHODS = new Set(["build-session", "migrated"]);

function sinceOf(v: VerificationLike | undefined, date: string | null): Since {
  return v && !TIMELESS_METHODS.has(v.method) ? { at: v.createdAt } : { date: date ?? "" };
}

const checkedSince = (c: CheckLike, since: Since) => ("at" in since ? c.checkedAt > since.at : dateOf(c.checkedAt) >= since.date);

/**
 * True when, on any one endpoint and recipe, the newest successful reading
 * differs from the first one after `since` that has a value. Readings from
 * two endpoints are never compared with each other, and a later reading from
 * one endpoint never hides a change seen on another. `read` returns undefined
 * when a reading did not look for the value, null when it could not locate it.
 */
function changedOnAnyEndpoint(ascendingSuccesses: CheckLike[], since: Since, read: (c: CheckLike) => string | null | undefined): boolean {
  const groups = new Map<string, CheckLike[]>();
  for (const c of ascendingSuccesses) {
    if (!checkedSince(c, since)) continue;
    const k = `${c.recipe}\n${c.endpoint}`;
    groups.set(k, [...(groups.get(k) ?? []), c]);
  }
  for (const group of groups.values()) {
    const base = group.find((c) => typeof read(c) === "string");
    const newest = group.at(-1)!;
    const now = read(newest);
    if (base && newest !== base && now !== undefined && now !== read(base)) return true;
  }
  return false;
}

const newestFirst = (vs: VerificationLike[]) => [...vs].sort((a, b) => (a.createdAt === b.createdAt ? b.id - a.id : a.createdAt < b.createdAt ? 1 : -1));

/** The newest successful reading among `ascending` from this endpoint and recipe: the one a new reading from there is compared with. */
export function previousReading<T extends CheckLike>(ascending: T[], endpoint: string, recipe: string): T | null {
  return [...ascending].reverse().find((c) => isSuccess(c) && c.endpoint === endpoint && c.recipe === recipe) ?? null;
}

/** Warnings from recorded verification metadata alone (the pre-refresh warnings). */
export function verificationWarnings(row: Pick<SourceLike, "verificationStatus" | "lastVerifiedDate" | "reviewIntervalMonths">, today: string): Warning[] {
  const out: Warning[] = [];
  if (row.verificationStatus === "REQUIRES_UPDATE") out.push({ kind: "requires_update", message: "Marked as requiring update: evidence indicates it may be superseded or outdated." });
  if (!row.lastVerifiedDate) {
    if (row.verificationStatus !== "UNVERIFIED") out.push({ kind: "never_verified", message: "No verification date recorded." });
  } else {
    const due = addMonths(row.lastVerifiedDate, row.reviewIntervalMonths);
    if (due <= today) out.push({ kind: "review_overdue", message: `Re-verification was due on ${due} (interval ${row.reviewIntervalMonths} months from ${row.lastVerifiedDate}).` });
  }
  return out;
}

export function freshness(row: SourceLike, provisions: ProvisionLike[], checks: CheckLike[], today: string, verifications: VerificationLike[] = []): Freshness {
  const recipe = effectiveRecipe(row);
  const days = cadenceDays(row.sourceType, recipe.recipe);
  const asc = sortChecks(checks);
  const lastChecked = asc.at(-1) ?? null;
  const successes = asc.filter(isSuccess);
  const lastSuccessful = successes.at(-1) ?? null;
  const nextDue = lastChecked ? addDays(lastChecked.checkedAt, days) : today;
  const warnings = verificationWarnings(row, today);

  // Changed since verified: per endpoint and recipe, the first reading after the verification against that endpoint's newest reading.
  let documentChanged = false;
  const changedProvisions: string[] = [];
  const history = newestFirst(verifications);
  if (row.verificationStatus !== "UNVERIFIED" && row.lastVerifiedDate) {
    documentChanged = changedOnAnyEndpoint(successes, sinceOf(history.find((v) => v.scope === "source"), row.lastVerifiedDate), (c) => c.documentHash);
  }
  for (const p of provisions) {
    if (p.status !== "VERIFIED") continue;
    const key = p.provision.toLowerCase();
    const since = sinceOf(history.find((v) => v.provisions.some((q) => q.toLowerCase() === key)), p.verifiedDate);
    if (changedOnAnyEndpoint(successes, since, (c) => (p.provision in c.provisionHashes ? c.provisionHashes[p.provision] : undefined))) changedProvisions.push(p.provision);
  }
  if (documentChanged || changedProvisions.length) {
    const what = changedProvisions.length ? `provision${changedProvisions.length === 1 ? "" : "s"} ${changedProvisions.join(", ")}` : "the document";
    warnings.push({ kind: "changed_since_verified", message: `The source refresh found that ${what} changed since the last verification (newest check ${dateOf(lastSuccessful!.checkedAt)}). Re-check the text and record a verification.` });
  }

  const lastTwo = asc.slice(-2);
  if (lastTwo.length === 2 && lastTwo.every((c) => c.outcome === "blocked" || c.outcome === "failed")) {
    warnings.push({ kind: "check_failing", message: `The last two checks were ${lastTwo.map((c) => c.outcome).join(" and ")} (newest ${dateOf(lastTwo[1].checkedAt)}). Check it by hand or fix its fetch recipe.` });
  }
  if (recipe.recipe === "manual") {
    if (!lastChecked) warnings.push({ kind: "manual_check_due", message: "A manual source that has never been checked: open it, look for changes and record a manual check." });
    else if (nextDue <= today) warnings.push({ kind: "manual_check_due", message: `A manual check was due on ${nextDue} (every ${days} days; last on ${dateOf(lastChecked.checkedAt)}).` });
  } else if (!lastChecked) {
    warnings.push({ kind: "check_overdue", message: "Never checked by the source refresh (npm run sources:refresh)." });
  } else if (nextDue <= today) {
    warnings.push({ kind: "check_overdue", message: `A check was due on ${nextDue} (every ${days} days; last on ${dateOf(lastChecked.checkedAt)}).` });
  }
  return { recipe, cadenceDays: days, lastChecked, lastSuccessful, nextDue, documentChanged, changedProvisions, warnings };
}
