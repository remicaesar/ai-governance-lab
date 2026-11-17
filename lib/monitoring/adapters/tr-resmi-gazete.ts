/**
 * Türkiye: a keyword scan of the Resmî Gazete daily index pages
 * (resmigazete.gov.tr/eskiler/YYYY/MM/YYYYMMDD.htm, windows-1254 HTML), one
 * request per day since the last run, oldest first (at most a month per run). An item whose title
 * names artificial intelligence or personal data is a candidate. A day with
 * no issue page (404) is skipped; announcements (ilânlar) are not scanned.
 */
import type { AdapterContext, AdapterResult, MonitoringAdapter, MonitoringCandidate } from "../types";
import { decodeEntities, normaliseText } from "@/lib/sources/normalise";
import { evidenceOf, fetchChecked } from "./common";

export const RG_BASE = "https://www.resmigazete.gov.tr/eskiler/";
const RG_ORIGIN = `${new URL(RG_BASE).origin}/`;
/** Days scanned per run at most (one request each). */
export const RG_MAX_DAYS = 31;
/** Title terms (Turkish): artificial intelligence, personal data, algorithm, automated processing. */
export const RG_TERMS = /yapay\s+zek[aâ]|ki[şs]isel\s+veri|algoritm|otomatik\s+(?:i[şs]lem|karar)/i;

export function rgDayUrl(isoDate: string): string {
  const [y, m, d] = isoDate.split("-");
  return `${RG_BASE}${y}/${m}/${y}${m}${d}.htm`;
}

/** Every day from `since` to `today` inclusive, oldest first, at most RG_MAX_DAYS. */
export function rgDays(since: string, today: string): string[] {
  const out: string[] = [];
  const d = new Date(`${since}T00:00:00Z`);
  const stop = new Date(`${today}T00:00:00Z`);
  while (d <= stop && out.length < RG_MAX_DAYS) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

const clean = (html: string) => normaliseText(decodeEntities(html.replace(/<[^>]+>/g, " "))).replace(/\s+/g, " ").replace(/^[\s–—-]+/, "").trim();

/** The issue header ("17 Kasım 2026 Tarihli ve 33433 Sayılı Resmî Gazete"), if present. */
export function rgIssueHeader(html: string): string {
  const m = /[0-9]{1,2}\s+\S+\s+[0-9]{4}\s+Tarihli\s+ve\s+[0-9]+\s+Say[ıi]l[ıi]\s+Resm[îi]\s+Gazete/i.exec(clean(html));
  return m ? m[0] : "";
}

/** Items of one daily index whose title matches RG_TERMS. */
export function rgCandidates(html: string, isoDate: string, pageUrl: string, ctx: Pick<AdapterContext, "now">, contentHash: string): MonitoringCandidate[] {
  const header = rgIssueHeader(html);
  const out: MonitoringCandidate[] = [];
  const seen = new Set<string>();
  for (const m of html.matchAll(/<a\s[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = m[1].trim();
    if (/^(?:https?:|javascript:|mailto:|#)/i.test(href) || !/\.(?:htm|html|pdf)$/i.test(href)) continue; // announcements and other sites use absolute links
    const title = clean(m[2]);
    if (!title || !RG_TERMS.test(title)) continue;
    const url = new URL(href, pageUrl).toString();
    if (!url.startsWith(RG_ORIGIN) || seen.has(url)) continue;
    seen.add(url);
    out.push({
      adapter: "tr-resmi-gazete",
      candidateKey: `rg:${url.replace(RG_BASE, "")}`,
      kind: "development",
      jurisdiction: "TR",
      title,
      eventType: "publication",
      eventDate: isoDate,
      url,
      relatedSourceId: null,
      retrievedAt: ctx.now().toISOString(),
      contentHash,
      evidenceExcerpt: evidenceOf([
        ["issue", header],
        ["item", title],
        ["link", href],
      ]),
    });
  }
  return out;
}

export const resmiGazeteAdapter: MonitoringAdapter = {
  id: "tr-resmi-gazete",
  label: "Türkiye Resmî Gazete (daily index keyword scan)",
  jurisdiction: "TR",
  endpoint: `${RG_BASE}YYYY/MM/YYYYMMDD.htm`,
  scope: "Items in each daily issue since the last run (up to a month) whose title mentions artificial intelligence (yapay zekâ), personal data (kişisel veri), algorithms or automated processing.",
  async poll(ctx): Promise<AdapterResult> {
    const res: AdapterResult = { candidates: [], requests: [], problems: [], notes: [] };
    const days = rgDays(ctx.since, ctx.today);
    let missing = 0;
    for (const day of days) {
      const url = rgDayUrl(day);
      const f = await fetchChecked(ctx.http, url, { encoding: "windows-1254" });
      res.requests.push(f.request);
      if (!f.ok) {
        if (f.status === 404) missing++;
        else res.problems.push(`${url}: ${f.problem}`);
        continue;
      }
      res.candidates.push(...rgCandidates(f.text, day, url, ctx, f.hash));
    }
    res.notes.push(`scanned ${days.length} day(s) from ${days[0] ?? ctx.since} to ${days.at(-1) ?? ctx.today}${missing ? `; ${missing} without an issue page (404)` : ""}`);
    const last = days.at(-1);
    if (last && last < ctx.today) {
      res.readThrough = last;
      res.notes.push(`at most ${RG_MAX_DAYS} days are scanned per run; read through ${last}, and the next run continues from that date`);
    }
    return res;
  },
};
