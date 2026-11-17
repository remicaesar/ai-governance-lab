/**
 * US Federal Register: documents published since a date whose text mentions
 * artificial intelligence, kept only when the title or abstract is about it
 * (the API's term search is full-text and matches incidental mentions).
 * Uses the JSON API (verified reachable); never the HTML pages, which answer
 * scripts with a "Request Access" block page.
 */
import type { DevelopmentEventType } from "@/lib/models/taxonomy";
import type { AdapterContext, AdapterResult, MonitoringAdapter, MonitoringCandidate } from "../types";
import { AI_TERMS_EN, evidenceOf, fetchChecked, oneLine, parseJsonOf } from "./common";

export const FR_API = "https://www.federalregister.gov/api/v1/documents.json";
const FIELDS = ["document_number", "title", "type", "publication_date", "html_url", "abstract", "agencies", "effective_on", "action"];
/** Pages followed per run at most (100 documents each). */
export const FR_MAX_PAGES = 5;

export function frSearchUrl(since: string): string {
  const q = new URLSearchParams();
  q.set("conditions[term]", '"artificial intelligence"');
  q.set("conditions[publication_date][gte]", since);
  q.set("order", "oldest");
  q.set("per_page", "100");
  for (const f of FIELDS) q.append("fields[]", f);
  return `${FR_API}?${q.toString()}`;
}

type FrDoc = {
  document_number?: string;
  title?: string;
  type?: string;
  publication_date?: string;
  html_url?: string;
  abstract?: string | null;
  agencies?: { name?: string; raw_name?: string }[];
  effective_on?: string | null;
  action?: string | null;
};

export function frEventType(doc: FrDoc): DevelopmentEventType {
  const type = (doc.type ?? "").toLowerCase();
  if (type === "proposed rule") return "proposal";
  if (type === "rule" || type === "presidential document") return "publication";
  if (/request for (?:information|comment)|comment request|listening session/i.test(`${doc.title ?? ""} ${doc.action ?? ""}`)) return "consultation";
  return "other";
}

/** Candidates from one page of API results; documents not about AI on their face are skipped. */
export function frCandidates(page: unknown, ctx: Pick<AdapterContext, "now">, contentHash: string): { candidates: MonitoringCandidate[]; skipped: number } {
  const results = ((page as { results?: FrDoc[] }).results ?? []).filter((d) => d && typeof d === "object");
  const out: MonitoringCandidate[] = [];
  let skipped = 0;
  for (const d of results) {
    if (!d.document_number || !d.title || !d.publication_date) continue;
    if (!AI_TERMS_EN.test(`${d.title}\n${d.abstract ?? ""}`)) {
      skipped++;
      continue;
    }
    const agencies = (d.agencies ?? []).map((a) => a.name ?? a.raw_name ?? "").filter(Boolean);
    out.push({
      adapter: "us-federal-register",
      candidateKey: `fr:${d.document_number}`,
      kind: "development",
      jurisdiction: "US",
      title: oneLine(d.title),
      eventType: frEventType(d),
      eventDate: d.publication_date,
      url: typeof d.html_url === "string" && d.html_url.startsWith("https://www.federalregister.gov/") ? d.html_url : `https://www.federalregister.gov/d/${d.document_number}`,
      relatedSourceId: null,
      retrievedAt: ctx.now().toISOString(),
      contentHash,
      evidenceExcerpt: evidenceOf([
        ["title", d.title],
        ["type", d.type],
        ["document_number", d.document_number],
        ["publication_date", d.publication_date],
        ["agencies", agencies],
        ["action", d.action],
        ["effective_on", d.effective_on],
        ["abstract", d.abstract],
      ]),
    });
  }
  return { candidates: out, skipped };
}

export const federalRegisterAdapter: MonitoringAdapter = {
  id: "us-federal-register",
  label: "US Federal Register (API search)",
  jurisdiction: "US",
  endpoint: FR_API,
  scope: 'Rules, proposed rules, presidential documents and notices published since the last run that mention "artificial intelligence", kept when the title or abstract is about AI.',
  async poll(ctx): Promise<AdapterResult> {
    const res: AdapterResult = { candidates: [], requests: [], problems: [], notes: [] };
    let url: string | null = frSearchUrl(ctx.since);
    let skipped = 0;
    for (let page = 0; url && page < FR_MAX_PAGES; page++) {
      const f = await fetchChecked(ctx.http, url, { headers: { Accept: "application/json" } });
      res.requests.push(f.request);
      if (!f.ok) {
        res.problems.push(`${url}: ${f.problem}`);
        break;
      }
      const doc = parseJsonOf(f.text, url) as { next_page_url?: string | null; count?: number; results?: FrDoc[] };
      const got = frCandidates(doc, ctx, f.hash);
      res.candidates.push(...got.candidates);
      skipped += got.skipped;
      const next = typeof doc.next_page_url === "string" && doc.next_page_url.startsWith("https://www.federalregister.gov/api/v1/") ? doc.next_page_url : null;
      if (next && page === FR_MAX_PAGES - 1) {
        const last = doc.results?.at(-1)?.publication_date;
        if (last) {
          res.readThrough = last;
          res.notes.push(`stopped after ${FR_MAX_PAGES} pages of ${doc.count ?? "more"} matching documents; read through ${last}, and the next run continues from that date`);
        } else res.problems.push(`stopped after ${FR_MAX_PAGES} pages of ${doc.count ?? "more"} matching documents, and the last page has no publication date to continue from`);
      }
      url = next;
    }
    if (skipped) res.notes.push(`${skipped} document(s) mention AI only in their full text (not the title or abstract) and were not queued`);
    return res;
  },
};
