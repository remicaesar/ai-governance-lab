/**
 * UK: GOV.UK search API, documents from the departments and bodies that lead
 * on AI policy, published since a date, about AI on the face of their title
 * or description. Statistics, transparency data and privacy notices are not
 * queued.
 */
import type { DevelopmentEventType } from "@/lib/models/taxonomy";
import type { AdapterContext, AdapterResult, MonitoringAdapter, MonitoringCandidate } from "../types";
import { AI_TERMS_EN, evidenceOf, fetchChecked, oneLine, parseJsonOf } from "./common";

export const GOVUK_SEARCH = "https://www.gov.uk/api/search.json";
/** Organisations whose AI publications are watched (GOV.UK organisation slugs). */
export const GOVUK_ORGANISATIONS = ["department-for-science-innovation-and-technology", "ai-security-institute", "competition-and-markets-authority"];
/** Results per request, and requests per run at most. */
const GOVUK_PAGE_SIZE = 100;
export const GOVUK_MAX_PAGES = 10;
const FIELDS = ["title", "link", "public_timestamp", "format", "content_store_document_type", "description", "organisations"];
/** Formats that are data or housekeeping rather than policy, guidance or law. */
export const GOVUK_EXCLUDED_FORMATS = new Set(["official_statistics", "national_statistics", "statistical_data_set", "transparency", "foi_release", "notice", "algorithmic_transparency_record", "corporate_report", "case_study", "speech"]);

export function govukSearchUrl(since: string, start = 0): string {
  const q = new URLSearchParams();
  q.set("q", "artificial intelligence");
  for (const o of GOVUK_ORGANISATIONS) q.append("filter_organisations[]", o);
  q.set("filter_public_timestamp", `from:${since}`);
  q.set("order", "public_timestamp");
  q.set("count", String(GOVUK_PAGE_SIZE));
  if (start) q.set("start", String(start));
  for (const f of FIELDS) q.append("fields[]", f);
  return `${GOVUK_SEARCH}?${q.toString()}`;
}

type GovukResult = { title?: string; link?: string; public_timestamp?: string; format?: string; content_store_document_type?: string; description?: string; organisations?: { title?: string; slug?: string }[] };

export function govukEventType(format: string): DevelopmentEventType {
  if (/consultation$/.test(format) && format !== "consultation_outcome") return "consultation";
  if (/guidance|guide/.test(format)) return "guidance";
  return "publication";
}

export function govukCandidates(page: unknown, ctx: Pick<AdapterContext, "now">, contentHash: string): { candidates: MonitoringCandidate[]; skipped: number } {
  const results = (page as { results?: GovukResult[] }).results ?? [];
  const out: MonitoringCandidate[] = [];
  let skipped = 0;
  for (const r of results) {
    if (!r || !r.title || !r.link || !r.public_timestamp || !r.link.startsWith("/")) continue;
    const format = r.content_store_document_type ?? r.format ?? "";
    if (GOVUK_EXCLUDED_FORMATS.has(format) || !AI_TERMS_EN.test(`${r.title}\n${r.description ?? ""}`)) {
      skipped++;
      continue;
    }
    out.push({
      adapter: "uk-govuk",
      candidateKey: `govuk:${r.link}`,
      kind: "development",
      jurisdiction: "UK",
      title: oneLine(r.title),
      eventType: govukEventType(format),
      eventDate: r.public_timestamp.slice(0, 10),
      url: `https://www.gov.uk${r.link}`,
      relatedSourceId: null,
      retrievedAt: ctx.now().toISOString(),
      contentHash,
      evidenceExcerpt: evidenceOf([
        ["title", r.title],
        ["document type", format],
        ["public_timestamp", r.public_timestamp],
        ["organisations", (r.organisations ?? []).map((o) => o.title ?? o.slug ?? "")],
        ["description", r.description],
      ]),
    });
  }
  return { candidates: out, skipped };
}

export const govukAdapter: MonitoringAdapter = {
  id: "uk-govuk",
  label: "GOV.UK (search API)",
  jurisdiction: "UK",
  endpoint: GOVUK_SEARCH,
  scope: `AI publications since the last run from ${GOVUK_ORGANISATIONS.join(", ")}: policy papers, guidance, consultations, reports and announcements (statistics and transparency data excluded).`,
  async poll(ctx): Promise<AdapterResult> {
    const res: AdapterResult = { candidates: [], requests: [], problems: [], notes: [] };
    let start = 0;
    let total = 0;
    let skipped = 0;
    let read = 0;
    let lastDate = "";
    for (let n = 0; n < GOVUK_MAX_PAGES; n++) {
      const url = govukSearchUrl(ctx.since, start);
      const f = await fetchChecked(ctx.http, url, { headers: { Accept: "application/json" } });
      res.requests.push(f.request);
      if (!f.ok) {
        res.problems.push(`${url}: ${f.problem}`);
        return res;
      }
      const page = parseJsonOf(f.text, url) as { total?: number; results?: GovukResult[] };
      const got = govukCandidates(page, ctx, f.hash);
      res.candidates.push(...got.candidates);
      skipped += got.skipped;
      total = page.total ?? 0;
      read = page.results?.length ?? 0;
      lastDate = (page.results?.at(-1)?.public_timestamp ?? "").slice(0, 10);
      start += read;
      if (!read || start >= total) break;
    }
    if (skipped) res.notes.push(`${skipped} result(s) were statistics, transparency data or not about AI on their face, and were not queued`);
    if (total > start) {
      if (read && /^\d{4}-\d{2}-\d{2}$/.test(lastDate)) {
        res.readThrough = lastDate;
        res.notes.push(`${total} results match and the oldest ${start} were read, through ${lastDate}; the next run continues from that date`);
      } else res.problems.push(`${total} results match but only ${start} were returned; the rest could not be read, so the last-run date was not advanced`);
    }
    return res;
  },
};
