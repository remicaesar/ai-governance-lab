/**
 * The benchmark's CI gate (docs/BENCHMARK.md, "CI gate"; research plan §7.4,
 * decision D1(a)). Pure: compares this run's results with the stored baseline,
 * label by label, and says whether the pull request may pass.
 *
 * Blocking (D1(a): any loss of must-find recall, any new must-not-find
 * violation):
 *   - a repo must-find the baseline found and this run misses;
 *   - a must-not-find violation the baseline did not have (by case, label and line);
 *   - a significance rule violation the baseline did not have (a must-not-fire
 *     rule that fired, or a not-rule that rated its change);
 *   - an expected PR change the baseline reported and this run does not;
 *   - a gold-high change the baseline rated high and this run does not (the
 *     recall of gold-high changes, the plan's headline significance metric);
 *   - a must-find the baseline found, or an expected change it reported, that
 *     is absent from this run (its label or whole case is gone), since a gold
 *     change never travels with a detector change (§7.5).
 *
 * Advisory (reported, never blocking): a must-find or expected change the
 * baseline does not know (a new gold label or case), a baseline case absent
 * from this run, a vanished label the baseline missed or did not report, any other move of a
 * significance level, a detector's precision falling by more than a point,
 * and new unlabelled findings. Precision and agreement are left advisory on
 * purpose: D1(a) blocks recall loss and trap violations only, and a gold
 * proposal still waiting for the owner's adjudication should not hard-block a
 * pull request on a judgement call.
 *
 * The baseline is tests/benchmarks/baseline.json. After the owner adjudicates
 * gold, or when a change is meant to move a label, re-baseline with
 * `npm run eval:detect -- --update-baseline` in the same pull request.
 */
import type { BenchmarkResults } from "./run";

export type GateResult = { pass: boolean; blocking: string[]; advisory: string[] };

/** A detector's precision may fall by this much (a fraction) before it is reported. */
export const PRECISION_DROP_REPORTED = 0.01;

type DetectorStats = Record<string, { precision: number | null }>;
const detectorStats = (r: BenchmarkResults): DetectorStats => ((r.summary?.all as { detection?: { byDetector?: DetectorStats } } | undefined)?.detection?.byDetector ?? {}) as DetectorStats;

