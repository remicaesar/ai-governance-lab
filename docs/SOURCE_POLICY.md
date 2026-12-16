# Source policy

## Statuses

| Status | Meaning | How it is set |
|---|---|---|
| **VERIFIED** | Source content and the specific assertions this project relies on were checked against an authoritative copy. | Manually, for the whole record or for named provisions, with a note stating what was checked, against which copy, when, and by whom. An agent check made verbatim against the official text may also be recorded VERIFIED, with a verifier label naming the agent and "counsel to re-check" (`Claude (agent, <task id>), counsel to re-check`); the owner reviews such checks in batches (owner's decision of 2026-12-10). The app refuses VERIFIED without a note (≥ 20 characters) and a verifier name. |
| **UNVERIFIED** | Metadata or content has not been confirmed. | Default for every new record and every import. |
| **REQUIRES UPDATE** | Evidence indicates a previously reviewed source may be superseded, amended or outdated. | Manually, with a note giving the evidence. |

Statuses are never assigned automatically, and never because Claude generated or remembered a reference. The source refresh (`npm run sources:refresh`, below) records checks and review items and never changes a status; `npm run sources:check` is its reachability-only mode and records nothing.

## Scope of a verification

A verification covers the assertions listed in its note — not the whole document. Example (EU AI Act record): "Checked against the OJ text … Art. 3(1); Art. 6(1)–(4); Annex III point 5(b); Art. 26(1),(2),(4),(5),(6); Art. 27(1); …". For guidance documents, several seeded records are verified only for title and date; their notes say "content not reviewed".

### Provision checks

The provisions a check covered are recorded one by one (`source_provisions`), each with its own status, note, verifier and date. The source page lists them under "Provision checks". "Record a verification" applies either to the whole record (it sets the record's status; any provisions named get the same status) or to the named provisions only (the record's status is unchanged).

An obligation's legal basis is VERIFIED only when:

1. its source record is VERIFIED; and
2. every provision the obligation cites falls under a VERIFIED provision check on that record.

"Falls under" works on whole components: a check of `Art. 26` covers `Art. 26(1)` and `Art. 26(1)(a)`; a check of `Art. 26(1)` does not cover `Art. 26` as a whole, and nothing about `Art. 2` covers `Art. 26`. A cited provision takes the lowest status among every check that covers it, broader ones included, and a weaker check on a part (for example `Art. 26(3)` marked REQUIRES UPDATE) lowers a citation of the whole article. So a REQUIRES UPDATE check on `Art. 26` lowers a citation of `Art. 26(1)` even when `Art. 26(1)` has its own VERIFIED check: a narrower check cannot lift a weaker check recorded on its parent — re-record the parent instead. A citation is split into its references first: `GDPR Art. 22(1)-(3); CJEU C-634/21` is `GDPR Art. 22(1)`, `GDPR Art. 22(2)` and `GDPR Art. 22(3)`. An instrument designation immediately before a reference (`GDPR`, `AI Act`, `Reg. (EU) 2026/1744`, `Directive (EU) 2023/2225`) is part of that reference: it is covered by a check carrying the same instrument (case, spacing and Reg./Regulation are normalised; GDPR is Regulation (EU) 2016/679 and AI Act is Regulation (EU) 2024/1689), or by an unqualified check only when it names the record's own instrument — the numbered designation the record's title starts with (`Regulation (EU) 2016/679 …`; a title starting with a short name such as "AI Act — …" does not make the record that instrument). So `AI Act Art. 4` cited on the Regulation (EU) 2026/1744 record is not covered by that record's own `Art. 4` check. Other names (`CJEU C-634/21`) are ignored. Text with no recognisable reference is compared as a whole, so only an identical check covers it. When the parser cannot expand a range it keeps the parent, which only a broader check covers — it errs towards UNVERIFIED.

When an obligation is added asking for VERIFIED and the cited provision is not verified, it is stored UNVERIFIED and the confirmation names the provision. Afterwards the basis shown in the matrix, the gap analysis and reports is the lower of the stored status and what the source supports *today*, so downgrading a source (or marking a provision REQUIRES UPDATE) lowers every obligation resting on it at once. Order: VERIFIED > UNVERIFIED > REQUIRES UPDATE.

The seeded provision checks were taken from the 2026-11-01 verification notes: only provisions a note names as checked are VERIFIED. Provisions the notes call "listed for orientation" or "content not reviewed" are recorded as UNVERIFIED checks, and provisions a later amendment replaced (AI Act Art. 4 and Art. 113, amended by Regulation (EU) 2026/1744) are recorded as REQUIRES UPDATE on the AI Act record; the amending provisions are verified on the Regulation (EU) 2026/1744 record.

### Verification history

Every decision is appended to the record's verification history (`source_verifications`: status, scope, provisions, note, verifier, method, date); nothing is overwritten. The latest whole-record decision is the record's status. Methods: *manual* (a named person), *agent* (an agent acting as Research Source Verifier; the verifier is recorded as `Claude (agent, <task>), counsel to re-check`), *build-session* (the 2026-11-01 machine check), *migrated* (a decision that existed before history was kept, carried over unchanged).

Metadata edits (title, URL, legal status, dates, provisions, subjects, interval, jurisdiction and sub-jurisdiction, type) are recorded in the record history with before and after values. Editing never changes the verification status.

## The 2026-11-01 build verification run

- Method: automated fetch of the official page or document, followed by a text check of each assertion used in lessons, quizzes, the case study, comparison cells and developments.
- EU legal texts were fetched from the Publications Office (`https://publications.europa.eu/resource/celex/<CELEX>`, `Accept: application/xhtml+xml`) because `eur-lex.europa.eu` answered scripted requests with an empty HTTP 202 challenge. Fetched: 32024R1689 (AI Act), 32026R1744 (Digital Omnibus on AI), 32016R0679 (GDPR), 32023L2225 (CCD2), 62021CJ0634 and 62022CJ0203 (CJEU).
- Fetch failures recorded as UNVERIFIED: Council of Europe (HTTP 403), ISO catalogue (403), ICO (403), CFPB (403), Colorado legislature (406), Turkish national AI strategy page (connection error), mevzuat.gov.tr law text (rendered by JavaScript, content absent), EUR-Lex home (202).
- Verifier recorded on each record: "claude-code build session 2026-11-01 (machine check; a human spot-check is recommended …)".
- A key finding of the run: the Commission's AI Act page and the Official Journal show that Regulation (EU) 2026/1744 (adopted 8 July 2026, OJ 24.7.2026, in force 27 July 2026) amended the AI Act, moving the Annex III high-risk application date to 2 December 2027 and Annex I to 2 August 2028, rewriting Art. 4 (AI literacy) and adding Art. 5(1)(ba)–(bb). All content uses the amended position.

## Reference data revisions: how seed updates reach existing databases

`data/seed/sources.json`, `data/seed/developments.json` and `data/jurisdictions/comparison.json` are reference data. Each record has a `rev` (default 1). To change a record — a corrected URL, a new provision check, a status change after a recorded check — edit it **and increase its `rev`**. On the next start of any study database:

- a record nobody edited in the app is updated and the update is recorded in its history ("Reference update rev N"); its provision checks become exactly the new revision's set, and checks the revision dropped are listed as removed; a change to the verification decision is also appended to the verification history;
- a record edited in the app is never overwritten: the newer version is listed on **Library → Reference updates** with a field-by-field diff (including the provision checks accepting would remove) and stays listed until it is accepted; accepting takes the reference version, its provision checks included, exactly;
- records added to the seed are inserted (and noted in their history when the database already held reference data);
- user, imported and matter records are never touched; matter copies are refreshed only on request.

Authoring rules for seed changes:

1. Declare provision checks in `verifiedProvisions`: a string is a VERIFIED check (`"Art. 22(1)-(4)"` expands to four checks); an object gives a status and note (`{ "provision": "Art. 35", "status": "UNVERIFIED", "note": "Not re-read." }`).
2. Seed provision checks and the verification history entries a seed update appends take their verifier and date from the file-level `verificationRun`, unless the record carries its own `verification` (`{ "verifier", "date", "method" }`, used for a later check of some records, such as an agent run) or a provision entry its own `verifiedBy` and `date`. An agent verifier is written `Claude (agent, <task id>), counsel to re-check`, with method `agent`; its note names the date, the copy read and the provisions checked, or says what the record is relied on for ("Relied on for title, date and status only"). Content-integrity tests enforce this.
3. Dropping a provision check from the seed removes it from every database that takes the update (automatically, or when the user accepts it). To withdraw a check while keeping the reason, prefer an explicit status (UNVERIFIED or REQUIRES_UPDATE) with a note saying why.
4. The same VERIFIED rules apply as in the app: a note saying what was checked against which copy, and a named verifier. Content-integrity tests check that every declared provision parses and that VERIFIED provision checks sit only on reviewed records.
5. A revision that changes a record's `legalStatus` from the revision last applied, while both revisions are VERIFIED, is refused (a legal status edited in the app is the owner's and never counts as the revision's change, nor blocks later revisions), on start and on acceptance (Reference updates lists it as refused, with no Accept button, and Settings counts it apart from the updates awaiting a decision): set a non-VERIFIED status in the same revision (REQUIRES_UPDATE with the evidence), and re-verify in a later revision. A re-verification that keeps VERIFIED does not unblock a new legal status. Known gap: an installation that skips the REQUIRES_UPDATE revision and jumps straight to a re-verified revision with the new legal status compares it with the older VERIFIED revision, so it stays refused there: a refused revision is never recorded as applied, so every later revision that keeps VERIFIED with the new legal status is compared with that older revision and refused too. The refusal clears only when a later revision of the record sets REQUIRES_UPDATE (or restores the legal status last applied). A local edit does not clear it: the owner can enter the new legal status in the app meanwhile, but the refused update stays listed.

`meta.seed_version` stores the reference-data version applied; Settings shows it, with the number of updates waiting to be accepted.

## Source refresh: how sources stay current

`npm run sources:refresh` (`lib/sources/refresh.ts`) is a command-line tool. The app server never fetches anything; the refresh makes HTTP GET requests to official endpoints, with the user agent `ai-governance-lab source check (local)`, only when someone runs it (by hand, by an agent's recurring task, or by the optional launchd job).

The `--due-only` filter allows one UTC calendar day of tolerance before an automatic source's normal due date. This affects selection only; the cadence and manual-source reminder dates stay the same.

eCFR hashes include `meta.latest_amendment_date` and substantive (or removed) `content_versions` entries, excluding `meta.latest_issue_date` and non-substantive republication entries (`substantive: false` when not `removed`): eCFR can republish without amending the watched part. The first check after this normalisation change can differ from an old hash that included those fields; subsequent non-substantive republications alone do not change the hash.

The CLI supplies the missing GlobalSign GCC R46 OV TLS CA 2025 intermediate only for HTTPS requests to `kvkk.gov.tr` and `www.kvkk.gov.tr`. Certificate chain and hostname verification remain enabled, and each redirect selects trust again. No global CA setting is changed. The bundled intermediate (`lib/sources/fetchers/kvkk-ca.ts`) expires on 23 June 2029; when the site's chain changes, obtain its issuer certificate from GlobalSign and verify its fingerprint before replacing the bundle.

### Fetch recipes

Each record has a fetch recipe (`fetch` in `data/seed/sources.json`; editable under "Edit metadata"). It names the stable machine-readable endpoint first, then a fallback:

| Recipe | Target | Endpoint |
|---|---|---|
| `celex` | CELEX number | Publications Office XHTML (`Accept: application/xhtml+xml` **and** `Accept-Language: en`; without the language header it answers 400), then the EUR-Lex HTML page |
| `federal-register` | document number | Federal Register API JSON (stable fields only; `page_views` is excluded) and the document's raw text. Never the HTML page, which serves scripts a "Request Access" page |
| `ecfr` | `title-N/part-N` | eCFR versioner API (amendment dates) |
| `govuk-content` | path | GOV.UK Content API (title, description, body, documents, change history; not `updated_at`) |
| `legislation-gov-uk` | `type/year/number` | legislation.gov.uk `data.xml` (metadata block dropped) |
| `mevzuat-pdf` | `tertip.type.number` | mevzuat.gov.tr PDF text (the HTML page renders its text with JavaScript) |
| `html`, `pdf` | URL (default: the record's URL) | the page's main content, or the PDF's text |
| `metadata-only` | URL | the page title and description only (indexes; never any text) |
| `manual` | — | never fetched: checked by hand (Colorado legislature, Council of Europe, ICO, UNESCO, ISO, EUR-Lex home, Federal Register home, the Turkish Digital Transformation Office) |

A record without a recipe gets one derived from its URL (`pdf` for a `.pdf` URL, else `html`; `manual` without a URL) and is treated as metadata-only. A recipe set in the app is the user's: reference data stops changing it. Recipes in the seed are kept in step on start without a revision bump; a change to an existing recipe is noted in the record history.

**Licence class.** `open` (official texts that may be reused: EU legislation and Commission pages under Decision 2011/833/EU, US federal works, UK Open Government Licence, Turkish legislation texts as published on mevzuat.gov.tr) or `metadata-only` (everything else: scholarship, international organisations, standards, guidance whose reuse terms were not checked). The normalised text, provision excerpts and diffs are cached in `<data>/cache/` only for open-licence records; for the others only hashes are kept. The licence classes in the seed are this project's reading of each publisher's reuse terms (not checked against each publisher's terms page), not legal advice; set a record to metadata-only if in doubt.

### What a check records

Every response passes block-page detection (`lib/sources/blockpage.ts`): an HTTP 401/403/406/407/429/451, an empty 202, or a small page whose title or body is a challenge ("Request Access", "Just a moment", "Request Rejected", "Attention Required", …) is **blocked**, never a reading. Text is normalised (markup stripped, one line per block, whitespace collapsed; page numbers removed from PDFs, by position in the page margins and by line) and hashed with SHA-256. For each **verified** provision check on the record, the provision's excerpt is located (article, annex, section or Turkish *MADDE* heading, then paragraph, point and sub-point; headings quoted inside an amendment are skipped) and hashed; a provision that cannot be located, or only at a wider level, is noted.

Each check is an append-only `source_checks` row: when, origin (refresh, manual, reference), recipe, endpoint, HTTP status, outcome (**ok** for a first reading, **unchanged**, **changed**, **blocked**, **failed**), document hash, per-provision hashes, a diff summary and detail. A reading is compared only with the previous reading from the same endpoint and recipe: when a record is read from a different endpoint than before (for example the EUR-Lex fallback after the Publications Office), the outcome is **ok** with a note that it is a first reading from that endpoint, because two endpoints serve different markup. A run also writes `report.md` and `report.json` under `<data>/reports/sources/<run>/`.

### Review queue

A **changed** check raises a review item (provision changed, when a verified provision's excerpt changed; otherwise content changed); a **blocked** or **failed** check raises a check-failing item unless one is already open. Library → Review queue lists them. Resolving an item records a reason and who resolved it. **Neither a check nor resolving an item changes a status**: to act on a change, read the text and record a verification (or REQUIRES UPDATE).

### Manual checks

Records with the `manual` recipe are never fetched. Open the source, look for a new version or amendment, and use "Record a manual check" on its page (what you found, what you looked at, who checked). A "changed" finding raises a review item.

### Checks shipped with the app

`npm run sources:export-checks` writes `data/seed/source-checks.json`: the newest refresh or manual check of each reference record. Every study database imports an entry on start only if it has no check of that record at or after the entry's time, so a newer local check is never overwritten. Imported checks raise no review items. This is how an agent's refresh run (recurring task R1) reaches the owner's app as "last checked" dates.

### The provision-level corpus

`npm run corpus:build` cuts the verbatim text of selected provisions from the cached text of an open-licence record into `data/corpus/` (`docs/CORPUS.md`). It reads only the cache, from the reading the committed corpus records or a newer successful reading shipped in `data/seed/source-checks.json` whose text differs, refuses text whose hash is not that reading's, and stores no status: a chunk's status is always derived from the Library (`deriveProvisionBasis`) when it is used. The content-integrity tests fail only when a newer successful shipped reading has a different document hash; a newer reading of the same text, or a failed or blocked check, leaves the corpus current. They then fail until the corpus is rebuilt and the changed provisions are re-read. Corpus v2 cuts the GDPR, the CRA and the PLD from the Publications Office's consolidated texts, so that the English corrigenda are in the text; the OJ records stay the ones to cite. A non-EU statute enters the corpus only when its licence is recorded as open and an official copy gives its text verbatim to a fetch recipe; until then its record is metadata-only (Colorado, Korea, China, California and New York, docs/CORPUS.md).

## Discovery: new developments

`npm run sources:discover` (`lib/monitoring/discover.ts`, adapters in `lib/monitoring/adapters/`) looks for documents that are not yet in the app. Like the refresh it is a command-line tool, uses the same user agent, spacing and block-page detection, and the app server never runs it.

| Adapter | Endpoint | What it queues |
|---|---|---|
| `us-federal-register` | Federal Register documents API, term search "artificial intelligence" | documents published since the last run whose **title or abstract** is about AI (full-text-only mentions are skipped and counted) |
| `eu-cellar` | Publications Office Cellar SPARQL endpoint | for every EU act in the library with a CELEX recipe: acts recorded as amending it, and consolidated versions of it, dated up to a year before the last run (an act's document date precedes its publication and indexing) and not already in the library or queued (the initial consolidation, which restates the OJ text, is skipped). Chosen over EUR-Lex listings because EUR-Lex answers scripts with an empty 202 |
| `uk-govuk` | GOV.UK search API, filtered to DSIT, the AI Security Institute and the CMA | AI publications since the last run (statistics, transparency data and notices excluded) |
| `tr-resmi-gazete` | Resmî Gazete daily index pages (windows-1254 HTML), one per day, at most 31 | items whose title mentions *yapay zekâ*, *kişisel veri*, *algoritma* or automated processing |

Each candidate keeps the endpoint response's SHA-256 and a **verbatim evidence excerpt** (the fields of the official response that support its title, date and type), and is queued once (a later run that sees it again does not queue it twice). Adapters read their window oldest first. An adapter whose request failed or was blocked is reported as incomplete and its last-run date is not advanced, so the next run looks back to the same date. An adapter stopped by its read cap (5 Federal Register pages of 100, 10 GOV.UK pages of 100, 31 Resmî Gazete days) reports the date it read through and its last-run date moves to that date, so a backlog drains over successive runs (the boundary day is read again; a candidate already queued is not queued twice). `--since YYYY-MM-DD` sets the look-back date for every adapter in the run; combine it with `--adapters` to move one adapter only. A run writes `report.md` and `report.json` under `<data>/reports/discovery/<run>/`.

**Nothing is inserted automatically.** Under Policy Observatory → Discovery queue a person either **accepts** a candidate, which creates a regulatory development recorded as **UNVERIFIED** (origin "monitor", linked to the official URL and, optionally, a library record; the title, type and date can be corrected first), or **dismisses** it with a reason. Who decided and when is recorded on the candidate. An open "newer version" candidate shows the **Newer version available** warning on the record it concerns. Accepting never verifies anything: verify the source and record it before relying on the development.

## Outdated-source warnings

Warnings are derived on read from the record, its provision checks and its source checks (`lib/sources/freshness.ts`):

| Warning | When |
|---|---|
| Requires update | the status is REQUIRES UPDATE |
| No verification date | a reviewed status without a date |
| Re-verification overdue | `lastVerifiedDate` + `reviewIntervalMonths` has passed |
| Changed since verified | on any one endpoint and recipe, the newest successful check's document hash, or a verified provision's excerpt hash, differs from its baseline on that endpoint |
| Check failing | the last two checks were blocked or failed |
| Check overdue | never checked, or the check cadence has passed: legislation and consolidated texts 7 days; regulator guidance, policy documents and indexes 14; frameworks, standards and judgments 30; scholarship and commentary 180 |
| Manual check due | a manual record never checked, or its cadence (at least 30 days) has passed |
| Newer version available | discovery queued an amending act or a newer consolidated version of the record (eu-cellar) and nobody has accepted or dismissed it yet |

**Baseline.** The app cannot know the text as it stood when a verification was made before any check. The baseline is therefore, for each endpoint and recipe, the first successful check from that endpoint made after the verification was recorded (the time of the newest verification of the record, or of the provision, from `source_verifications`; only the verification date for seed and migrated verifications, which carry no time of their own). Each endpoint's baseline is compared with that endpoint's newest successful check; readings from two endpoints are never compared, and a change seen on one endpoint stays flagged whichever endpoint answers next. Recording a new verification moves every baseline forward. A change between a verification and the first check after it is not detected.

The library lists every warning with a **needs attention** filter (any warning or open review item); the source page adds the check history and diffs; the dashboard has a source-freshness card; an obligation shows **basis may have changed** when a verified provision it cites (or one of its parts) changed since verified.

**The watch list and corpus chunks (M13).** Instruments expected but not yet adopted or published (Commission delegated acts and guidance with a legal deadline, harmonised standards awaiting citation in the OJ, code-of-practice reviews, state rules in progress) are recorded as regulatory developments marked **pending**. Each names its official source, its next expected date and the provisions it is expected to change or settle. Like every development they are UNVERIFIED until checked, and nothing marks them verified or resolved automatically. A corpus chunk within a provision affected by a pending amendment or delegated act (effect `basis`), or whose text a newer reading of its source changed, is shown to agents as **basis may have changed** (`docs/CORPUS.md`, "Freshness"); a pending standard, guidance or other item that does not change the text (effect `related`) only adds a related-development note. Both are caveats, never a status change.

## Rules for content authors (human or Claude)

1. Cite only library records. Content-integrity tests fail if a lesson, quiz, week, case exercise, comparison cell, development or obligation cites an unknown source id.
2. A comparison cell cannot be VERIFIED unless every source it rests on is VERIFIED (enforced in tests). An obligation cannot be VERIFIED unless its source is VERIFIED and every provision it cites is covered by a VERIFIED provision check (enforced in `addObligation` and on every display; see "Provision checks").
3. Quote legal text exactly, with pinpoints. Paraphrase is labelled as such.
4. Label interpretation as interpretation (policy observatory nature labels; "draft view" in obligation rationales).
5. Copyrighted standards (ISO/IEC etc.) and commercial research: metadata only, no reproduction.
6. Imported material (files, plugin output, web pages) is untrusted data and arrives UNVERIFIED with provenance.
7. When a law is amended, update the affected records and set superseded ones to REQUIRES UPDATE.
8. An agent (Claude) may record a provision check VERIFIED only when it compared the provision verbatim against the official text, with a note saying what was checked against which copy and when, and the verifier label `Claude (agent, <task id>), counsel to re-check`. The owner reviews these checks in batches; a check the owner rejects becomes REQUIRES UPDATE, which flags every lesson that relies on it (owner's decision of 2026-12-10).

## Official source indexes in the library

EUR-Lex (UNVERIFIED — scripted access blocked), European Commission AI Act pages and AI Office, EDPB, NIST AI RMF, OECD.AI Policy Observatory, Council of Europe (UNVERIFIED), UK GOV.UK publications, US Federal Register (UNVERIFIED index; document pages verified), T.C. Resmî Gazete, KVKK, Rekabet Kurumu.
