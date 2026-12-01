# Architecture

## Overview

A single Next.js 16 (App Router) application with local SQLite databases: one study database, plus one file per client matter (`docs/MATTERS.md`). All rendering is server-side and dynamic (`export const dynamic = "force-dynamic"` in the root layout; Cache Components deliberately disabled) because every page reads the database per request.

```
Browser ──HTTP (127.0.0.1)──> Next.js server
                                ├─ Server Components  → lib/services/* → Drizzle → SQLite (<data>/aigl.sqlite,
                                │                       or <data>/matters/<slug>/matter.sqlite for a matter)
                                ├─ Server Actions      (app/actions/*)  → validate (Zod) → lib/services/* → SQLite
                                ├─ Route handlers      (app/api/export/*, app/api/matters/*) → Markdown / Word / JSON / SQLite downloads
                                ├─ Content loaders     (lib/content/*)  → data/curriculum, data/case-studies (files)
                                └─ Repository scanner  (lib/repo-scan, pure) → a local directory, read as text; git (read-only) is the only process started
```

## Stack

| Concern | Choice | Version |
|---|---|---|
| Framework | Next.js (App Router, Turbopack) | 16.4.5 |
| UI | React, Tailwind CSS v4 | 19.3.0, 4.3.x |
| Charts and type | visx (`@visx/group`, `@visx/scale`, `@visx/responsive`, pinned); Inter self-hosted from `@fontsource-variable/inter` (no runtime fetch) | 4.0.0; 5.3.0 |
| Language | TypeScript (strict) | 5.9.x |
| Database | SQLite via better-sqlite3 | better-sqlite3 13.0.3 (SQLite 3.53.4) |
| ORM / migrations | Drizzle ORM / drizzle-kit | 0.45.4 / 0.31.11 |
| Validation | Zod | 4.6.7 |
| Content | Markdown + YAML front matter (gray-matter, react-markdown, remark-gfm) | |
| Word export | docx (pinned, generated in-process) | 9.11.0 |
| PDF text (source refresh CLI only) | unpdf (serverless PDF.js build, pinned) | 2.1.0 |
| Tests | Vitest; Playwright (system Chrome) | 5.0.5; 1.64.1 |

## Data model (lib/db/schema.ts)

