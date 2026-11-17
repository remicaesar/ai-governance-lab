/**
 * EU: a CELEX watch-list over the Publications Office's Cellar SPARQL
 * endpoint. For each EU act in the library (a record whose fetch recipe is a
 * CELEX number of an act, sector 3), it asks Cellar for acts that amend it
 * and for consolidated versions of it, dated up to a year before `since`
 * (an act's document date precedes its publication and indexing in Cellar,
 * so a filter on the last-run date alone would miss it). Anything not
 * already in the library or already queued is a "newer version" candidate
 * tied to the watched record.
 *
 * SPARQL was chosen over EUR-Lex consolidated-version listings because
 * EUR-Lex answers scripts with an empty HTTP 202 challenge (verified
 * 2026-11-17), while the Cellar endpoint returns JSON.
 */
import type { AdapterContext, AdapterResult, MonitoringAdapter, MonitoringCandidate, WatchedAct } from "../types";
import { daysBefore, evidenceOf, fetchChecked, oneLine, parseJsonOf } from "./common";

export const CELLAR_SPARQL = "https://publications.europa.eu/webapi/rdf/sparql";
/** An act's CELEX number (sector 3: legislation), e.g. 32024R1689. */
export const ACT_CELEX = /^3[0-9]{4}[RLD][0-9]{4}$/;
/** Watched acts per query (keeps the GET URL short). */
const BATCH = 20;
/** Days before `since` that the query also covers, for acts dated before the last run but indexed after it. */
export const CELLAR_LOOKBACK_DAYS = 365;

export function cellarQuery(celexes: string[], since: string): string {
  const values = celexes.map((c) => `"${c}"^^xsd:string`).join(" ");
  return `PREFIX cdm: <http://publications.europa.eu/ontology/cdm#>
PREFIX xsd: <http://www.w3.org/2001/XMLSchema#>
SELECT DISTINCT ?watched ?celex ?date ?rel ?title WHERE {
  VALUES ?watched { ${values} }
  ?t cdm:resource_legal_id_celex ?watched .
  { ?act cdm:resource_legal_amends_resource_legal ?t . BIND("amends" AS ?rel) }
  UNION { ?act cdm:act_consolidated_consolidates_resource_legal ?t . BIND("consolidates" AS ?rel) }
  ?act cdm:resource_legal_id_celex ?celex .
  OPTIONAL { ?act cdm:work_date_document ?date }
  OPTIONAL { ?e cdm:expression_belongs_to_work ?act ; cdm:expression_uses_language <http://publications.europa.eu/resource/authority/language/ENG> ; cdm:expression_title ?title }
  FILTER (BOUND(?date) && ?date >= "${daysBefore(since, CELLAR_LOOKBACK_DAYS)}"^^xsd:date)
} ORDER BY DESC(?date) LIMIT 500`;
}

export function cellarUrl(celexes: string[], since: string): string {
  return `${CELLAR_SPARQL}?${new URLSearchParams({ query: cellarQuery(celexes, since), format: "application/sparql-results+json" }).toString()}`;
}

type Binding = Record<string, { value?: string } | undefined>;

/** The consolidated-version prefix of an act: 32024R1689 → 02024R1689- */
export const consolidatedPrefix = (celex: string) => `0${celex.slice(1)}-`;

export function eurlexUrl(celex: string): string {
  return `https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:${celex}`;
}

/**
 * Candidates from SPARQL results. A "consolidates" row counts only when it is
 * a consolidated version OF the watched act (CELEX 0yyyyXnnnn-date); Cellar
 * also links the consolidated versions of other acts that the watched act
 * amended. Rows already in the library (`knownCelex`) are skipped, and so is
 * a consolidated version older than one already in the library, and the
 * initial consolidated version dated on the act's own publication date (it
 * restates the Official Journal text).
 */
