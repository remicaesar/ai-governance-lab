/**
 * Read-only figures for the dashboard. Every number is computed from the
 * existing services (compliance, deadlines, source checks, discovery): this
 * module adds no rule of its own beyond grouping and counting, and it writes
 * nothing.
 */
import type { DB } from "@/lib/db/open";
import {
  IMPLEMENTATION_STATUSES,
  countGaps,
  listControls,
  listObligations,
  listOrganizationControls,
  listOrganizationObligations,
  listOrganizations,
  listSystems,
  systemGapView,
  type LinkedControl,
  type ObligationRow,
} from "@/lib/services/compliance";
import { deadlineView } from "@/lib/services/deadlines";
import { freshnessIndex, needsAttention, type SourceFreshness } from "@/lib/services/source-checks";
import { ADAPTER_INFO, lastDiscoveryRun, listCandidates } from "@/lib/services/monitoring";
import { listSources } from "@/lib/services/library";
import { KEY_DATES, type KeyDate } from "@/lib/content/frameworks";
import type { WarningKind } from "@/lib/sources/freshness";

// ---------------------------------------------------------------- compliance

export const CONTROL_STATUSES = ["design", "implemented", "tested", "ineffective"] as const;
export type ControlStatus = (typeof CONTROL_STATUSES)[number];
export type ImplementationStatus = (typeof IMPLEMENTATION_STATUSES)[number];

/** Obligations whose deadline counts as met for the "passed" figure. */
const SETTLED: ReadonlySet<string> = new Set(["implemented", "not_applicable"]);

export type SystemGaps = { id: number; name: string; organizationId: number; high: number; medium: number; low: number; hygiene: number };

export type ComplianceOverview = {
  organizations: number;
  systems: number;
  obligations: { total: number; byStatus: Record<ImplementationStatus, number> };
  controls: { total: number; byStatus: Record<ControlStatus, number> };
  /** Substantive findings of each system's gap analysis (an organisation-level obligation counts in every system it applies to). */
  gaps: { high: number; medium: number; low: number; hygiene: number; bySystem: SystemGaps[] };
  /** Obligation deadlines (the key date's date when tied), one entry per obligation with a date. */
  deadlines: { date: string; status: string; keyDateKey: string | null }[];
};

/** Every live obligation and control in a workspace: each organisation's own, then each system's. */
export function workspaceRecords(db: DB): { obligations: ObligationRow[]; controls: LinkedControl[] } {
  const orgs = listOrganizations(db);
  const systems = listSystems(db);
  const obligations = [...orgs.flatMap((o) => listOrganizationObligations(db, o.id)), ...systems.flatMap((sys) => listObligations(db, sys.id))];
  const controls = [...orgs.flatMap((o) => listOrganizationControls(db, o.id)), ...systems.flatMap((sys) => listControls(db, sys.id))];
  return { obligations, controls };
}

export function complianceOverview(db: DB): ComplianceOverview {
  const orgs = listOrganizations(db);
  const systems = listSystems(db);
  const { obligations, controls } = workspaceRecords(db);
  const byStatus = Object.fromEntries(IMPLEMENTATION_STATUSES.map((st) => [st, 0])) as Record<ImplementationStatus, number>;
  for (const o of obligations) if (o.implementationStatus in byStatus) byStatus[o.implementationStatus as ImplementationStatus]++;
  const ctl = Object.fromEntries(CONTROL_STATUSES.map((st) => [st, 0])) as Record<ControlStatus, number>;
  for (const c of controls) if (c.status in ctl) ctl[c.status as ControlStatus]++;
  const bySystem: SystemGaps[] = systems.map((sys) => {
    const g = systemGapView(db, sys.id).gaps;
    return {
      id: sys.id,
      name: sys.name,
      organizationId: sys.organizationId,
      high: countGaps(g, "substantive", "high"),
      medium: countGaps(g, "substantive", "medium"),
      low: countGaps(g, "substantive", "low"),
      hygiene: countGaps(g, "record_hygiene"),
    };
  });
  const sum = (k: "high" | "medium" | "low" | "hygiene") => bySystem.reduce((n, x) => n + x[k], 0);
  const deadlines = obligations.flatMap((o) => {
    const v = deadlineView(o);
    return v.date ? [{ date: v.date, status: o.implementationStatus, keyDateKey: v.keyDate?.key ?? null }] : [];
  });
  return {
    organizations: orgs.length,
    systems: systems.length,
    obligations: { total: obligations.length, byStatus },
    controls: { total: controls.length, byStatus: ctl },
    gaps: { high: sum("high"), medium: sum("medium"), low: sum("low"), hygiene: sum("hygiene"), bySystem },
    deadlines,
  };
}

