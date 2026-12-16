/**
 * Source refresh: fetch each library record by its recipe, detect change and
 * record provenance. It NEVER changes a verification status.
 *
 *   npm run sources:refresh                        every record with an automatic recipe
 *   npm run sources:refresh -- --due-only          only records due within one UTC day
 *   npm run sources:refresh -- --ids a,b           only these record ids
 *   npm run sources:refresh -- --report            also print the Markdown run report
 *   npm run sources:refresh -- --reachability-only fetch and classify only; writes nothing
 *   npm run sources:check [-- <text>]              = --reachability-only, ids containing <text>
 *
 * Writes `source_checks` rows and review items to the study database, caches
 * open-licence text under <data>/cache/, and writes report.md and
 * report.json under <data>/reports/sources/<run>/ (both outside the
 * repository). Requests: HTTP GET to the official endpoints named by each
 * recipe, with the user agent "ai-governance-lab source check (local)".
 */
import { openDatabase, resolveDataLocation } from "@/lib/db/open";
import { defaultHttp, politeHttp } from "@/lib/sources/fetchers/http";
import { refreshSources, runReportMarkdown, writeRunReport } from "@/lib/sources/refresh";

export type CliOptions = { ids: string[]; match: string; dueOnly: boolean; report: boolean; reachabilityOnly: boolean };

export function parseArgs(argv: string[]): CliOptions {
  const o: CliOptions = { ids: [], match: "", dueOnly: false, report: false, reachabilityOnly: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--due-only") o.dueOnly = true;
    else if (a === "--report") o.report = true;
    else if (a === "--reachability-only") o.reachabilityOnly = true;
    else if (a === "--ids") o.ids.push(...(argv[++i] ?? "").split(",").map((x) => x.trim()).filter(Boolean));
    else if (a.startsWith("--ids=")) o.ids.push(...a.slice(6).split(",").map((x) => x.trim()).filter(Boolean));
    else if (a.startsWith("--")) throw new Error(`Unknown option ${a}`);
    else o.match = a;
  }
  return o;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const loc = resolveDataLocation();
  const db = openDatabase(loc.dbPath);
  console.log(`database: ${loc.dbPath}`);
  const run = await refreshSources(db, {
    http: politeHttp(defaultHttp),
    ids: opts.ids,
    match: opts.match,
    dueOnly: opts.dueOnly,
    reachabilityOnly: opts.reachabilityOnly,
    cacheDir: loc.cacheDir,
    log: (l) => console.log(l),
  });
  console.log("");
  for (const r of run.results) console.log(`${r.outcome.padEnd(10)} ${r.sourceId.padEnd(40)} ${String(r.httpStatus ?? "—").padEnd(4)} ${r.recipe.padEnd(18)} ${[r.diffSummary, r.detail].filter(Boolean).join("; ").slice(0, 160)}`);
  for (const m of run.manual) console.log(`${"manual".padEnd(10)} ${m.sourceId.padEnd(40)} due ${m.due}${m.lastChecked ? ` (last ${m.lastChecked.slice(0, 10)})` : " (never checked)"}`);
  if (run.notDue.length) console.log(`not due: ${run.notDue.length} record(s)`);
  if (opts.reachabilityOnly) {
    console.log("\nReachability only: nothing was recorded, and statuses were not changed.");
  } else {
    const folder = writeRunReport(loc.sourceReportsDir, run);
    console.log(`\nRun report: ${folder}`);
    console.log("Statuses were not changed. Review changed and failing records under Library → Review queue.");
  }
  if (opts.report) console.log("\n" + runReportMarkdown(run));
  db.$client.close();
}

if (process.argv[1] && /refresh-sources\.ts$/.test(process.argv[1])) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
