/**
 * The source refresh (`npm run sources:refresh`): fetches each library
 * record by its recipe, normalises and hashes the text and each verified
 * provision's excerpt, compares them with the previous reading from the same
 * endpoint and recipe, and records the result:
 *
 * - one append-only `source_checks` row per record checked;
 * - a review item for changed content or a changed provision, and for a
 *   failing check (one open item per record at a time);
 * - for open-licence records, the normalised text, excerpts and a unified
 *   diff in the local cache (outside the repository);
 * - the baseline excerpt hash of a verified provision that has none yet.
 *
 * It never changes a verification status, note, verifier or date, and it
 * never touches the `sources` table. Statuses change only through a recorded
 * verification. CLI only: the Next.js server never imports this module.
 */
import fs from "node:fs";
import path from "node:path";
import { and, eq, isNull } from "drizzle-orm";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { listProvisionChecks } from "@/lib/services/provisions";
import { createReviewItem, hasOpenItem, insertCheck, listChecks, sourceCacheDir, type CheckRow } from "@/lib/services/source-checks";
import { lineDiff } from "./diff";
import { extractProvision } from "./excerpt";
import { runRecipe } from "./fetchers";
import type { Http } from "./fetchers/http";
import { sortChecks, SUCCESS_OUTCOMES, type CheckOutcome } from "./freshness";
import { sha256 } from "./normalise";
import { addDays, cadenceDays, effectiveRecipe, type EffectiveRecipe } from "./recipes";

export type RefreshOptions = {
  http: Http;
  /** Restrict to these record ids. */
  ids?: string[];
  /** Restrict to ids containing this text (the old sources:check filter). */
  match?: string;
  /** Only records whose check is due (never checked, or past their cadence). */
  dueOnly?: boolean;
  /** Fetch and classify only: no checks, review items, cache or report are written. */
  reachabilityOnly?: boolean;
  /** Where open-licence text, excerpts and diffs are cached; null disables the cache. */
  cacheDir: string | null;
  now?: () => Date;
  log?: (line: string) => void;
};

export type RefreshResult = {
  sourceId: string;
  title: string;
  recipe: EffectiveRecipe["recipe"];
  licence: EffectiveRecipe["licence"];
  endpoint: string;
  httpStatus: number | null;
  bytes: number | null;
  outcome: CheckOutcome;
  documentHash: string | null;
  /** Verified provisions: located (hash) or not (null). */
  provisionHashes: Record<string, string | null>;
  changedProvisions: string[];
  diffSummary: string;
  detail: string;
  checkId: number | null;
  reviewItemId: number | null;
};

export type ManualEntry = { sourceId: string; title: string; lastChecked: string | null; due: string };

export type RefreshRun = {
  runId: string;
  startedAt: string;
  finishedAt: string;
  options: { ids: string[] | null; match: string | null; dueOnly: boolean; reachabilityOnly: boolean };
  results: RefreshResult[];
  /** Records with a manual recipe: never fetched; listed with their reminder date. */
  manual: ManualEntry[];
  /** Records skipped because they were not due (with --due-only). */
  notDue: string[];
};

const isSuccessOutcome = (o: string) => (SUCCESS_OUTCOMES as readonly string[]).includes(o);

function writeFileSafe(file: string, content: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, "utf8");
}

function readFileOrNull(file: string): string | null {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return null;
  }
}

