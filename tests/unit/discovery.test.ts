import fs from "node:fs";
import { eq } from "drizzle-orm";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as s from "@/lib/db/schema";
import { seedReferenceData } from "@/lib/db/seed";
import { cellarAdapter, cellarCandidates, cellarUrl } from "@/lib/monitoring/adapters/eu-cellar";
import { FR_MAX_PAGES, federalRegisterAdapter, frSearchUrl } from "@/lib/monitoring/adapters/federal-register";
import { RG_MAX_DAYS, resmiGazeteAdapter, rgDays, rgDayUrl } from "@/lib/monitoring/adapters/tr-resmi-gazete";
import { GOVUK_MAX_PAGES, govukAdapter, govukSearchUrl } from "@/lib/monitoring/adapters/uk-govuk";
import { discover, discoveryReportMarkdown } from "@/lib/monitoring/discover";
import type { AdapterContext } from "@/lib/monitoring/types";
import { acceptCandidate, celexWatchList, dismissCandidate, getCandidate, lastDiscoveryRun, listCandidates, setLastDiscoveryRun } from "@/lib/services/monitoring";
import { sourceFreshness } from "@/lib/services/source-checks";
import { sha256 } from "@/lib/sources/normalise";
import { parseArgs } from "@/scripts/discover";
import { memoryDb } from "./helpers";
import { fakeHttp, fixture, type Route } from "./source-fixtures";

const MON = path.join(process.cwd(), "tests", "fixtures", "monitoring");
const mon = (name: string) => fs.readFileSync(path.join(MON, name));
const json = (name: string): Route => ({ body: mon(name), contentType: "application/json" });
const html1254 = (name: string): Route => ({ body: mon(name), contentType: "text/html; charset=windows-1254" });

const at = (iso: string) => () => new Date(iso);
const AI_ACT = { sourceId: "eu-ai-act-2024-1689", celex: "32024R1689", title: "Regulation (EU) 2024/1689 (AI Act)", publicationDate: "2024-07-12" };

function ctx(over: Partial<AdapterContext> & Pick<AdapterContext, "http">): AdapterContext {
  return { since: "2026-10-18", today: "2026-11-17", now: at("2026-11-17T09:00:00Z"), knownCelex: new Set(), watched: [], ...over };
}

