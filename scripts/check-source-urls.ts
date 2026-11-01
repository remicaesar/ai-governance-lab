/**
 * Reachability report for library source URLs. It NEVER changes a
 * verification status: a reachable URL proves nothing about content. Use the
 * report to decide which records to re-verify by hand.
 *   npm run sources:check            (all records)
 *   npm run sources:check -- eu-ai   (ids containing "eu-ai")
 */
import { openDatabase, resolveDbPath } from "@/lib/db/open";
import { listSources } from "@/lib/services/library";

const filter = process.argv[2] ?? "";
const db = openDatabase(resolveDbPath());
const rows = listSources(db).filter((s) => s.url && s.id.includes(filter));

async function check(url: string) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetch(url, { method: "GET", redirect: "follow", signal: ctl.signal, headers: { "User-Agent": "ai-governance-lab source check (local)" } });
    const body = await r.text();
    const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(body)?.[1]?.replace(/\s+/g, " ").trim().slice(0, 90) ?? "";
    return `${r.status} ${body.length}B ${title}`;
  } catch (e) {
    return `ERROR ${(e as Error).message}`;
  } finally {
    clearTimeout(t);
  }
}

(async () => {
  for (const s of rows) console.log(`${s.verificationStatus.padEnd(15)} ${s.id.padEnd(40)} ${await check(s.url!)}`);
  console.log("\nReachability only. Statuses were not changed.");
})();