export async function refreshSources(db: DB, opts: RefreshOptions): Promise<RefreshRun> {
  const now = opts.now ?? (() => new Date());
  const startedAt = now().toISOString();
  const runId = startedAt;
  const today = startedAt.slice(0, 10);
  const log = opts.log ?? (() => {});
  const wanted = opts.ids?.length ? new Set(opts.ids) : null;
  const rows = db
    .select()
    .from(s.sources)
    .orderBy(s.sources.id)
    .all()
    .filter((r) => (!wanted || wanted.has(r.id)) && (!opts.match || r.id.includes(opts.match)));
  if (wanted) {
    const missing = [...wanted].filter((id) => !rows.some((r) => r.id === id));
    if (missing.length) throw new Error(`Unknown source id(s): ${missing.join(", ")}`);
  }

  const run: RefreshRun = {
    runId,
    startedAt,
    finishedAt: startedAt,
    options: { ids: opts.ids?.length ? opts.ids : null, match: opts.match || null, dueOnly: Boolean(opts.dueOnly), reachabilityOnly: Boolean(opts.reachabilityOnly) },
    results: [],
    manual: [],
    notDue: [],
  };

  for (const row of rows) {
    const recipe = effectiveRecipe(row);
    const history = sortChecks(listChecks(db, row.id));
    const last = history.at(-1) ?? null;
    const due = last ? addDays(last.checkedAt, cadenceDays(row.sourceType, recipe.recipe)) : today;
    if (recipe.recipe === "manual") {
      run.manual.push({ sourceId: row.id, title: row.title, lastChecked: last?.checkedAt ?? null, due });
      continue;
    }
    if (opts.dueOnly && due > today) {
      run.notDue.push(row.id);
      continue;
    }
    log(`… ${row.id} (${recipe.recipe})`);
    const fetched = await runRecipe(recipe, opts.http);
    const checkedAt = now().toISOString();
    const base = { sourceId: row.id, title: row.title, recipe: recipe.recipe, licence: recipe.licence, endpoint: fetched.endpoint, httpStatus: fetched.status, bytes: fetched.bytes };

    if (opts.reachabilityOnly) {
      run.results.push({
        ...base,
        outcome: fetched.problem ? fetched.problem.kind : "ok",
        documentHash: fetched.text ? sha256(fetched.text) : null,
        provisionHashes: {},
        changedProvisions: [],
        diffSummary: "",
        detail: [fetched.problem?.reason, ...fetched.notes].filter(Boolean).join("; "),
        checkId: null,
        reviewItemId: null,
      });
      continue;
    }

    const text = fetched.text;
    const documentHash = text ? sha256(text) : null;
    const verified = listProvisionChecks(db, row.id).filter((p) => p.status === "VERIFIED");
    const provisionHashes: Record<string, string | null> = {};
    const excerpts: Record<string, string> = {};
    const notes = [...fetched.notes];
    if (text) {
      const inexact: string[] = [];
      for (const p of verified) {
        const ex = extractProvision(text, p.provision);
        provisionHashes[p.provision] = ex ? sha256(ex.text) : null;
        if (ex) excerpts[p.provision] = ex.text;
        if (ex && !ex.exact) inexact.push(`${p.provision} → ${ex.located}`);
      }
      const notFound = Object.entries(provisionHashes).filter(([, h]) => h === null).map(([k]) => k);
      if (notFound.length) notes.push(`not located in the text: ${notFound.join(", ")}`);
      if (inexact.length) notes.push(`located at a wider level: ${inexact.join("; ")}`);
    }

    const readings = [...history].reverse().filter((c) => isSuccessOutcome(c.outcome) && c.documentHash);
    const previous = readings.find((c) => c.endpoint === fetched.endpoint && c.recipe === recipe.recipe) ?? null;
    if (!fetched.problem && !previous && readings.length) notes.push(`first reading from ${fetched.endpoint} (${recipe.recipe}); earlier readings came from ${readings[0].endpoint} (${readings[0].recipe}) and are not compared`);
    const outcome: CheckOutcome = fetched.problem ? fetched.problem.kind : !previous ? "ok" : previous.documentHash === documentHash ? "unchanged" : "changed";
    const changedProvisions =
      outcome === "changed" && previous ? Object.keys(provisionHashes).filter((p) => p in previous.provisionHashes && previous.provisionHashes[p] !== provisionHashes[p]) : [];

    // Text cache and diff, only where the licence allows keeping the text.
    const dir = opts.cacheDir && recipe.licence === "open" ? sourceCacheDir(opts.cacheDir, row.id) : null;
    let diffText: string | null = null;
    let diffSummary = "";
    if (outcome === "changed") {
      const prevText = dir && previous ? readFileOrNull(path.join(dir, "text", `${previous.documentHash}.txt`)) : null;
      if (dir && prevText !== null && text) {
        const d = lineDiff(prevText, text);
        diffSummary = d.summary;
        diffText = d.unified || null;
      } else {
        diffSummary = recipe.licence === "open" ? "document hash changed (no cached copy of the previous text to diff against)" : "document hash changed (text not stored: metadata-only licence)";
      }
      if (changedProvisions.length) diffSummary += `; provisions changed: ${changedProvisions.join(", ")}`;
    }
    if (dir && text) {
      writeFileSafe(path.join(dir, "text", `${documentHash}.txt`), text);
      for (const [p, ex] of Object.entries(excerpts)) writeFileSafe(path.join(dir, "excerpts", `${provisionHashes[p]}.txt`), `${p}\n\n${ex}`);
    }

    let check: CheckRow | null = null;
    let reviewItemId: number | null = null;
    const detail = [fetched.problem?.reason, ...notes].filter(Boolean).join("; ");
    db.transaction((tx) => {
      const t = tx as unknown as DB;
      check = insertCheck(t, { sourceId: row.id, runId, checkedAt, origin: "refresh", recipe: recipe.recipe, endpoint: fetched.endpoint, httpStatus: fetched.status, outcome, documentHash, provisionHashes, diffSummary, detail, bytes: fetched.bytes });
      if (outcome === "changed") {
        const kind = changedProvisions.length ? "provision_changed" : "content_changed";
        const summary = changedProvisions.length ? `Provision${changedProvisions.length === 1 ? "" : "s"} ${changedProvisions.join(", ")} changed: ${diffSummary}` : `Content changed: ${diffSummary}`;
        reviewItemId = createReviewItem(t, { sourceId: row.id, checkId: check.id, kind, summary }).id;
      } else if ((outcome === "blocked" || outcome === "failed") && !hasOpenItem(t, row.id, "check_failing")) {
        reviewItemId = createReviewItem(t, { sourceId: row.id, checkId: check.id, kind: "check_failing", summary: `Check ${outcome}: ${fetched.problem?.reason ?? "no detail"}` }).id;
      }
      // Baseline for verified provisions that have none yet: the hash seen on or after the verification.
      for (const p of verified) {
        const h = provisionHashes[p.provision];
        if (typeof h === "string" && !p.excerptHash && checkedAt.slice(0, 10) >= (p.verifiedDate ?? "")) {
          t.update(s.sourceProvisions).set({ excerptHash: h }).where(and(eq(s.sourceProvisions.id, p.id), isNull(s.sourceProvisions.excerptHash))).run();
        }
      }
    });
    const saved = check as CheckRow | null;
    if (dir && diffText && saved) writeFileSafe(path.join(dir, "diffs", `${saved.id}.diff`), diffText);
    run.results.push({ ...base, outcome, documentHash, provisionHashes, changedProvisions, diffSummary, detail, checkId: saved?.id ?? null, reviewItemId });
    log(`  ${outcome}${detail ? ` — ${detail}` : ""}`);
  }
  run.finishedAt = now().toISOString();
  return run;
}

