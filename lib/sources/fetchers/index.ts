/**
 * Runs one fetch recipe and returns normalised text, or why there is none.
 * Every response passes block-page detection before its content is trusted.
 * Used only by the sources:refresh CLI (lib/sources/refresh.ts).
 */
import { detectBlock } from "../blockpage";
import { fieldsToText, htmlToText, legislationXmlToText, metaDescription, normaliseText, pickFields, stripPageNoise, titleOf } from "../normalise";
import { pdfToText } from "../pdf";
import { endpointsFor, type EffectiveRecipe } from "../recipes";
import type { Http, HttpResponse } from "./http";

export type FetchResult = {
  /** The last URL requested. */
  endpoint: string;
  status: number | null;
  bytes: number | null;
  contentType: string | null;
  /** blocked: refused or a challenge page; failed: network error, HTTP error or unreadable content. */
  problem: { kind: "blocked" | "failed"; reason: string } | null;
  /** Normalised text that is hashed (null when there is a problem). */
  text: string | null;
  /** Extra information worth recording (a fallback used, a part that could not be fetched). */
  notes: string[];
};

type Attempt = { res: HttpResponse | null; error: string | null; url: string };

async function get(http: Http, url: string, headers?: Record<string, string>): Promise<Attempt> {
  try {
    return { res: await http(url, headers), error: null, url };
  } catch (e) {
    return { res: null, error: (e as Error).message || String(e), url };
  }
}

const isPdf = (b: Buffer) => b.subarray(0, 5).toString("latin1") === "%PDF-";

/** Status, block and error checks shared by every recipe; null when the response is usable. */
function problemOf(a: Attempt): FetchResult["problem"] {
  if (!a.res) return { kind: "failed", reason: `request failed: ${a.error}` };
  const textual = !isPdf(a.res.body);
  const block = detectBlock({ status: a.res.status, body: textual ? a.res.body.toString("utf8") : "", contentType: a.res.contentType });
  if (block.blocked) return { kind: "blocked", reason: block.reason };
  if (a.res.status < 200 || a.res.status >= 300) return { kind: "failed", reason: `HTTP ${a.res.status}` };
  if (a.res.status === 202) return { kind: "blocked", reason: "HTTP 202 (accepted, content not served)" };
  if (!a.res.body.length) return { kind: "failed", reason: "empty response" };
  return null;
}

function result(a: Attempt, text: string | null, problem: FetchResult["problem"], notes: string[] = []): FetchResult {
  return { endpoint: a.url, status: a.res?.status ?? null, bytes: a.res?.body.length ?? null, contentType: a.res?.contentType ?? null, problem, text: problem ? null : text, notes };
}

function parseJson(a: Attempt): unknown {
  return JSON.parse(a.res!.body.toString("utf8"));
}

/** Fields of a Federal Register document that describe it and do not move between fetches (page_views does). */
export const FEDERAL_REGISTER_FIELDS = ["title", "type", "subtype", "document_number", "citation", "publication_date", "signing_date", "effective_on", "executive_order_number", "presidential_document_number", "action", "dates", "abstract", "corrections", "correction_of", "disposition_notes", "executive_order_notes"];

/** Fields of a GOV.UK content item that carry its content and publication history (updated_at is excluded: it moves on republishing). */
export const GOVUK_FIELDS = ["title", "description", "document_type", "first_published_at", "public_updated_at", "withdrawn_notice", "details.body", "details.documents", "details.change_history"];

async function fetchText(http: Http, url: string, extract: (a: Attempt) => Promise<string> | string): Promise<FetchResult> {
  const a = await get(http, url);
  const problem = problemOf(a);
  if (problem) return result(a, null, problem);
  try {
    return result(a, await extract(a), null);
  } catch (e) {
    return result(a, null, { kind: "failed", reason: `unreadable content: ${(e as Error).message}` });
  }
}

async function readPdf(a: Attempt): Promise<string> {
  if (!isPdf(a.res!.body)) throw new Error(`expected a PDF, got ${a.res!.contentType ?? "unknown content"}`);
  return (await pdfToText(new Uint8Array(a.res!.body))).text;
}