export function gateResults(now: BenchmarkResults, base: BenchmarkResults): GateResult {
  const blocking: string[] = [];
  const advisory: string[] = [];

  const oldRepos = new Map(base.repos.map((r) => [r.id, r]));
  for (const r of now.repos) {
    const o = oldRepos.get(r.id);
    if (!o) {
      if (r.missed.length) advisory.push(`${r.id}: a case the baseline does not have misses ${r.missed.length} must-find(s): ${r.missed.join(", ")}`);
      continue;
    }
    // Found in the baseline: listed as found there, or (an older baseline with no found list) simply not listed as missed.
    const oldFound = o.found ? new Set(o.found) : null;
    const oldMissed = new Set(o.missed);
    for (const id of r.missed) {
      const wasFound = oldFound ? oldFound.has(id) : !oldMissed.has(id);
      if (wasFound) blocking.push(`must-find lost: ${r.id}/${id} was found in the baseline and is missed now`);
      else if (!oldMissed.has(id)) advisory.push(`must-find not in the baseline: ${r.id}/${id} is missed (a new gold label)`);
    }
    const key = (v: { labelId: string; line: number }) => `${v.labelId}@${v.line}`;
    const had = new Set(o.violations.map(key));
    for (const v of r.violations) if (!had.has(key(v))) blocking.push(`new must-not-find violation: ${r.id}/${v.labelId} (${v.file}:${v.line}, ${v.subject} from ${v.detectorId})`);
    const hadUnlabelled = new Set(o.unlabelled.map((u) => `${u.subject}|${u.file}|${u.line}`));
    for (const u of r.unlabelled) if (!hadUnlabelled.has(`${u.subject}|${u.file}|${u.line}`)) advisory.push(`new unlabelled finding: ${r.id} ${u.subject} at ${u.file}:${u.line} (${u.detectorId})`);
  }
  const nowRepos = new Map(now.repos.map((r) => [r.id, new Set([...(r.found ?? []), ...r.missed])]));
  for (const o of base.repos) {
    const labels = nowRepos.get(o.id);
    if (!labels) advisory.push(`${o.id}: a case in the baseline is absent from this run`);
    if (!o.found) {
      if (!labels && o.mustFind.found > 0) blocking.push(`must-find lost: ${o.id} had ${o.mustFind.found} must-find(s) found in the baseline and is absent now`);
      continue;
    }
    for (const id of o.found) if (!labels?.has(id)) blocking.push(`must-find lost: ${o.id}/${id} was found in the baseline and is absent now`);
    for (const id of o.missed) if (labels && !labels.has(id)) advisory.push(`must-find label gone: ${o.id}/${id} (missed in the baseline) is absent now`);
  }

  const oldPrs = new Map(base.prs.map((p) => [p.id, p]));
  for (const p of now.prs) {
    const o = oldPrs.get(p.id);
    if (!o) {
      advisory.push(`${p.id}: a PR case the baseline does not have`);
      continue;
    }
    const prev = new Map(o.expected.map((e) => [e.id, e]));
    for (const e of p.expected) {
      const was = prev.get(e.id);
      if (!was) {
        advisory.push(`expected change not in the baseline: ${p.id}/${e.id} rated ${e.scanner} (gold ${e.gold})`);
        continue;
      }
      if (was.scanner !== "none" && e.scanner === "none") blocking.push(`expected change lost: ${p.id}/${e.id} was reported in the baseline and is not reported now`);
      else if (e.gold === "high" && was.scanner === "high" && e.scanner !== "high") blocking.push(`gold-high change no longer high: ${p.id}/${e.id} is ${e.scanner} now (baseline high)`);
      else if (was.scanner !== e.scanner) advisory.push(`significance moved: ${p.id}/${e.id} ${was.scanner} → ${e.scanner} (gold ${e.gold})`);
    }
    const mnf = (v: { rule: string; subject: string; file: string; line: number }) => `${v.rule}|${v.subject}|${v.file}|${v.line}`;
    const hadMnf = new Set(o.mustNotFireViolations.map(mnf));
    for (const v of p.mustNotFireViolations) if (!hadMnf.has(mnf(v))) blocking.push(`new rule violation: ${p.id} must not fire ${v.rule}, which rated ${v.subject} at ${v.file}:${v.line}`);
    const nr = (v: { changeId: string; rule: string }) => `${v.changeId}|${v.rule}`;
    const hadNr = new Set(o.notRuleViolations.map(nr));
    for (const v of p.notRuleViolations) if (!hadNr.has(nr(v))) blocking.push(`new rule violation: ${p.id}/${v.changeId} was rated by ${v.rule}, which its gold excludes`);
  }
  const nowPrs = new Map(now.prs.map((p) => [p.id, new Set(p.expected.map((e) => e.id))]));
  for (const o of base.prs) {
    const ids = nowPrs.get(o.id);
    if (!ids) advisory.push(`${o.id}: a PR case in the baseline is absent from this run`);
    for (const e of o.expected) {
      if (ids?.has(e.id)) continue;
      if (e.scanner !== "none") blocking.push(`expected change lost: ${o.id}/${e.id} was reported in the baseline (${e.scanner}) and is absent now`);
      else if (ids) advisory.push(`expected change gone: ${o.id}/${e.id} (not reported in the baseline) is absent now`);
    }
  }

  const was = detectorStats(base);
  for (const [id, d] of Object.entries(detectorStats(now))) {
    const p0 = was[id]?.precision;
    if (d.precision !== null && p0 !== null && p0 !== undefined && p0 - d.precision > PRECISION_DROP_REPORTED) advisory.push(`precision of ${id} fell from ${(p0 * 100).toFixed(1)}% to ${(d.precision * 100).toFixed(1)}%`);
  }

  return { pass: blocking.length === 0, blocking, advisory };
}