describe("discovery adapters on recorded responses", () => {
  it("Federal Register: queues documents about AI on their face, skips full-text-only mentions, and keeps verbatim evidence", async () => {
    const body = mon("federal-register-search-trimmed.json");
    const http = fakeHttp({ [frSearchUrl("2026-10-18")]: json("federal-register-search-trimmed.json") });
    const r = await federalRegisterAdapter.poll(ctx({ http }));
    expect(r.problems).toEqual([]);
    expect(r.candidates.map((c) => c.candidateKey).sort()).toEqual(["fr:2026-21447", "fr:2026-22593", "fr:2026-22615"]);
    expect(r.notes.join(" ")).toMatch(/2 document\(s\) mention AI only in their full text/);
    const proposal = r.candidates.find((c) => c.candidateKey === "fr:2026-22615")!;
    expect(proposal).toMatchObject({ adapter: "us-federal-register", kind: "development", jurisdiction: "US", eventType: "proposal", eventDate: "2026-11-05", relatedSourceId: null });
    expect(proposal.url).toMatch(/^https:\/\/www\.federalregister\.gov\/documents\/2026\/11\/05\/2026-22615\//);
    expect(proposal.contentHash).toBe(sha256(body.toString("utf8")));
    // Evidence is copied from the API response, not composed.
    const doc = (JSON.parse(body.toString("utf8")) as { results: { document_number: string; title: string }[] }).results.find((d) => d.document_number === "2026-22615")!;
    expect(proposal.evidenceExcerpt).toContain(`title: ${doc.title}`);
    expect(proposal.evidenceExcerpt).toContain("publication_date: 2026-11-05");
  });

  it("Federal Register: a block page is a problem, never an empty result", async () => {
    const http = fakeHttp({ [frSearchUrl("2026-10-18")]: { body: fixture("federal-register-request-access.html") } });
    const r = await federalRegisterAdapter.poll(ctx({ http }));
    expect(r.candidates).toEqual([]);
    expect(r.problems[0]).toMatch(/blocked: "Request Access" page/);
  });

  it("GOV.UK: queues AI publications and leaves out notices and items not about AI", async () => {
    const http = fakeHttp({ [govukSearchUrl("2026-10-18")]: json("govuk-search-since-2026-10-18.json") });
    const r = await govukAdapter.poll(ctx({ http }));
    expect(r.problems).toEqual([]);
    const links = r.candidates.map((c) => c.url);
    expect(links).toContain("https://www.gov.uk/government/publications/ai-champions-ai-adoption-plans");
    expect(links).toContain("https://www.gov.uk/government/publications/agentic-ai-and-consumers");
    expect(links.some((l) => l.includes("privacy-notice"))).toBe(false);
    expect(links.some((l) => l.includes("appraisal-methods"))).toBe(false);
    expect(r.candidates.every((c) => c.jurisdiction === "UK" && c.candidateKey === `govuk:${c.url.replace("https://www.gov.uk", "")}`)).toBe(true);
  });

  it("EU Cellar: reports new consolidated versions and amending acts of the watched act only, skipping what the library has", async () => {
    const http = fakeHttp({ [cellarUrl(["32024R1689"], "2024-01-01")]: json("cellar-sparql-since-2024-01-01.json") });
    const r = await cellarAdapter.poll(ctx({ http, since: "2024-01-01", watched: [AI_ACT], knownCelex: new Set(["32024R1689", "32026R1744"]) }));
    expect(r.problems).toEqual([]);
    // The consolidated versions of the acts the AI Act amended (02020L1828-…, 02013R0168-…) are not about the AI Act.
    // The initial consolidated version (12.7.2024, the OJ date) restates the OJ text and is not reported.
    expect(r.candidates.map((c) => c.candidateKey).sort()).toEqual(["celex:02024R1689-20260727"]);
    expect(cellarCandidates(JSON.parse(mon("cellar-sparql-since-2024-01-01.json").toString("utf8")), [{ ...AI_ACT, publicationDate: null }], { now: at("2026-11-17T09:00:00Z"), knownCelex: new Set(["32026R1744"]) }, "h").candidates.map((c) => c.candidateKey)).toContain("celex:02024R1689-20240712");
    const v = r.candidates.find((c) => c.candidateKey === "celex:02024R1689-20260727")!;
    expect(v).toMatchObject({ kind: "newer_version", relatedSourceId: "eu-ai-act-2024-1689", eventDate: "2026-07-27", eventType: "publication", url: "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:02024R1689-20260727" });
    expect(v.evidenceExcerpt).toContain("02024R1689-20260727 act_consolidated_consolidates_resource_legal 32024R1689");

    // With the 27.07.2026 consolidated version in the library, older consolidations are not reported either.
    const known = new Set(["32024R1689", "32026R1744", "02024R1689-20260727"]);
    const again = cellarCandidates(JSON.parse(mon("cellar-sparql-since-2024-01-01.json").toString("utf8")), [AI_ACT], { now: at("2026-11-17T09:00:00Z"), knownCelex: known }, "h");
    expect(again.candidates).toEqual([]);
    // The amending act is reported when the library does not have it.
    const amending = cellarCandidates(JSON.parse(mon("cellar-sparql-since-2024-01-01.json").toString("utf8")), [AI_ACT], { now: at("2026-11-17T09:00:00Z"), knownCelex: new Set(["02024R1689-20260727"]) }, "h");
    expect(amending.candidates.map((c) => c.candidateKey)).toEqual(["celex:32026R1744"]);
    expect(amending.candidates[0]).toMatchObject({ eventType: "adoption", eventDate: "2026-07-08" });
    expect(amending.candidates[0].title).toMatch(/^Regulation \(EU\) 2026\/1744/);
  });

  it("Resmî Gazete: finds a personal-data item in a windows-1254 daily index, and skips days without an issue (404)", async () => {
    const http = fakeHttp({ [rgDayUrl("2026-10-08")]: html1254("resmi-gazete-20261008.htm"), [rgDayUrl("2026-11-17")]: html1254("resmi-gazete-20261117.htm") });
    const r = await resmiGazeteAdapter.poll(ctx({ http, since: "2026-10-07", today: "2026-10-09" }));
    expect(r.problems).toEqual([]);
    expect(r.candidates).toHaveLength(1);
    expect(r.candidates[0]).toMatchObject({ jurisdiction: "TR", eventDate: "2026-10-08", eventType: "publication", url: "https://www.resmigazete.gov.tr/eskiler/2026/10/20261008-6.pdf", candidateKey: "rg:2026/10/20261008-6.pdf" });
    expect(r.candidates[0].title).toBe("Kişisel Verileri Koruma Kurulunun 16/09/2026 Tarihli ve 2026/2035 Sayılı Kararı");
    expect(r.candidates[0].evidenceExcerpt).toMatch(/issue: 8 Ekim 2026 Tarihli ve [0-9]+ Sayılı Resmî Gazete/);
    expect(r.notes.join(" ")).toMatch(/2 without an issue page \(404\)/);

    const none = await resmiGazeteAdapter.poll(ctx({ http, since: "2026-11-17", today: "2026-11-17" }));
    expect(none.candidates).toEqual([]);
    expect(rgDays("2026-01-01", "2026-11-17")).toHaveLength(31);
  });

  it("Resmî Gazete: does not queue item links that resolve off resmigazete.gov.tr", async () => {
    const offHost = '<a href="//other.example/kisisel-veri.pdf">Kisisel Veri Yonetmeligi</a><a href="data:text/plain,x.pdf">Kisisel Veri Teblig</a></body>';
    const body = Buffer.from(mon("resmi-gazete-20261008.htm").toString("latin1").replace(/<\/body>/i, offHost), "latin1");
    const http = fakeHttp({ [rgDayUrl("2026-10-08")]: { body, contentType: "text/html; charset=windows-1254" } });
    const r = await resmiGazeteAdapter.poll(ctx({ http, since: "2026-10-08", today: "2026-10-08" }));
    expect(r.problems).toEqual([]);
    expect(r.candidates.map((c) => c.url)).toEqual(["https://www.resmigazete.gov.tr/eskiler/2026/10/20261008-6.pdf"]);
  });
});

describe("discovery windows: nothing in the window is left unread without a problem", () => {
  /** A stand-in for the Cellar endpoint that applies the query's own date filter to the recorded rows. */
  const cellarEndpoint = () =>
    (async (url: string) => {
      const query = new URL(url).searchParams.get("query") ?? "";
      const from = /\?date >= "(\d{4}-\d{2}-\d{2})"/.exec(query)![1];
      const body = JSON.parse(mon("cellar-sparql-since-2024-01-01.json").toString("utf8")) as { results: { bindings: { date?: { value: string } }[] } };
      body.results.bindings = body.results.bindings.filter((b) => (b.date?.value ?? "").slice(0, 10) >= from);
      return { status: 200, url, contentType: "application/sparql-results+json", body: Buffer.from(JSON.stringify(body)) };
    }) as AdapterContext["http"];

  it("EU Cellar: an amending act dated before the last run but not yet queued is still found", async () => {
    // Regulation (EU) 2026/1744 is dated 2026-07-08; the last run was on 2026-07-10.
    const r = await cellarAdapter.poll(ctx({ http: cellarEndpoint(), since: "2026-07-10", watched: [AI_ACT], knownCelex: new Set(["32024R1689", "02024R1689-20260727"]) }));
    expect(r.problems).toEqual([]);
    expect(r.candidates.map((c) => c.candidateKey)).toContain("celex:32026R1744");
  });

  it("Federal Register: stopping at the page limit reads through the last date read, and the next run continues from it", async () => {
    const first = JSON.parse(mon("federal-register-search-trimmed.json").toString("utf8")) as Record<string, unknown>;
    const pageUrl = (n: number) => `https://www.federalregister.gov/api/v1/documents.json?page=${n}`;
    const page = (n: number): Route => ({ body: JSON.stringify({ ...first, count: 900, next_page_url: pageUrl(n + 1) }), contentType: "application/json" });
    const routes: Record<string, Route> = { [frSearchUrl("2026-10-18")]: page(1) };
    for (let n = 2; n <= FR_MAX_PAGES; n++) routes[pageUrl(n)] = page(n);
    const r = await federalRegisterAdapter.poll(ctx({ http: fakeHttp(routes) }));
    expect(r.requests).toHaveLength(FR_MAX_PAGES);
    expect(r.problems).toEqual([]);
    expect(r.readThrough).toBe("2026-11-06");
    expect(r.notes.join(" ")).toMatch(/stopped after 5 pages of 900 matching documents; read through 2026-11-06, and the next run continues from that date/);

    const db = seeded();
    const run = await discover(db, { http: fakeHttp(routes), adapters: ["us-federal-register"], since: "2026-10-18", now: at("2026-11-17T09:00:00Z") });
    expect(run.adapters[0]).toMatchObject({ complete: false, readThrough: "2026-11-06" });
    expect(lastDiscoveryRun(db, "us-federal-register")).toBe("2026-11-06");
  });

  const govukPage = (total: number, results: unknown[]): Route => ({ body: JSON.stringify({ total, results }), contentType: "application/json" });
  const govukResults = () => (JSON.parse(mon("govuk-search-since-2026-10-18.json").toString("utf8")) as { results: { link: string; public_timestamp: string }[] }).results;

  it("GOV.UK: pages through every result with the start parameter", async () => {
    const all = govukResults();
    const tail = all.map((r) => ({ ...r, link: `${r.link}-later` }));
    const http = fakeHttp({ [govukSearchUrl("2026-10-18")]: govukPage(all.length * 2, all), [govukSearchUrl("2026-10-18", all.length)]: govukPage(all.length * 2, tail) });
    const r = await govukAdapter.poll(ctx({ http }));
    expect(r.problems).toEqual([]);
    expect(r.readThrough).toBeUndefined();
    expect(http.calls).toHaveLength(2);
    expect(r.candidates.some((c) => c.url.endsWith("/agentic-ai-and-consumers-later"))).toBe(true);
  });

  it("GOV.UK: stopping at the page limit reads through the last date read; a page that comes back empty early is a problem", async () => {
    const all = [...govukResults()].reverse();
    const routes: Record<string, Route> = {};
    for (let n = 0; n < GOVUK_MAX_PAGES; n++) routes[govukSearchUrl("2026-10-18", n * all.length)] = govukPage(100_000, all);
    const r = await govukAdapter.poll(ctx({ http: fakeHttp(routes) }));
    expect(r.requests).toHaveLength(GOVUK_MAX_PAGES);
    expect(r.problems).toEqual([]);
    expect(r.readThrough).toBe("2026-11-16");
    expect(r.notes.join(" ")).toMatch(new RegExp(`100000 results match and the oldest ${GOVUK_MAX_PAGES * all.length} were read, through 2026-11-16; the next run continues from that date`));

    const db = seeded();
    const run = await discover(db, { http: fakeHttp(routes), adapters: ["uk-govuk"], since: "2026-10-18", now: at("2026-11-17T09:00:00Z") });
    expect(run.adapters[0]).toMatchObject({ complete: false, readThrough: "2026-11-16" });
    expect(lastDiscoveryRun(db, "uk-govuk")).toBe("2026-11-16");

    const shortRoutes = { [govukSearchUrl("2026-10-18")]: govukPage(all.length + 5, all), [govukSearchUrl("2026-10-18", all.length)]: govukPage(all.length + 5, []) };
    const short = await govukAdapter.poll(ctx({ http: fakeHttp(shortRoutes) }));
    expect(short.problems.join(" ")).toMatch(/only 8 were returned/);
    expect(short.readThrough).toBeUndefined();
    const db2 = seeded();
    await discover(db2, { http: fakeHttp(shortRoutes), adapters: ["uk-govuk"], since: "2026-10-18", now: at("2026-11-17T09:00:00Z") });
    expect(lastDiscoveryRun(db2, "uk-govuk")).toBeNull();
  });

  it("Resmî Gazete: a window longer than the day limit drains over successive runs, oldest first, and nothing in it is skipped", async () => {
    const later = Buffer.from(mon("resmi-gazete-20261008.htm").toString("latin1").replace("20261008-6.pdf", "20261110-6.pdf"), "latin1");
    const routes: Record<string, Route> = {
      [rgDayUrl("2026-10-08")]: html1254("resmi-gazete-20261008.htm"),
      [rgDayUrl("2026-11-10")]: { body: later, contentType: "text/html; charset=windows-1254" },
    };
    const db = seeded();
    setLastDiscoveryRun(db, "tr-resmi-gazete", "2026-10-01");

    const first = await discover(db, { http: fakeHttp(routes), adapters: ["tr-resmi-gazete"], now: at("2026-11-17T09:00:00Z") });
    expect(first.adapters[0]).toMatchObject({ since: "2026-10-01", complete: false, readThrough: "2026-10-31", problems: [] });
    expect(first.adapters[0].requests).toHaveLength(RG_MAX_DAYS);
    expect(first.queued.map((c) => c.candidateKey)).toEqual(["rg:2026/10/20261008-6.pdf"]);
    expect(lastDiscoveryRun(db, "tr-resmi-gazete")).toBe("2026-10-31");

    const second = await discover(db, { http: fakeHttp(routes), adapters: ["tr-resmi-gazete"], now: at("2026-11-17T10:00:00Z") });
    expect(second.adapters[0]).toMatchObject({ since: "2026-10-31", complete: true, readThrough: null });
    expect(second.queued.map((c) => c.candidateKey)).toEqual(["rg:2026/11/20261110-6.pdf"]);
    expect(lastDiscoveryRun(db, "tr-resmi-gazete")).toBe("2026-11-17");
  });

  it("an impossible --since date is rejected before any adapter runs, so no cursor moves", async () => {
    const db = seeded();
    setLastDiscoveryRun(db, "tr-resmi-gazete", "2026-09-30");
    for (const since of ["2026-13-45", "2026-02-30", "2026-00-10"]) {
      await expect(discover(db, { http: fakeHttp({}), adapters: ["tr-resmi-gazete"], since, now: at("2026-11-17T09:00:00Z") })).rejects.toThrow(/--since must be a date/);
      expect(() => parseArgs(["--since", since])).toThrow(/--since must be a date/);
    }
    expect(lastDiscoveryRun(db, "tr-resmi-gazete")).toBe("2026-09-30");
    expect(parseArgs(["--since", "2028-02-29"]).since).toBe("2028-02-29");
  });
});

/** Fixture routes for every adapter as discover() calls them for a seeded database on 2026-11-17, looking back to 2026-10-18. */
function allRoutes(db: ReturnType<typeof memoryDb>): Record<string, Route> {
  const { watched } = celexWatchList(db);
  const routes: Record<string, Route> = {
    [frSearchUrl("2026-10-18")]: json("federal-register-search-trimmed.json"),
    [govukSearchUrl("2026-10-18")]: json("govuk-search-since-2026-10-18.json"),
    [cellarUrl(watched.map((w) => w.celex), "2026-10-18")]: json("cellar-sparql-since-2024-01-01.json"),
    [rgDayUrl("2026-11-17")]: html1254("resmi-gazete-20261117.htm"),
  };
  // Every other Resmî Gazete day answers like the real site for a day with an empty index.
  for (const d of rgDays("2026-10-18", "2026-11-17")) routes[rgDayUrl(d)] ??= html1254("resmi-gazete-20261117.htm");
  return routes;
}

function seeded() {
  const db = memoryDb();
  seedReferenceData(db);
  return db;
}

const snapshot = (db: ReturnType<typeof memoryDb>) => ({
  developments: db.select().from(s.regulatoryDevelopments).all(),
  sources: db.select().from(s.sources).all(),
  verifications: db.select().from(s.sourceVerifications).all(),
  provisions: db.select().from(s.sourceProvisions).all(),
});

describe("discovery run", () => {
  it("queues candidates and never inserts or changes a development, a source or a verification", async () => {
    const db = seeded();
    const before = snapshot(db);
    const http = fakeHttp(allRoutes(db));
    const run = await discover(db, { http, since: "2026-10-18", now: at("2026-11-17T09:00:00Z") });
    expect(run.adapters.map((a) => [a.id, a.complete])).toEqual([
      ["eu-cellar", true],
      ["us-federal-register", true],
      ["uk-govuk", true],
      ["tr-resmi-gazete", true],
    ]);
    expect(run.queued.length).toBeGreaterThanOrEqual(7);
    expect(listCandidates(db, { status: "open" })).toHaveLength(run.queued.length);
    expect(snapshot(db)).toEqual(before);
    expect(lastDiscoveryRun(db, "us-federal-register")).toBe("2026-11-17");
    expect(discoveryReportMarkdown(run)).toMatch(/Nothing was added to the developments or the library/);

    // A second run queues nothing twice.
    const second = await discover(db, { http: fakeHttp(allRoutes(db)), since: "2026-10-18", now: at("2026-11-18T09:00:00Z") });
    expect(second.queued).toEqual([]);
    expect(second.adapters.find((a) => a.id === "us-federal-register")!.alreadyKnown).toBe(3);
    expect(snapshot(db)).toEqual(before);
  });

  it("does not advance an adapter's last-run date when a request was blocked", async () => {
    const db = seeded();
    const routes = allRoutes(db);
    routes[frSearchUrl("2026-10-18")] = { body: fixture("federal-register-request-access.html") };
    const run = await discover(db, { http: fakeHttp(routes), adapters: ["us-federal-register"], since: "2026-10-18", now: at("2026-11-17T09:00:00Z") });
    expect(run.adapters).toHaveLength(1);
    expect(run.adapters[0]).toMatchObject({ complete: false, found: 0 });
    expect(lastDiscoveryRun(db, "us-federal-register")).toBeNull();
  });

  it("accepting creates one UNVERIFIED development; dismissing records the reason; neither can happen twice", async () => {
    const db = seeded();
    await discover(db, { http: fakeHttp(allRoutes(db)), since: "2026-10-18", now: at("2026-11-17T09:00:00Z") });
    const open = listCandidates(db, { status: "open" });
    const fr = open.find((c) => c.candidateKey === "fr:2026-22615")!;
    const devsBefore = db.select().from(s.regulatoryDevelopments).all().length;
    expect(() => acceptCandidate(db, fr.id, { title: fr.title, eventType: "proposal", eventDate: fr.eventDate, decidedBy: "" })).toThrow(/Record who decided/);
    const { development, candidate } = acceptCandidate(db, fr.id, { title: fr.title, eventType: "proposal", eventDate: fr.eventDate, sourceId: "", decidedBy: "Test Owner" });
    expect(development).toMatchObject({ verificationStatus: "UNVERIFIED", origin: "monitor", jurisdiction: "US", url: fr.url, sourceId: null, eventType: "proposal" });
    expect(candidate).toMatchObject({ status: "accepted", developmentId: development.id, resolvedBy: "Test Owner" });
    expect(db.select().from(s.regulatoryDevelopments).all()).toHaveLength(devsBefore + 1);
    expect(() => acceptCandidate(db, fr.id, { title: fr.title, eventType: "proposal", eventDate: fr.eventDate, decidedBy: "Test Owner" })).toThrow(/already accepted/);

    const uk = open.find((c) => c.adapter === "uk-govuk")!;
    expect(() => dismissCandidate(db, uk.id, { reason: "no", decidedBy: "Test Owner" })).toThrow(/reason/);
    expect(dismissCandidate(db, uk.id, { reason: "Economic study, not regulation.", decidedBy: "Test Owner" })).toMatchObject({ status: "dismissed", resolution: "Economic study, not regulation." });
    expect(db.select().from(s.regulatoryDevelopments).all()).toHaveLength(devsBefore + 1);
    expect(getCandidate(db, uk.id)!.developmentId).toBeNull();
  });

  it("an open newer-version candidate flags its library record until it is decided", async () => {
    const db = seeded();
    // As in a database seeded before the consolidated version was added to the library.
    db.delete(s.sources).where(eq(s.sources.id, "eu-ai-act-consolidated")).run();
    const { watched, knownCelex } = celexWatchList(db);
    expect(watched.map((w) => w.celex)).toContain("32024R1689");
    expect(knownCelex.has("02024R1689-20260727")).toBe(false);
    const http = fakeHttp({ [cellarUrl(watched.map((w) => w.celex), "2024-01-01")]: json("cellar-sparql-since-2024-01-01.json") });
    await discover(db, { http, adapters: ["eu-cellar"], since: "2024-01-01", now: at("2026-11-17T09:00:00Z") });
    const newer = listCandidates(db, { status: "open" }).filter((c) => c.relatedSourceId === "eu-ai-act-2024-1689");
    expect(newer.length).toBeGreaterThan(0);
    expect(newer.every((c) => !knownCelex.has(c.candidateKey.replace("celex:", "")))).toBe(true);
    const kinds = () => sourceFreshness(db, "eu-ai-act-2024-1689", "2026-11-17")!.warnings.map((w) => w.kind);
    expect(kinds()).toContain("newer_version_available");
    for (const c of newer) dismissCandidate(db, c.id, { reason: "Checked: already reflected in the library.", decidedBy: "Test Owner" });
    expect(kinds()).not.toContain("newer_version_available");
  });
});
