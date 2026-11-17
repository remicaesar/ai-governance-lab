/**
 * Discovery: look for new developments on official endpoints and queue them
 * as candidates for review. It NEVER creates a development, a library record
 * or a verification by itself.
 *
 *   npm run sources:discover                          every adapter, from the date it has read through
 *   npm run sources:discover -- --adapters a,b        only these adapters
 *                                                     (us-federal-register, eu-cellar, uk-govuk, tr-resmi-gazete)
 *   npm run sources:discover -- --since 2026-10-01    look back to this date (applies to every adapter in the run;
 *                                                     combine with --adapters to move only one)
 *   npm run sources:discover -- --report              also print the Markdown run report
 *
 * Writes candidates to the study database and report.md and report.json
 * under <data>/reports/discovery/<run>/ (outside the repository). Requests:
 * HTTP GET to the Federal Register API, the Cellar SPARQL endpoint, the
 * GOV.UK search API and the Resmî Gazete daily index pages, with the user
 * agent "ai-governance-lab source check (local)".
 */
import { openDatabase, resolveDataLocation } from "@/lib/db/open";
import { isIsoDate } from "@/lib/monitoring/adapters/common";
import { discover, discoveryReportMarkdown, writeDiscoveryReport } from "@/lib/monitoring/discover";
import { ADAPTER_IDS, type AdapterId } from "@/lib/monitoring/types";
import { defaultHttp, politeHttp } from "@/lib/sources/fetchers/http";

export type CliOptions = { adapters: AdapterId[]; since: string | null; report: boolean };

export function parseArgs(argv: string[]): CliOptions {
  const o: CliOptions = { adapters: [], since: null, report: false };
  const addAdapters = (v: string) => {
    for (const a of v.split(",").map((x) => x.trim()).filter(Boolean)) {
      if (!(ADAPTER_IDS as readonly string[]).includes(a)) throw new Error(`Unknown adapter ${a}; use one of ${ADAPTER_IDS.join(", ")}`);
      o.adapters.push(a as AdapterId);
    }
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--report") o.report = true;
    else if (a === "--adapters") addAdapters(argv[++i] ?? "");
    else if (a.startsWith("--adapters=")) addAdapters(a.slice(11));
    else if (a === "--since") o.since = argv[++i] ?? "";
    else if (a.startsWith("--since=")) o.since = a.slice(8);
    else throw new Error(`Unknown option ${a}`);
  }
  if (o.since !== null && !isIsoDate(o.since)) throw new Error("--since must be a date (YYYY-MM-DD).");
  return o;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const loc = resolveDataLocation();
  const db = openDatabase(loc.dbPath);
  console.log(`database: ${loc.dbPath}`);
  const run = await discover(db, { http: politeHttp(defaultHttp), adapters: opts.adapters, since: opts.since ?? undefined, log: (l) => console.log(l) });
  console.log("");
  for (const c of run.queued) console.log(`new  ${c.adapter.padEnd(20)} ${c.eventDate} ${c.title.slice(0, 120)}`);
  const folder = writeDiscoveryReport(loc.discoveryReportsDir, run);
  console.log(`\nRun report: ${folder}`);
  console.log("Nothing was added to the developments or the library. Review the candidates under Policy Observatory → Discovery queue.");
  if (opts.report) console.log("\n" + discoveryReportMarkdown(run));
  db.$client.close();
  const partial = run.adapters.filter((a) => a.readThrough).map((a) => `${a.id} (through ${a.readThrough})`);
  if (partial.length) console.log(`\nPartly read (a read cap was reached; the next run continues from the date read through): ${partial.join(", ")}`);
  const incomplete = run.adapters.filter((a) => !a.complete && !a.readThrough).map((a) => a.id);
  if (incomplete.length) console.log(`\nIncomplete (a request failed or was blocked; the next run looks back to the same date): ${incomplete.join(", ")}`);
}

if (process.argv[1] && /discover\.ts$/.test(process.argv[1])) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