/** Deadlines before `day` on obligations that are neither implemented nor not applicable. */
export function passedDeadlines(deadlines: ComplianceOverview["deadlines"], day: string) {
  return deadlines.filter((d) => d.date < day && !SETTLED.has(d.status));
}

// ---------------------------------------------------------------- key dates

/** A short name for an instrument: "AI Act", "GDPR", or the name in a Regulation's or Directive's last parentheses. */
export function instrumentName(instrument: string): string {
  if (/^(Regulation|Directive) \(/.test(instrument)) {
    const groups = [...instrument.matchAll(/\(([^()]+)\)/g)].map((m) => m[1]);
    const named = groups.reverse().find((g) => !/^(EU|EC)\b/.test(g) && !/\d{4}\/\d+/.test(g));
    if (named) return named;
  }
  const cut = instrument.indexOf(" (");
  return cut > 0 ? instrument.slice(0, cut) : instrument;
}

export type KeyDateRow = KeyDate & { instrumentName: string; daysFromToday: number; obligations: number; open: number };

/** The key dates, oldest first, each with the obligations whose deadline falls on it (tied or entered on that date). */
export function keyDateRows(deadlines: ComplianceOverview["deadlines"], day: string, dates: readonly KeyDate[] = KEY_DATES): KeyDateRow[] {
  const t0 = Date.parse(day);
  const sorted = [...dates].sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
  // A deadline entered by hand belongs to the first key date on its date, so it is counted once.
  const keyOf = (x: ComplianceOverview["deadlines"][number]) => x.keyDateKey ?? sorted.find((d) => d.date === x.date)?.key ?? null;
  return sorted.map((d) => {
    const on = deadlines.filter((x) => keyOf(x) === d.key);
    return {
      ...d,
      instrumentName: instrumentName(d.instrument),
      daysFromToday: Math.round((Date.parse(d.date) - t0) / 86_400_000),
      obligations: on.length,
      open: on.filter((x) => !SETTLED.has(x.status)).length,
    };
  });
}

// ---------------------------------------------------------------- source freshness

/**
 * Each library record counted once, under its most urgent state. The first
 * four are the records that need attention (needsAttention): any warning or an
 * open review item.
 */
export const FRESHNESS_STATES = ["failing", "changed", "overdue", "other", "verified", "unverified"] as const;
export type FreshnessState = (typeof FRESHNESS_STATES)[number];
export const FRESHNESS_STATE_LABELS: Record<FreshnessState, string> = {
  failing: "Check failing",
  changed: "Changed or superseded",
  overdue: "Check or review due",
  other: "Other warning or review",
  verified: "Verified, no warning",
  unverified: "Unverified, no warning",
};

const STATE_OF: Record<WarningKind, FreshnessState> = {
  check_failing: "failing",
  changed_since_verified: "changed",
  newer_version_available: "changed",
  requires_update: "changed",
  review_overdue: "overdue",
  check_overdue: "overdue",
  manual_check_due: "overdue",
  never_verified: "other",
};

export function freshnessState(f: SourceFreshness, verificationStatus: string): FreshnessState {
  const states = new Set(f.warnings.map((w) => STATE_OF[w.kind]));
  for (const st of ["failing", "changed", "overdue"] as const) if (states.has(st)) return st;
  if (needsAttention(f)) return "other";
  return verificationStatus === "VERIFIED" ? "verified" : "unverified";
}

export type AttentionRow = { id: string; title: string; jurisdiction: string; state: FreshnessState; firstWarning: WarningKind | null; warnings: number; openItems: number };

export type FreshnessOverview = {
  total: number;
  attention: number;
  byState: Record<FreshnessState, number>;
  /** Records needing attention, most urgent state first, then by title. */
  attentionRows: AttentionRow[];
  /** Records carrying each warning (a record may carry several). */
  warningCounts: Partial<Record<WarningKind, number>>;
  lastCheck: string | null;
};

export function freshnessOverview(db: DB, day?: string): FreshnessOverview {
  const fresh = freshnessIndex(db, day);
  const sources = listSources(db);
  const byState = Object.fromEntries(FRESHNESS_STATES.map((st) => [st, 0])) as Record<FreshnessState, number>;
  const warningCounts: Partial<Record<WarningKind, number>> = {};
  const rows: AttentionRow[] = [];
  let lastCheck: string | null = null;
  for (const src of sources) {
    const f = fresh.get(src.id);
    if (!f) continue;
    const st = freshnessState(f, src.verificationStatus);
    byState[st]++;
    for (const w of f.warnings) warningCounts[w.kind] = (warningCounts[w.kind] ?? 0) + 1;
    const at = f.lastChecked?.checkedAt ?? null;
    if (at && (!lastCheck || at > lastCheck)) lastCheck = at;
    if (needsAttention(f))
      rows.push({ id: src.id, title: src.title, jurisdiction: src.jurisdiction, state: st, firstWarning: f.warnings[0]?.kind ?? null, warnings: f.warnings.length, openItems: f.openItems });
  }
  const rank = (s: FreshnessState) => FRESHNESS_STATES.indexOf(s);
  rows.sort((a, b) => rank(a.state) - rank(b.state) || a.title.localeCompare(b.title));
  return { total: sources.length, attention: rows.length, byState, attentionRows: rows, warningCounts, lastCheck };
}

// ---------------------------------------------------------------- discovery

export type DiscoveryOverview = {
  open: { id: number; title: string; jurisdiction: string; kind: string; eventDate: string; eventType: string }[];
  openByJurisdiction: { jurisdiction: string; n: number }[];
  accepted: number;
  dismissed: number;
  adapters: { id: string; label: string; jurisdiction: string; lastRun: string | null }[];
};

export function discoveryOverview(db: DB): DiscoveryOverview {
  const all = listCandidates(db);
  const open = all.filter((c) => c.status === "open");
  const byJ = new Map<string, number>();
  for (const c of open) byJ.set(c.jurisdiction, (byJ.get(c.jurisdiction) ?? 0) + 1);
  return {
    open: open.map((c) => ({ id: c.id, title: c.title, jurisdiction: c.jurisdiction, kind: c.kind, eventDate: c.eventDate, eventType: c.eventType })),
    openByJurisdiction: [...byJ].map(([jurisdiction, n]) => ({ jurisdiction, n })).sort((a, b) => b.n - a.n || a.jurisdiction.localeCompare(b.jurisdiction)),
    accepted: all.filter((c) => c.status === "accepted").length,
    dismissed: all.filter((c) => c.status === "dismissed").length,
    adapters: ADAPTER_INFO.map((a) => ({ id: a.id, label: a.label, jurisdiction: a.jurisdiction, lastRun: lastDiscoveryRun(db, a.id) })),
  };
}

// ---------------------------------------------------------------- library coverage

export type CoverageRow = { jurisdiction: string; VERIFIED: number; UNVERIFIED: number; REQUIRES_UPDATE: number; total: number };

/** Library records per jurisdiction, split by verification status; largest jurisdiction first. */
export function libraryCoverage(db: DB): CoverageRow[] {
  const rows = new Map<string, CoverageRow>();
  for (const src of listSources(db)) {
    const r = rows.get(src.jurisdiction) ?? { jurisdiction: src.jurisdiction, VERIFIED: 0, UNVERIFIED: 0, REQUIRES_UPDATE: 0, total: 0 };
    if (src.verificationStatus === "VERIFIED" || src.verificationStatus === "UNVERIFIED" || src.verificationStatus === "REQUIRES_UPDATE") r[src.verificationStatus]++;
    r.total++;
    rows.set(src.jurisdiction, r);
  }
  return [...rows.values()].sort((a, b) => b.total - a.total || a.jurisdiction.localeCompare(b.jurisdiction));
}