- **Library**: `sources` (with an optional sub-jurisdiction such as `US-CO`, reference-revision bookkeeping `seed_rev`/`seed_hash`, and a fetch recipe `fetch_recipe`/`fetch_target`/`licence_class`/`fetch_recipe_origin`), `source_provisions` (the status of each checked provision; its `excerpt_hash` column is no longer written: the change baseline comes from `source_verifications` and `source_checks`), `source_verifications` (append-only verification history), `source_checks` (append-only checks by the source refresh, by hand or carried in from `data/seed/source-checks.json`), `source_review_items` (the review queue), `reference_changes` (append-only history of metadata edits, reference updates and matter snapshot refreshes), `source_annotations`, `citation_records`.
- **Learning**: `lesson_progress`, `quiz_attempts` (answers, per-question results, grading method), `written_work` + `written_work_revisions`, `study_sessions`, `journal_entries`, `competency_self_ratings`.
- **Compliance**: `organizations` (type: fictional / real_client / own_company, example key), `ai_systems` (origin + provenance, EU nexus and basis, agentic fields, plugin record), `system_components`, `system_dependencies`, `classifications` (answers, result, ruleset version), `impact_assessments`, `ia_risks` and `ia_risk_controls` (the impact assessment's risk register), `obligations` (deadline, optional `deadline_key` tying it to a key date, provenance), `controls`, `control_obligations`, `evidence_items` and `evidence_controls` (the evidence register), `remediation_actions`, `obligation_proposals` (decisions on obligation-catalogue proposals: accepted with the obligation created, or rejected with a reason), `audit_log`.
- **Repository assessment** (M11, `docs/REPO_ASSESSMENT.md`): `repo_connections` (local directories; real path), `repo_scans` (mode, commit, branch, dirty flag, files read and skipped, limits hit, scanner version), `repo_findings` (detector and version, category, subject, path and lines, redacted snippet ≤ 200 characters, basis, review status and note, fingerprint, and — M11.2 — the earlier finding a review was carried from), `repo_system_links` (the inventory record a scan was confirmed into, with each field's origin). `ai_systems.origin` gains `repo-scan`.
- **Matters**: `matter_info` — empty in the study database; one row in each matter file.
- **Policy**: `comparison_entries` (nature, source ids, as-of date), `regulatory_developments` (event type, date, origin, seed key); both carry `seed_rev`/`seed_hash` like sources.
- **Research**: `research_projects`, `research_project_sources`, `research_notes`, `research_milestones`, `research_drafts`, `research_feedback`.
- **Artifacts/tools**: `artifact_specs`, `act_article_notes`; `meta` for the reference-data version applied (`seed_version`).

Migrations live in `drizzle/` and run automatically when a database is opened (`lib/db/open.ts`) — the study database and every matter file share one schema. The reference seed (`lib/db/seed.ts`, engine in `lib/services/reference-data.ts`) runs only on the study database: it inserts missing records and, when the shipped reference data has a newer version than `meta.seed_version`, applies newer record revisions to records nobody edited locally (each applied update is recorded in `reference_changes`); a locally edited record is never overwritten and its newer revision waits on `/library/updates`.

An obligation's basis is derived on read (`lib/services/provisions.ts`, parsing in `lib/sources/provisions.ts`): the lower of the status recorded on the obligation and what its source and the provision checks covering each cited provision support today.

## Data locations

`lib/db/data-dir.ts` decides where the user's data lives; nothing there creates or moves files. `<data>` is chosen in this order:

1. `AIGL_DB_PATH` — an explicit study database file (`<data>` is its folder);
2. `AIGL_DATA_DIR` — an explicit data directory;
3. `<repo>/data/local/` — only if `aigl.sqlite` already exists there and has not been relocated (installations from before the app-data directory). It stays in use, with a notice on Settings and the dashboard, until the user runs `npm run data:relocate`;
4. the app-data directory: `~/Library/Application Support/ai-governance-lab` on macOS, `$XDG_DATA_HOME/ai-governance-lab` (default `~/.local/share/ai-governance-lab`) elsewhere.

| What | Where |
|---|---|
| Study database | `<data>/aigl.sqlite` |
| Client matters | `<data>/matters/<slug>/` (`AIGL_MATTERS_DIR` wins) |
| Backups (`npm run backup`, the matter backup button) | `<data>/backups/` (`<repo>/backups/` while the repository folder is in use) |
| Generated reports (`npm run journal:export`) | `<data>/reports/` (`<repo>/progress/learning-journal/` while the repository folder is in use) |
| Source refresh run reports (`npm run sources:refresh`) | `<data>/reports/sources/<run>/` (`<app-data>/reports/sources/` while the repository folder is in use, never inside the checkout) |
| Discovery run reports (`npm run sources:discover`) | `<data>/reports/discovery/<run>/` (`<app-data>/reports/discovery/` while the repository folder is in use, never inside the checkout) |
| Cached open-licence source text, excerpts and diffs | `<data>/cache/sources/<id>/` (`<app-data>/cache/sources/<id>/` while the repository folder is in use, never inside the checkout) |
| Cached GitHub repositories, public and private (`npm run repo:fetch`; deleted with the connection) | `repo-cache/<owner>__<repo>/` beside the workspace's database: `<data>/repo-cache/` for the study database, `<data>/matters/<slug>/repo-cache/` for a matter. Stored on the connection relative to that folder, so it moves with the workspace (`npm run data:relocate` copies it). Inside the checkout (`data/local/…`, git-ignored and excluded from type checking and lint) only while the data still lives in `data/local/` |

`npm run data:relocate` (`scripts/relocate-data.ts`, `lib/services/relocate.ts`) copies the study database and every matter (with each matter's `files/` and the `repo-cache/` folders of cached GitHub repositories) to the app-data directory: a byte copy of a cleanly closed file, or SQLite's online backup while a `-wal` file is present; `PRAGMA integrity_check` on every copy; a printed summary. It refuses to overwrite anything at the destination, never deletes or changes the originals, and writes `RELOCATED.txt` beside the originals so the app switches to the copy. It runs only when the repository database was chosen by default: if `AIGL_DB_PATH`, `AIGL_DATA_DIR` or `AIGL_MATTERS_DIR` is set, in the shell or in the checkout's `.env` files (read with `@next/env`, as Next reads them), it refuses and asks for the variable to be removed first, since the variable would keep winning after the copy. Once relocated, Settings and the dashboard note that the old folder remains; deleting it is left to the user.

Runtime data paths are excluded from Turbopack's output tracing (`/* turbopackIgnore: true */` on the dynamic file-system calls), so `next build` does not trace the whole project.

## Workspaces

`lib/db/workspace.ts` resolves the database the Compliance Lab uses: pages take `?ws=<key>`, else the active-matter cookie, else the study database; server actions take only the `ws` field the form was rendered with, and refuse writes to closed matters. `lib/services/matters.ts` (`MatterStore`) creates, lists, closes, backs up, exports and deletes matter files. Reports are built once as a document model (`lib/reports/document.ts`) and rendered to Markdown or `.docx` (`lib/reports/render-*.ts`); the report products and their formats are listed in `lib/reports/catalogue.ts`, and their versions (review and issue) are kept by `lib/services/report-issues.ts`.

Obligations and controls carry `organization_id` and a nullable `system_id` (null: organisation-level, applying to every system of the organisation); which obligations a control addresses is the `control_obligations` join table. Migrations run with foreign-key enforcement off and a `foreign_key_check` afterwards (`migrateDatabase` in `lib/db/open.ts`), because the migrator runs inside one transaction where `PRAGMA foreign_keys` is ignored and a table rebuild would otherwise fire `ON DELETE` actions. Organisations, systems, obligations and controls are soft-deleted (`deleted_at`, `deleted_reason`): the list and get functions in `lib/services/compliance.ts` return live records only (a system also disappears while its organisation is deleted), so pages, the gap analysis, reports and the plugin export never see deleted records; `listDeletedRecords` and `restoreRecord` serve the Deleted records panel. Every write in that file records an `audit_log` row (`lib/services/audit.ts`) inside the same transaction, in the database the change was made in, so a matter's trail never leaves its file. `lib/services/backup.ts` lists the tables a JSON backup carries; `tests/unit/backup.test.ts` fails when a table in the schema or the migrated database is missing from it.

## Sources of truth

| Data | Lives in | Notes |
|---|---|---|
| Lesson text, quizzes, weeks, tracks | `data/curriculum/` (git) | Validated by Zod on load; tests check every cited source exists. |
| Case packs: narrative, seeded records, exercises, rubrics | `data/case-studies/<id>/` (git) | Records seeded into the study database once per pack; a pack `rev` bump adds the records introduced since and never changes or re-creates existing ones (`lib/services/case-packs.ts`). |
| Reference sources, developments, comparison cells | seed files (git) → SQLite | After seeding, SQLite is authoritative. A record's `rev` bump reaches existing databases; user edits are never overwritten (the update is offered for review instead). |
| Everything the user creates | SQLite only | Exported on demand; generated exports are git-ignored. |
| A client matter's records | That matter's own SQLite file | Never in the study database; backed up, exported and deleted per matter. |
| AI Act structure | `data/frameworks/eu-ai-act-structure.json` | Generated by `scripts/extract-ai-act-structure.ts` from the OJ XHTML. |
| Key dates, obligation catalogue | `data/frameworks/key-dates.json`, `data/frameworks/obligation-catalogue.json` (git) | Validated on load (`lib/content/frameworks.ts`); read at run time, never copied into SQLite. Deadlines tied to a key date are moved to its current date when a database opens. |

## Security and data handling

- Binds to `127.0.0.1`; no authentication (single user, local).
- All form input validated with Zod; control characters stripped; URLs restricted to http(s); size limits on text fields.
- Matter slugs are restricted to lowercase letters, digits and hyphens (no path separators or dots), so a slug cannot address a file outside the matters directory; deletion requires retyping the slug.
- Uploads: library JSON ≤ 1 MB (`.json` only), plugin inventory YAML ≤ 500 KB (`.yaml/.yml`, alias count limited). Parsed as data only; nothing is executed. Imported sources are forced to UNVERIFIED with provenance.
- Markdown is rendered with react-markdown without raw HTML.
- No external requests from the server at runtime. The source refresh (`scripts/refresh-sources.ts`, `npm run sources:refresh` and `sources:check`) and the discovery run (`scripts/discover.ts`, `npm run sources:discover`) make outbound requests only when you run them; no page, route, action or component imports their HTTP client, the refresh or the discovery run (enforced by a unit test). Likewise the GitHub fetch (`scripts/repo-fetch.ts`, `npm run repo:fetch`, `lib/repo-fetch/`) clones a repository over HTTPS only when you run it, and `npm run repo:token` manages the read-only token for private repositories in the macOS keychain; nothing in `app/` or `components/` imports either (same test), so the token code is never in the server or client bundle; the app then scans the cached folder offline. The discovery adapters themselves receive the HTTP client as an argument, so the Policy Observatory can list them without being able to call one.
- **The one process the application starts: git, for the repository scanner.** Nothing else reachable from `app/` spawns a process (`lib/repo-fetch/`, which runs `git clone` for `npm run repo:fetch`, is imported only by that script). `lib/repo-scan/git.ts` runs a fixed set of read-only, local git commands through `execFile` (no shell), using the git binary on an absolute `PATH` entry with `-C <root>` from a directory outside the repository, with the repository's fsmonitor, hooks and pager overridden on the command line, system and global config ignored, network protocols disabled (`protocol.allow=never`), a timeout, a buffer cap and the scan's abort signal; `git status` is skipped when the repository defines filter drivers. No repository code is ever run. The command-line check `npm run repo:check -- <path> --base <rev>` (not reachable from the app) also resolves the base revision and reads that commit's files with `git ls-tree` and `git cat-file --batch` (no checkout, no filters) through the same hardened runner, into a temporary directory it deletes afterwards. The scanner itself (`lib/repo-scan`) imports no database, Next.js, service or network module (a unit test runs a scan with fetch and outbound sockets refused and checks that it opens no connection and starts only the fixed git commands), so the no-outbound rule above is unchanged: a scan reads a local directory and sends nothing anywhere. Threat model in `docs/REPO_ASSESSMENT.md`.
- Repository content is untrusted data: secret files are never opened, every stored snippet is redacted and cut to 200 characters, symlinks are never followed, paths leaving the root are refused, and Markdown reports render repository-derived text as inert code spans.
- By default the user's data lives outside the code checkout (see "Data locations"), so a checkout in a synced folder does not sync client files. `.env*` (except `.env.example`), databases (including a legacy `data/local/`), backups and generated exports are git-ignored.

## What leaves the machine

No user data, in this release. The only outbound traffic is the source refresh, the discovery run and the GitHub fetch, when someone runs them. `npm run repo:fetch` asks the GitHub API anonymously whether the one `https://github.com/<owner>/<repo>` URL given is public and makes a shallow `git clone` over HTTPS of it: anonymous for a public repository; for a private one, with the read-only token from the macOS keychain, sent only to api.github.com (to check it cannot write repository contents; its other permissions cannot be verified) and github.com (the clone), and never across a redirect. `npm run repo:token` makes no network request. The token is never stored outside the keychain (`docs/REPO_ASSESSMENT.md`, "Private repositories"). The source refresh and the discovery run make HTTP GET requests to the official endpoints named by each record's fetch recipe (`lib/sources/recipes.ts`) and by the discovery adapters (`lib/monitoring/adapters/`: the Federal Register documents API, the Publications Office Cellar SPARQL endpoint with the CELEX numbers of EU acts already in the library, the GOV.UK search API and the Resmî Gazete daily index pages), with the generic user agent `ai-governance-lab source check (local)`, no cookies and no request body; nothing about the user or their records is sent. `lib/services/llm.ts` defines a model-service interface that always returns a disabled implementation, even if `ANTHROPIC_API_KEY` is set. If a model integration is added in future, it must document here exactly which fields are sent (e.g. the exercise prompt, the learner's answer and the rubric), record `feedbackSource = "model"` on stored output, and stay off by default.

## Testing

- Unit (`tests/unit`, Vitest): pure logic and services against in-memory SQLite, a file-backed reopen test for persistence, matter isolation (a record in one matter is invisible in another; backup, export and delete of one matter leave the others byte-identical), report completeness (every recorded field appears untruncated in Markdown and in the Word XML), the intake and the plugin round trip, data-location resolution, relocation (copies pass `integrity_check`; originals stay byte-identical), edit, soft delete, restore and the audit trail (one row per change, rows only in the changed workspace's file, the Change log annex), and that the JSON backup covers every table.
- Server actions (`tests/unit/actions`, Vitest): `harness.ts` calls actions with the `FormData` a real form sends, against databases in a temporary directory, with `next/cache`, `next/headers` and `next/navigation` replaced by stand-ins. Every new form should get a test here or in e2e that submits its real field names.
- End-to-end (`tests/e2e`, Playwright): starts `next start` on port 3100 (or `AIGL_E2E_PORT`) with a throwaway database in `tests/.tmp/`, runs the first user journey, restarts the server and re-checks persisted state, sweeps core routes, runs a matter journey (intake → screening → accept two proposed obligations (one edited) and reject one with a reason → control → Markdown and Word reports → progress view → isolation from the study workspace → delete) with matters under `tests/.tmp/matters/`, runs an edit-and-delete journey (edit an obligation and see it in the Word export, delete a control and see it leave the report, restore it and a deleted system from the Deleted records panel, export the Change log annex), and checks that switching systems in the screening wizard never carries one system's answers to another.
- Repository assessment (`tests/unit/repo-scan*.test.ts`, `tests/unit/repo-assessment.test.ts`, `tests/unit/repo-rescan.test.ts`, `tests/unit/repo-check.test.ts`, `tests/e2e/repo-rescan.spec.ts`, `tests/unit/actions/repo-assessment-actions.test.ts`, `tests/e2e/repo-assessment.spec.ts`): one test block per detector; redaction; the hostile fixture built at test time (no symlink escape, no fsmonitor or filter-driver execution with a control run proving both are live, caps recorded, cancellation, no planted secret in the database, backup, report or audit log); the scan → review → confirm → screening → report flow on in-memory SQLite; the forms with their real field names; the browser journey in a matter with the scan kept out of the study database; and the `repo:check` command (base read from git objects with no filter run, exit codes through `npm run`). Fixtures (`tests/fixtures/repos/`) are fictional and excluded from type checking and lint.
- Discovery (`tests/unit/discovery.test.ts`, `tests/unit/actions/discovery-actions.test.ts`): offline, on responses recorded from each endpoint (`tests/fixtures/monitoring/`, with provenance in its README): what each adapter queues and skips, block pages reported as problems (and the last-run date not advanced), that a discovery run leaves every development, source, provision check and verification unchanged, that a second run queues nothing twice, and the accept and dismiss forms with their real field names.
- Source refresh (`tests/unit/source-*.test.ts`): offline, on fixtures recorded from the official endpoints (`tests/fixtures/sources/`, with provenance in its README) and a stand-in HTTP client. Block-page detection on the recorded Federal Register "Request Access" page; provision excerpts (Art. 113, Annex III point 5(b), an amending act's points, Turkish *MADDE* headings, Federal Register sections); PDF page-number removal on generated PDFs; outcomes and review items across runs; that a run over the whole seed registry leaves every verification status, note, verifier and date unchanged; the export/import round trip; freshness warnings; the forms (manual check, resolve, recipe edit) through the action harness and e2e. CI never touches the network.
- CI (`.github/workflows/ci.yml`, Node 22 on `ubuntu-latest`): `npm ci`, type check, lint, unit tests, build and e2e (the runner's Google Chrome) on every pull request and on `main`. All data stays under `tests/.tmp`; nothing is uploaded.