/** Fetches and normalises a record per its recipe. Manual recipes are never fetched. */
export async function runRecipe(recipe: EffectiveRecipe, http: Http): Promise<FetchResult> {
  const urls = endpointsFor(recipe);
  if (recipe.recipe === "manual") return { endpoint: "", status: null, bytes: null, contentType: null, problem: { kind: "failed", reason: "manual source: not fetched" }, text: null, notes: [] };
  if (!urls.length) return { endpoint: "", status: null, bytes: null, contentType: null, problem: { kind: "failed", reason: "no URL or target to fetch" }, text: null, notes: [] };

  switch (recipe.recipe) {
    case "celex": {
      // The Publications Office answers 400 unless Accept-Language is sent with the Accept header.
      const first = await get(http, urls[0], { Accept: "application/xhtml+xml", "Accept-Language": "en" });
      const p1 = problemOf(first);
      if (!p1) return result(first, htmlToText(first.res!.body.toString("utf8")), null);
      const second = await get(http, urls[1]);
      const p2 = problemOf(second);
      return result(second, p2 ? null : htmlToText(second.res!.body.toString("utf8")), p2, [`Publications Office: ${p1.reason}; used the EUR-Lex HTML fallback`]);
    }
    case "federal-register": {
      const a = await get(http, urls[0], { Accept: "application/json" });
      const problem = problemOf(a);
      if (problem) return result(a, null, problem);
      let doc: Record<string, unknown>;
      try {
        doc = parseJson(a) as Record<string, unknown>;
      } catch (e) {
        return result(a, null, { kind: "failed", reason: `invalid JSON: ${(e as Error).message}` });
      }
      const meta = fieldsToText(pickFields(doc, FEDERAL_REGISTER_FIELDS));
      const rawUrl = typeof doc.raw_text_url === "string" && /^https:\/\/www\.federalregister\.gov\//.test(doc.raw_text_url) ? doc.raw_text_url : null;
      if (!rawUrl) return result(a, meta, null, ["no full-text URL in the API record; metadata only"]);
      const raw = await get(http, rawUrl);
      const rp = problemOf(raw);
      if (rp) return result(raw, null, { kind: rp.kind, reason: `full text: ${rp.reason}` }, ["the API metadata was fetched"]);
      return result(raw, normaliseText(`${meta}\n${stripPageNoise(htmlToText(raw.res!.body.toString("utf8")))}`), null);
    }
    case "govuk-content":
      return fetchText(http, urls[0], (a) => fieldsToText(pickFields(parseJson(a), GOVUK_FIELDS)));
    case "ecfr":
      return fetchText(http, urls[0], (a) => {
        const doc = parseJson(a) as { meta?: Record<string, unknown>; content_versions?: Record<string, unknown>[] };
        const versions = (doc.content_versions ?? [])
          .filter((v) => v.substantive !== false || Boolean(v.removed))
          .map((v) => [v.date, v.identifier, v.name, v.removed ? "removed" : ""].filter(Boolean).join(" | "));
        return normaliseText([`latest amendment: ${doc.meta?.latest_amendment_date ?? ""}`, ...versions].join("\n"));
      });
    case "legislation-gov-uk":
      return fetchText(http, urls[0], (a) => legislationXmlToText(a.res!.body.toString("utf8")));
    case "mevzuat-pdf":
    case "pdf":
      return fetchText(http, urls[0], readPdf);
    case "html":
      return fetchText(http, urls[0], (a) => (isPdf(a.res!.body) ? readPdf(a) : htmlToText(a.res!.body.toString("utf8"), { main: true })));
    case "metadata-only":
      return fetchText(http, urls[0], (a) => {
        const html = a.res!.body.toString("utf8");
        const title = titleOf(html);
        if (!title) throw new Error("no page title");
        return normaliseText(`title: ${title}\ndescription: ${metaDescription(html)}`);
      });
  }
}
