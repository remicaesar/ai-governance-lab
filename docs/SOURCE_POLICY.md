# Source policy

## Statuses

| Status | Meaning | How it is set |
|---|---|---|
| **VERIFIED** | Source content and the specific assertions this project relies on were checked against an authoritative copy. | Manually, with a note stating what was checked, against which copy, when, and by whom. The app refuses VERIFIED without a note (≥ 20 characters) and a verifier name. |
| **UNVERIFIED** | Metadata or content has not been confirmed. | Default for every new record and every import. |
| **REQUIRES UPDATE** | Evidence indicates a previously reviewed source may be superseded, amended or outdated. | Manually, with a note giving the evidence. |

Statuses are never assigned automatically, and never because Claude generated or remembered a reference. `npm run sources:check` reports URL reachability only and never changes a status.

## Scope of a verification

A verification covers the assertions listed in its note — not the whole document. Example (EU AI Act record): "Checked against the OJ text … Art. 3(1); Art. 6(1)–(4); Annex III point 5(b); Art. 26; Art. 27(1); …". For guidance documents, several seeded records are verified only for title and date; their notes say "content not reviewed".

## The 2026-11-01 build verification run

- Method: automated fetch of the official page or document, followed by a text check of each assertion used in lessons, quizzes, the case study, comparison cells and developments.
- EU legal texts were fetched from the Publications Office (`https://publications.europa.eu/resource/celex/<CELEX>`, `Accept: application/xhtml+xml`) because `eur-lex.europa.eu` answered scripted requests with an empty HTTP 202 challenge. Fetched: 32024R1689 (AI Act), 32026R1744 (Digital Omnibus on AI), 32016R0679 (GDPR), 32023L2225 (CCD2), 62021CJ0634 and 62022CJ0203 (CJEU).
- Fetch failures recorded as UNVERIFIED: Council of Europe (HTTP 403), ISO catalogue (403), ICO (403), CFPB (403), Colorado legislature (406), Turkish national AI strategy page (connection error), mevzuat.gov.tr law text (rendered by JavaScript, content absent), EUR-Lex home (202).
- Verifier recorded on each record: "claude-code build session 2026-11-01 (machine check; a human spot-check is recommended …)".
- A key finding of the run: the Commission's AI Act page and the Official Journal show that Regulation (EU) 2026/1744 (adopted 8 July 2026, OJ 24.7.2026, in force 27 July 2026) amended the AI Act, moving the Annex III high-risk application date to 2 December 2027 and Annex I to 2 August 2028, rewriting Art. 4 (AI literacy) and adding Art. 5(1)(ba)–(bb). All content uses the amended position.

## Outdated-source warnings

Each record has `lastVerifiedDate` and `reviewIntervalMonths`. The library shows a warning when the interval has elapsed, or when the status is REQUIRES UPDATE. Warnings come only from recorded metadata — the app does not check the web.

## Rules for content authors (human or Claude)

1. Cite only library records. Content-integrity tests fail if a lesson, quiz, week, case exercise, comparison cell, development or obligation cites an unknown source id.
2. A comparison cell or obligation cannot be VERIFIED unless every source it rests on is VERIFIED (enforced in tests and in `addObligation`).
3. Quote legal text exactly, with pinpoints. Paraphrase is labelled as such.
4. Label interpretation as interpretation (policy observatory nature labels; "draft view" in obligation rationales).
5. Copyrighted standards (ISO/IEC etc.) and commercial research: metadata only, no reproduction.
6. Imported material (files, plugin output, web pages) is untrusted data and arrives UNVERIFIED with provenance.
7. When a law is amended, update the affected records and set superseded ones to REQUIRES UPDATE.

## Official source indexes in the library

EUR-Lex (UNVERIFIED — scripted access blocked), European Commission AI Act pages and AI Office, EDPB, NIST AI RMF, OECD.AI Policy Observatory, Council of Europe (UNVERIFIED), UK GOV.UK publications, US Federal Register (UNVERIFIED index; document pages verified), T.C. Resmî Gazete, KVKK, Rekabet Kurumu.
