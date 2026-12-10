# AI Governance Lab

A local-first, single-user environment for graduate-level study, research and applied practice in AI regulation, public policy, governance and compliance. It runs entirely on your machine (Next.js + SQLite), needs no API key and sends no data anywhere.

> Compliance outputs in this application are drafts for human review — never certifications or statements that any organisation is compliant. Seeded organisations are fictional. Real client work goes in a client matter, which has its own database file (see `docs/MATTERS.md`).

## Features (what actually works in this release)

| Module | Working now |
|---|---|
| **Learning Academy** | Eight-week intensive (Weeks 1 to 3, 5, 6 and 8 full; Weeks 4 and 7 outlines with source indexes), seven long-term tracks, three substantive lessons in each of Weeks 1 to 3, 5 and 8 and four in Week 6, with diagnostic/Socratic questions, readings with verification badges and "read" tracking, provisions tables, written exercises, deterministic quizzes (answer-key grading, every attempt stored), notes, completion, study sessions and a learning journal. |
| **Research library** | 133 seeded source records (EU, UK, US, Türkiye, international, academic) with recorded verification evidence; search, tag/type/jurisdiction/sub-jurisdiction/status filters; detail pages; notes and annotations; citation records; links to lessons; manual verification workflow per record and per provision, with verification and edit history; outdated-source warnings from recorded dates; JSON import (always UNVERIFIED) and export. |
| **Client matters** | One SQLite file per client matter: create through a startup intake (pre-fills organisation, inventory and first screenings), switch, close (read-only), back up, download, export (JSON, `ai-systems.yaml`) and delete one matter on its own. Organisations typed as real client, own company or fictional; exports from a matter carry the legend "Confidential - draft for review by counsel". |
| **Compliance Lab** | Works in the study workspace (fictional only) or the active matter. Four fictional case packs under Cases (`/compliance/cases`): EU fintech credit scoring (Quillmere Credit, three systems, exercises for Weeks 1, 2, 3, 5, 6, 7 and 8), employment screening, an agentic payments assistant and public-sector benefits eligibility, each with a scenario, seeded records with deliberate gaps, exercises with rubrics and library sources; AI system inventory with EU nexus (yes / no / depends), agentic fields, components and dependencies; screening wizard (EU AI Act with not-applicable answers and Art. 2(1) nexus facts, plus a US federal and state module); impact assessment with a structured risk register (likelihood × severity matrix, templates by system type); obligations matrix (13 seeded Quillmere rows, one of them recorded once for the organisation); organisation pages with organisation-level obligations and controls; control register where one control addresses several obligations; mechanical gap analysis separating substantive findings from record hygiene; an evidence register linked to controls (files in the matter's own folder, or external references); a remediation plan created from gap findings or by hand; edit forms for organisations, systems, obligations and controls; soft delete and restore with a Deleted records panel; an audit trail of every change; a Reports page per workspace with the per-system report, engagement report, executive summary, impact assessment (FRIA), obligations and controls register, remediation plan and client questionnaire as Markdown or Word (registers also CSV), each prepared, reviewed and issued as numbered versions, and an optional Change log annex on the two full reports; import and export of the `ai-governance-legal` plugin's `ai-systems.yaml` with extended fields. |
| **Repository assessment** | Compliance Lab → Repositories (`/compliance/repositories`), in the study workspace or the active matter: connect a local directory (absolute path, optional `AIGL_REPO_ROOTS` allowlist) and scan it with a deterministic scanner built from a registry of versioned detectors (AI SDKs and frameworks, MCP servers, agent tools, oversight and logging code, personal-data fields, payment actions, deployment, env key names). Git is used only through a fixed set of read-only local commands with hooks, fsmonitor and global config disabled; nothing from the repository is run and no model reads it. Each finding records its path, line range, detector, basis (observed or inferred) and a redacted snippet of at most 200 characters; a person confirms, rejects or asks for clarification, and every review is audited. Confirmed findings propose an inventory entry with each field's origin; the person adds the facts code cannot show and confirms it, and the first screening is pre-filled only with technical *yes* answers a confirmed finding backs. Rescan compares a scan with the previous one (added, removed, changed, unchanged findings with a governance significance level), carries reviews only to unchanged findings, shows stale findings and proposes reassessment of a confirmed system on high or medium changes without changing it. `npm run repo:rescan-all` rescans every connection of a workspace and summarises the significant changes; schedule it with launchd or cron (the app has no timer). A confirmed oversight, logging or retention finding can be recorded as technical evidence for a control, flagged for re-check (never deleted) when its finding is no longer confirmed, changes or disappears. Report: *Repository governance assessment* (Markdown or Word). Local directories, plus public GitHub repositories fetched from the command line with `npm run repo:fetch -- https://github.com/<owner>/<repo> [--matter <slug>]` (a read-only, shallow clone into the workspace's own cache — `<data>/repo-cache/`, or the matter's folder — shown as a GitHub connection with its URL, branch and commit; the app itself never contacts GitHub). Private repositories too, with a read-only fine-grained token kept only in the macOS keychain (`npm run repo:token -- set`; never stored in the database, reports or exports, refused if it can write repository contents). Removing a GitHub connection deletes its cached copy. Optional model assist from the command line (`npm run assist -- <scan-id> --task group|describe|questions|label`): prints the exact Claude request (finding metadata and redacted snippets; for `label`, the scan's call-graph label candidates), sends it only after you confirm, and shows the reply on the scan page as model-generated suggestions you accept or dismiss (an accepted label is used by the repository's later scans); it never sets a review status or legal status. Optional agentic assessment (`npm run assess -- <scan-id>`): Claude reads the whole repository with read-only tools within a hard budget ($5 by default), every quote and provision citation is checked by code, and the report it writes is imported on the scan page as suggestions (`docs/AGENTIC_ASSESSMENT.md`). See `docs/REPO_ASSESSMENT.md`. |
| **TIDE** | PR governance dashboard (`/tide`, top-level in the navigation, behind the same login when hosted): your own repositories with their latest scan and check, open high-significance changes and the recent changes grouped by significance, built from the repository scans and comparisons, with a visx chart. TIDE keeps its records in its own file (`<data>/tide/tide.sqlite`), apart from the study workspace and every client matter; the repository pages work in it with `?ws=_tide`. On the hosted demo, TIDE may hold data from your own repositories (owner's decision, 2 December 2026); client matters stay on your Mac. **Connect a GitHub repository** (TIDE 2): TIDE shows its key once (stored only as a hash; rotate or revoke it on the page) and a ready-to-paste GitHub Action that runs `repo:check` on every pull request against its merge base, comments the result on the pull request and sends TIDE only the summary (counts, changes with redacted snippets of at most 200 characters, commits) at `POST /api/tide/intake` — key-authenticated, size- and rate-limited, idempotent per pull request and head commit. TIDE never pulls code and the server makes no outbound requests; the Action downloads its checker from TIDE, pinned by SHA-256. **Track pull requests** (TIDE 3): each tracked repository's pull requests with TIDE's status (fail while a high change has no accepted risk), open high changes and last update; each pull request's page lists its latest check's changes by significance with file and line, and its checks by head commit; for each change, accept the risk (reason required, optional expiry) or request a fix, linked by reference to a control or evidence item in the study workspace or a client matter, every decision audited, and carried forward to the next check when the change is unchanged (marked for re-review when it changed). The dashboard lists the open high changes needing a decision. TIDE's status never changes the check on GitHub; to block merging, make the Action's job a required status check (documented). **Claude review** (TIDE 5, optional): with an `ANTHROPIC_API_KEY` secret in the tracked repository (your own key; `TIDE_MODEL` picks `claude-sonnet-5-5`, the default, or `claude-opus-5-5`), the Action asks Claude — inside GitHub's runner, never on the lab's server — to explain each governance-relevant change from the pull request's redacted diff and the findings, map it to the AI Act provisions the lab records (with the lab's own status; interpretation only), suggest controls, a fix or an accept-risk rationale; the schema-validated review is added to the comment and shown on the pull request's page beside each change, labelled model-generated. The deterministic check stays the pass/fail gate; without the secret nothing changes. About $0.04 (Sonnet) to $0.50 (Opus, a large pull request) per review. See `docs/TIDE.md`. |
| **Policy Observatory** | Jurisdiction explorer (EU/UK/US/TR), comparison matrix with law/proposal/guidance/interpretation labels and sources, dated developments, regulatory timeline, manual "add development" workflow with stakeholder and impact notes, and a **discovery queue**: `npm run sources:discover` looks for new documents on official endpoints (Federal Register API, EU Cellar, GOV.UK search, Resmî Gazete) and queues them; nothing becomes a development until you accept it, and it is then UNVERIFIED. |
| **Research Studio** | Project template (question → scope → sources → literature review → argument → methodology → outline → draft → review → final), linked library sources with reading status, notes, milestones, versioned drafts, reviewer feedback, Markdown export. |
| **Progress** | Week completion chart, 14-day activity, assessed (objective questions) vs self-reported competency kept separate, revision areas, completed-work history. Nothing is pre-filled. |
| **Tools & Artifact Studio** | Local tools: EU AI Act Explorer, Risk Assessment Wizard, Comparison Matrix, Regulatory Timeline, Progress Visualization. Sanitized JSON exports, Artifact specifications, manual publication-URL tracking, and publication instructions. The app never publishes anything. |
| **Portfolio & data** | Written work list and per-item Markdown export, research and audit exports, full JSON backup of the study database, SQLite online backup script (study database or one matter), journal export for Claude Code. |

## Requirements

- Node.js ≥ 20.9 (built and tested with Node 22.23.1, npm 10.9.8 on macOS / Apple silicon)
- No database server, Docker, cloud service or API key
- Optional for end-to-end tests: Google Chrome installed (Playwright uses `channel: "chrome"`)

## Installation and launch

```bash
cd ~/Desktop/Projects/ai-governance-lab
npm install
npm run dev            # http://127.0.0.1:3000  (Ctrl+C to stop)
```

Production mode:

```bash
npm run build          # also bundles TIDE's Action checker (npm run tide:checker)
npm run start          # http://127.0.0.1:3000
```

Your data lives outside the code folder, in the app-data directory: `~/Library/Application Support/ai-governance-lab` on macOS, `$XDG_DATA_HOME/ai-governance-lab` (default `~/.local/share/ai-governance-lab`) elsewhere. The study database (`aigl.sqlite`) is created there on first request; migrations and reference data are applied automatically (or run `npm run db:setup`, which also migrates every matter file). Client matters live in its `matters/<slug>/matter.sqlite`, created from the Client Matters page; backups go to its `backups/` and the journal export to its `reports/`. Settings shows the paths in use. The server binds to `127.0.0.1` only (the hosted demo mode, `docs/DEPLOY_RAILWAY.md`, is the exception: it binds to all interfaces behind a login and holds demo data only, plus your own repositories' data in TIDE). TIDE's file is `tide/tide.sqlite` in the same directory (`npm run backup -- --tide` backs it up). Set `AIGL_DATA_DIR` to use another directory, or `AIGL_DB_PATH` / `AIGL_MATTERS_DIR` for individual locations (see `.env.example`).

**Upgrading from an earlier version.** If a database already exists at `data/local/aigl.sqlite` inside the checkout, the app keeps using it and shows a notice on Settings and the dashboard. To move it, stop the server and run `npm run data:relocate`: it copies the study database and every matter into the app-data directory, runs SQLite's `integrity_check` on each copy, prints a summary and leaves a `RELOCATED.txt` marker so the app uses the copy from then on. If `AIGL_DB_PATH`, `AIGL_DATA_DIR` or `AIGL_MATTERS_DIR` is set (in the shell or in `.env.local`), it copies nothing until you remove that variable, because the variable would keep winning over the copy. It never deletes or changes the originals and never overwrites existing data; delete `data/local/` yourself once you have checked the copy.

## Checks

```bash
npm run typecheck
npm run lint
npm test               # Vitest unit tests
npm run build && npm run test:e2e   # Playwright: first user journey, restart persistence, route sweep, matter journey, wizard system switch
npm run eval:detect    # detection benchmark: the scanner and significance table against labelled fictional cases (metrics only)
npm run eval:review    # reviewer eval: the grounded Claude review on the benchmark's PR cases via Message Batches (needs an API key; --dry-run sends nothing)
```

The e2e suite starts its own server on port 3100; set `AIGL_E2E_PORT` to use another port (for example when two checkouts run e2e at once). CI (`.github/workflows/ci.yml`) runs all of the above except `eval:review` on every pull request; the benchmark runs in its own job, which fails on a blocking regression against the stored baseline (`docs/BENCHMARK.md`). `eval:review` runs only by hand (`.github/workflows/eval-review.yml`).

## Directory architecture

```
app/                   Next.js App Router pages, server actions (app/actions) and export routes (app/api/export)
components/            UI: layout, navigation, learning, compliance, visualizations, ui
lib/
  db/                  Drizzle schema, database open/migrate, reference seed, workspace (study vs matter) resolution
  models/              Controlled vocabularies (taxonomy)
  services/            Business logic (progress, library, compliance, matters, intake, policy, research, artifacts,
                       reports, backup, disabled model service, discovery queue, repository assessment)
  repo-scan/           Deterministic repository scanner: read-only git, file walk, detectors, redaction, scan diff
  reports/             Report document model, compliance reports, Markdown and Word (.docx) renderers
  assessment/          Deterministic grading, competency analytics, AI Act screening ruleset and US module
  content/             Curriculum and case-study loaders (Zod-validated)
  validation/          Zod schemas
  exports/             Markdown export builders
data/
  curriculum/          tracks.json, weeks.json, lessons/*.md, quizzes/*.json
  case-studies/        fictional case packs, one folder each (scenario.md, case.json seeded records, exercises.json)
  jurisdictions/       comparison matrix seed
  frameworks/          EU AI Act structure (generated from the Official Journal texts), key dates, obligation catalogue
  corpus/              provision-level corpus: manifest.json (edited) and <source id>.json (generated by npm run corpus:build)
  seed/                sources.json (with fetch recipes), developments.json, source-checks.json (newest check per source)
  local/               only on installations from before the app-data directory: the old study database and matters (git-ignored)
drizzle/               SQL migrations
knowledge-base/  research/  compliance-workspace/  artifacts/  portfolio/  progress/
                       Human-editable working folders (see each README)
scripts/               db-setup, backup, relocate-data, journal-export, refresh-sources (and check-source-urls),
                       export-source-checks, schedule-sources (+ launchd template), extract-ai-act-structure
tests/unit, tests/e2e  Vitest and Playwright
docs/                  Architecture, curriculum, source policy, corpus, workflows, matters, repository assessment, artifacts, roadmap,
                       development log
.claude/skills/        Project skills for Claude Code
```

## Data management

- **Single source of truth**: structured, mutable data lives only in SQLite — learning, library, policy, research and fictional compliance records in the study database, and each client matter's records in that matter's own file. Lesson text, quizzes and seed data live in version-controlled files; the database refers to them by stable ids.
- Reference data is inserted if missing (study database only; never into a matter). A newer revision of a reference record is applied on start only if you have not edited that record; otherwise it is listed under Library → Reference updates until you accept it, so your edits are never overwritten.
- Schema changes go through Drizzle migrations (`npm run db:generate`), never manual edits.
- Your database, backups and generated exports are git-ignored.

## Keeping sources fresh

`npm run sources:refresh` fetches each library record by its fetch recipe (the official machine-readable endpoint first: the Publications Office by CELEX number, the Federal Register and eCFR APIs, the GOV.UK Content API, legislation.gov.uk XML, the mevzuat.gov.tr PDF; otherwise the page or PDF), detects block pages, hashes the normalised text and each verified provision, and records an append-only check. Changed text, a changed provision and failing checks go to **Library → Review queue**; the library, each source page and the dashboard show "last checked" and freshness warnings, and an obligation shows "basis may have changed" when a provision it relies on changed. **A refresh never changes a verification status**: a person (or an agent acting as Research Source Verifier) reads the text and records a verification.

- `npm run sources:refresh -- --due-only` checks only the records that are due (legislation weekly, guidance fortnightly, frameworks, standards and judgments monthly, scholarship twice a year); `--ids a,b` picks records; `--report` also prints the run report. Run reports go to `<data>/reports/sources/`, cached open-licence text and diffs to `<data>/cache/`.
- `npm run sources:check` is the same fetch in reachability-only mode: it records nothing.
- Manual sources (sites that refuse scripts, such as the Colorado legislature or the ICO) are never fetched; record a manual check on their page.
- `npm run sources:export-checks` writes `data/seed/source-checks.json`, which every installation imports on start when newer than its own checks, so agent runs reach your app as "last checked" dates.
- `npm run sources:discover` queries the Federal Register API, the EU Publications Office (Cellar SPARQL: amending acts and new consolidated versions of every EU act in the library), the GOV.UK search API and the Resmî Gazete daily index for documents since its last run, and queues them under **Policy Observatory → Discovery queue**. It never creates a development or a library record: you accept a candidate (recorded UNVERIFIED) or dismiss it with a reason. `--adapters a,b` narrows a run and `--since YYYY-MM-DD` sets the look-back date for every adapter in it (combine the two to move one adapter only); reports go to `<data>/reports/discovery/`.
- `npm run corpus:build` cuts the provision-level corpus (`data/corpus/`: the verbatim text of the Tier 1 AI Act provisions as amended by Regulation (EU) 2026/1744, and of the plan's GDPR, Cyber Resilience Act and Product Liability Directive provisions as corrected by their English corrigenda; one chunk per paragraph and point) from the cached open-licence text; `-- --check` compares a rebuild with the committed files. The corpus stores no status: each chunk's status is read from the Library. See `docs/CORPUS.md`.
- `npm run signal-map:view` writes `docs/SIGNAL_MAP_VIEW.md`, the readable view of the obligation-to-signal map (`data/signal-map/v1.json`: corpus provisions linked to the scanner's signals, lab interpretation) and the crosswalk (`data/frameworks/crosswalk.json`: AI Act, CRA, NIST AI RMF, ISO/IEC 42001, OWASP and MITRE ATLAS ids, checked against `data/frameworks/framework-ids.json`); `-- --check` compares instead. See `docs/SIGNAL_MAP.md`.
- Optional: `npm run sources:schedule` prints a weekly launchd job; `-- --install` installs it and `-- --uninstall` removes it. Nothing is scheduled unless you install it.

The refresh and discovery commands, and `npm run repo:fetch` (an HTTPS clone of the one GitHub repository you name — anonymous when it is public, with your read-only keychain token when it is private; `npm run repo:token` makes no network request; `npm run repo:rescan-all -- --fetch` runs the same clone for each GitHub connection before rescanning, and without `--fetch` makes no request), and `npm run assist` and `npm run assess` (the Anthropic API, with the key from `npm run assist:key -- set` in the macOS keychain, or `ANTHROPIC_API_KEY` for `assess`, after printing the exact request and getting your confirmation) are the only parts of the project that make network requests, and only when you run them; refresh and discovery send HTTP GET to the official endpoints with the user agent `ai-governance-lab source check (local)`. The app server never fetches anything: TIDE's intake and checker download (`docs/TIDE.md`) only answer requests that a tracked repository's GitHub Action makes, from GitHub. TIDE 5's optional Claude review is a request the Action makes from GitHub's runner with the tracked repository's own `ANTHROPIC_API_KEY` secret, not the lab. See `docs/SOURCE_POLICY.md`.

## Backup and export

- `npm run backup` — consistent online backup of the study database to `<data>/backups/aigl-<timestamp>.sqlite`; `npm run backup -- --matter <slug>` backs up one matter to `<data>/backups/matters/` (`<data>` is the data directory shown on Settings).
- Settings → "Download a full JSON backup" (every table of the study database) — `/api/export/backup`. Matters: back up, download or export each on the Client Matters page.
- Library JSON, written work / journal / research / audit Markdown from the respective pages.
- Restore: stop the server, delete `<data>/aigl.sqlite-wal` and `-shm` if present, and copy a `<data>/backups/*.sqlite` file to `<data>/aigl.sqlite` (or point `AIGL_DB_PATH` at it). The JSON backup is for portability and inspection; there is no automated JSON restore yet.

## Known limitations

- Weeks 4 and 7 are outlines with source indexes; their lessons are not yet written. Week 8's lessons name Law No. 6698 Art. 9, Law No. 4054 Art. 4 and the Product Liability Directive's Art. 10 as not yet verified, without stating their content, and cite the methods scholarship for its abstract only; the doctrinal-method reading (Hutchinson and Duncan) is UNVERIFIED because both copies were blocked. Week 5's lessons treat the ISO/IEC standards and EN 18286 as metadata only. Week 6's lessons name the GDPR's definitions in Art. 4 (other than Art. 4(4)) and Chapter V, and the Product Liability Directive's Arts. 8 and 10 as not yet verified, without stating their content. Week 3's lessons name the instruments read for them but not yet signed off (UK GDPR Arts. 22A-22D, Executive Orders 14365 and 14409, Law No. 6698 Arts. 9-10, Law No. 4054, the Council of Europe convention) without stating their content. Every AI Act and GDPR provision Week 2 used to flag as unverified, AI Act Art. 53, Annex IV, Arts. 78 and 101 and GDPR Art. 4(4) (the definition of profiling that Art. 3(52) points to) included, was verified by an agent check on 2026-12-10 (counsel to re-check), and the Week 2 lessons teach them; Weeks 5 and 6 cite them and point to Week 2 for their text. The lessons still name a few other provisions as not yet verified (among them Arts. 102-110 and Annexes XI and XII), without stating their content.
- Source verification was performed by automated fetch-and-check runs (the build session on 2026-11-01; an agent run on 2026-11-17 recorded as "Claude (agent, …), counsel to re-check"); a human spot-check is recommended. Sources that could not be fetched (Council of Europe, ISO, ICO, Colorado legislature, California legislature, Illinois General Assembly, the Turkish strategy page) are UNVERIFIED or manual. The source refresh's "changed since verified" compares with the first check after a verification, so a change between a verification and that first check is not detected.
- Türkiye coverage is still thin: Law No. 6698 (Arts. 3-6, 11), the AI bill 2/2234 and the 2026-2030 action plan circular are verified; Law No. 6698 Arts. 9-10 and Law No. 4054 Arts. 4 and 6 were read on 2026-12-10 and await the owner's sign-off; KVKK secondary legislation is not yet in the library.
- The screening wizard is a rules-based aid (EU AI Act plus GDPR/CCD2 pointers, and a US federal/state module whose references were checked on 2026-11-17 (Colorado on 2026-11-25) where a primary copy could be fetched — each finding resting on an unchecked or partly checked reference says so); it is not a classification engine.
- Obligations and controls are recorded per system or once for the organisation, and a control can address several obligations; the gap analysis is mechanical and treats obligations on non-binding frameworks or technical standards as voluntary (see `docs/COMPLIANCE_WORKFLOWS.md`). Organisations, systems, obligations and controls can be edited in full and soft-deleted (restored from the Deleted records panel); there is no hard delete of a single record, only of a whole matter. The audit trail records every change in the workspace's own database file, with the matter's "prepared by" name (or "owner") as the actor; it is single-user and does not authenticate who made a change.
- Open-ended work is never machine-graded: no model grading is enabled.
- Discovery covers four official endpoints (US federal, EU acts already in the library, UK government departments leading on AI, the Resmî Gazete index); US states, regulators outside GOV.UK (e.g. the ICO) and EU guidance pages are not watched. Its keyword filters can miss documents and queue irrelevant ones; each candidate needs a human decision.
- No authentication locally: the app is single-user and listens on 127.0.0.1 only. The optional hosted demo mode (`AIGL_HOSTED=1`, `docs/DEPLOY_RAILWAY.md`) adds its own login (one shared demo password, a signed session cookie) and listens on the platform's port; it is for fictional demo data and the owner's own repositories in TIDE only, never client data, and has no multi-user accounts.
- Claude Artifact publishing was not exercised (see `docs/ARTIFACTS.md`).

## Next development steps

See `docs/ROADMAP.md`. The recommended next milestone is building Week 2 (EU AI Act architecture and roles) as full lessons from the verified consolidated text, with quizzes and a classification assignment that reuses the wizard.

## Claude Code and legal plugins

Read `CLAUDE.md` for roles, teaching and research rules, and plugin workflows. Installed here: `ai-governance-legal`, `regulatory-legal`, `privacy-legal` (plus `corporate-legal`). `law-student` is available in the `claude-for-legal` marketplace but not installed; install only if you choose to (`/plugin install law-student@claude-for-legal`, then restart Claude Code).