// ---------------------------------------------------------------- run report

const cell = (v: unknown) => String(v ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");

export function runReportMarkdown(run: RefreshRun): string {
  const counts: Record<string, number> = {};
  for (const r of run.results) counts[r.outcome] = (counts[r.outcome] ?? 0) + 1;
  const lines = [
    `# Source refresh ${run.options.reachabilityOnly ? "(reachability only) " : ""}${run.runId}`,
    "",
    `Started ${run.startedAt}, finished ${run.finishedAt}. ${run.results.length} record(s) fetched: ${Object.entries(counts).map(([k, v]) => `${v} ${k}`).join(", ") || "none"}. ${run.manual.length} manual record(s) not fetched${run.notDue.length ? `; ${run.notDue.length} not due` : ""}.`,
    "",
    "A refresh never changes a verification status. Changed and failing records are in the review queue (Library → Review queue).",
    "",
    "| Source | Recipe | Endpoint | HTTP | Outcome | Provisions located | Detail |",
    "|---|---|---|---|---|---|---|",
    ...run.results.map((r) => {
      const prov = Object.keys(r.provisionHashes).length ? `${Object.values(r.provisionHashes).filter(Boolean).length}/${Object.keys(r.provisionHashes).length}` : "—";
      const detail = [r.diffSummary, r.detail].filter(Boolean).join("; ");
      return `| ${cell(r.sourceId)} | ${r.recipe} | ${cell(r.endpoint)} | ${r.httpStatus ?? "—"} | ${r.outcome} | ${prov} | ${cell(detail.slice(0, 300))} |`;
    }),
  ];
  if (run.manual.length) {
    lines.push("", "## Manual sources (not fetched)", "", "| Source | Last checked | Due |", "|---|---|---|", ...run.manual.map((m) => `| ${cell(m.sourceId)} | ${m.lastChecked?.slice(0, 10) ?? "never"} | ${m.due} |`));
  }
  if (run.notDue.length) lines.push("", `Not due: ${run.notDue.join(", ")}.`);
  return lines.join("\n") + "\n";
}

/** Writes report.md and report.json under `<dir>/<run timestamp>/`; returns the folder. */
export function writeRunReport(dir: string, run: RefreshRun): string {
  const folder = path.join(dir, run.runId.replace(/[:.]/g, "-"));
  writeFileSafe(path.join(folder, "report.md"), runReportMarkdown(run));
  writeFileSafe(path.join(folder, "report.json"), JSON.stringify(run, null, 2) + "\n");
  return folder;
}
