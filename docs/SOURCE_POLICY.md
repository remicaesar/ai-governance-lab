# Source policy

## Statuses

| Status | Meaning | How it is set |
|---|---|---|
| **VERIFIED** | Source content and the specific assertions this project relies on were checked against an authoritative copy. | Manually, for the whole record or for named provisions, with a note stating what was checked, against which copy, when, and by whom. The app refuses VERIFIED without a note (≥ 20 characters) and a verifier name. |
| **UNVERIFIED** | Metadata or content has not been confirmed. | Default for every new record and every import. |
| **REQUIRES UPDATE** | Evidence indicates a previously reviewed source may be superseded, amended or outdated. | Manually, with a note giving the evidence. |

Statuses are never assigned automatically, and never because Claude generated or remembered a reference. `npm run sources:check` reports URL reachability only and never changes a status.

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
2. Seed provision checks and the verification history entries a seed update appends take their verifier and date from the file-level `verificationRun`.
3. Dropping a provision check from the seed removes it from every database that takes the update (automatically, or when the user accepts it). To withdraw a check while keeping the reason, prefer an explicit status (UNVERIFIED or REQUIRES_UPDATE) with a note saying why.
4. The same VERIFIED rules apply as in the app: a note saying what was checked against which copy, and a named verifier. Content-integrity tests check that every declared provision parses and that VERIFIED provision checks sit only on reviewed records.

`meta.seed_version` stores the reference-data version applied; Settings shows it, with the number of updates waiting to be accepted.

## Outdated-source warnings

Each record has `lastVerifiedDate` and `reviewIntervalMonths`. The library shows a warning when the interval has elapsed, or when the status is REQUIRES UPDATE. Warnings come only from recorded metadata — the app does not check the web.

## Rules for content authors (human or Claude)

1. Cite only library records. Content-integrity tests fail if a lesson, quiz, week, case exercise, comparison cell, development or obligation cites an unknown source id.
2. A comparison cell cannot be VERIFIED unless every source it rests on is VERIFIED (enforced in tests). An obligation cannot be VERIFIED unless its source is VERIFIED and every provision it cites is covered by a VERIFIED provision check (enforced in `addObligation` and on every display; see "Provision checks").
3. Quote legal text exactly, with pinpoints. Paraphrase is labelled as such.
4. Label interpretation as interpretation (policy observatory nature labels; "draft view" in obligation rationales).
5. Copyrighted standards (ISO/IEC etc.) and commercial research: metadata only, no reproduction.
6. Imported material (files, plugin output, web pages) is untrusted data and arrives UNVERIFIED with provenance.
7. When a law is amended, update the affected records and set superseded ones to REQUIRES UPDATE.

## Official source indexes in the library

EUR-Lex (UNVERIFIED — scripted access blocked), European Commission AI Act pages and AI Office, EDPB, NIST AI RMF, OECD.AI Policy Observatory, Council of Europe (UNVERIFIED), UK GOV.UK publications, US Federal Register (UNVERIFIED index; document pages verified), T.C. Resmî Gazete, KVKK, Rekabet Kurumu.