export function cellarCandidates(body: unknown, watched: WatchedAct[], ctx: Pick<AdapterContext, "now" | "knownCelex">, contentHash: string): { candidates: MonitoringCandidate[]; skipped: number } {
  const rows = ((body as { results?: { bindings?: Binding[] } }).results?.bindings ?? []).map((b) => ({
    watched: b.watched?.value ?? "",
    celex: b.celex?.value ?? "",
    date: (b.date?.value ?? "").slice(0, 10),
    rel: b.rel?.value ?? "",
    title: oneLine(b.title?.value ?? ""),
  }));
  const bySource = new Map(watched.map((w) => [w.celex, w]));
  /** The newest consolidated version of each watched act already in the library (its date as YYYYMMDD). */
  const newestKnown = (w: WatchedAct) =>
    [...ctx.knownCelex]
      .filter((c) => c.startsWith(consolidatedPrefix(w.celex)))
      .map((c) => c.slice(-8))
      .sort()
      .at(-1) ?? "";
  const out = new Map<string, MonitoringCandidate>();
  let skipped = 0;
  for (const r of rows) {
    const w = bySource.get(r.watched);
    if (!w || !r.celex || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) continue;
    const isConsolidated = r.rel === "consolidates";
    if (isConsolidated && !r.celex.startsWith(consolidatedPrefix(w.celex))) continue;
    if (r.rel !== "amends" && !isConsolidated) continue;
    const initial = isConsolidated && Boolean(w.publicationDate) && r.date <= (w.publicationDate ?? "");
    if (ctx.knownCelex.has(r.celex) || initial || (isConsolidated && r.celex.slice(-8) < newestKnown(w))) {
      skipped++;
      continue;
    }
    const key = `celex:${r.celex}`;
    if (out.has(key)) continue;
    const title = isConsolidated ? `Consolidated text of ${w.title} as of ${r.date} (CELEX ${r.celex})` : r.title || `Act ${r.celex} amending ${w.title}`;
    out.set(key, {
      adapter: "eu-cellar",
      candidateKey: key,
      kind: "newer_version",
      jurisdiction: "EU",
      title,
      eventType: isConsolidated ? "publication" : "adoption",
      eventDate: r.date,
      url: eurlexUrl(r.celex),
      relatedSourceId: w.sourceId,
      retrievedAt: ctx.now().toISOString(),
      contentHash,
      evidenceExcerpt: evidenceOf([
        ["cellar relation", isConsolidated ? `${r.celex} act_consolidated_consolidates_resource_legal ${r.watched}` : `${r.celex} resource_legal_amends_resource_legal ${r.watched}`],
        ["work_date_document", r.date],
        ["expression_title (ENG)", r.title],
      ]),
    });
  }
  return { candidates: [...out.values()], skipped };
}

export const cellarAdapter: MonitoringAdapter = {
  id: "eu-cellar",
  label: "EU Publications Office (Cellar SPARQL watch-list)",
  jurisdiction: "EU",
  endpoint: CELLAR_SPARQL,
  scope: "Amending acts and new consolidated versions of every EU act in the library that has a CELEX fetch recipe, dated up to a year before the last run.",
  async poll(ctx): Promise<AdapterResult> {
    const res: AdapterResult = { candidates: [], requests: [], problems: [], notes: [] };
    const watched = ctx.watched.filter((w) => ACT_CELEX.test(w.celex));
    if (!watched.length) {
      res.notes.push("no EU act with a CELEX recipe in the library to watch");
      return res;
    }
    let skipped = 0;
    for (let i = 0; i < watched.length; i += BATCH) {
      const batch = watched.slice(i, i + BATCH);
      const url = cellarUrl(
        batch.map((w) => w.celex),
        ctx.since,
      );
      const f = await fetchChecked(ctx.http, url, { headers: { Accept: "application/sparql-results+json" } });
      res.requests.push(f.request);
      if (!f.ok) {
        res.problems.push(`Cellar SPARQL (${batch.map((w) => w.celex).join(", ")}): ${f.problem}`);
        continue;
      }
      const got = cellarCandidates(parseJsonOf(f.text, CELLAR_SPARQL), batch, ctx, f.hash);
      res.candidates.push(...got.candidates);
      skipped += got.skipped;
    }
    res.notes.push(`watched ${watched.length} act(s): ${watched.map((w) => w.celex).join(", ")}`);
    if (skipped) res.notes.push(`${skipped} related act(s) or version(s) are already in the library`);
    return res;
  },
};
