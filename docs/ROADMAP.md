# Roadmap

Status key: **done** (implemented and tested), **partial**, **planned**.

## Release 0.1 (this build, 2026-11-01)

| Phase | Scope | Status |
|---|---|---|
| 1 Foundation | Repository, architecture, SQLite + migrations, shell and navigation, light/dark mode | done |
| 2 Educational MVP | Dashboard, Academy, Week 1 content (3 lessons), quizzes, persistent progress, learning journal, study sessions | done |
| 3 Research & compliance MVP | Source library, fictional fintech case, AI inventory, screening, impact assessment, obligations, controls, gap analysis, audit report, Markdown export | done |
| 4 Interactive tools | Comparison matrix, risk wizard, AI Act explorer, timeline, progress visualisation, Artifact Studio | done (local tools); Artifact publication documented, not exercised |
| 5 Validation & docs | Unit + e2e tests, build, docs, roadmap | done |

## Milestone m2: client readiness (2026-11-02)

| Item | Status |
|---|---|
| Client matters: one SQLite file per matter; create, list, switch, close, back up, export, delete one matter; no seed data; migrations on every matter file; matter-scoped library annotations | done |
| Client mode: organisation type (real client, own company, fictional); neutral legend "Confidential - draft for review by counsel" on matter exports; study workspace fictional-only | done |
| Full per-system report and engagement report, Markdown and Word | done |
| Startup intake pre-filling organisation, inventory and first screenings | done |
| Screening: not-applicable answers with reasons, relevance rules, Art. 2(1) nexus facts | done |
| US federal and state screening module | partial — indications only; provision references unverified |
| Agentic inventory: autonomy, tools/actions, reversibility, approval gates, kill switch, sub-processors, retention, components, dependencies | done |
| Plugin import/export with extended fields; matter-to-plugin-workspace mapping documented (`docs/MATTERS.md`) | done; plugin cold-start interviews are the owner's to run |

Open from the same gap list (not built in m2): a letterhead once firm details exist (the report identity is isolated in `lib/reports/template.ts`); prepared-by/reviewed-by history and versioning of exports were delivered in milestone M9. Provision-level verification, library sub-jurisdictions and the new source types were delivered in milestone M4, and organisation-level obligations, many-to-many control mapping and the gap-analysis split into substantive and record-hygiene findings (with voluntary frameworks capped at low) in milestone M3 (2026-11-17; see `docs/DEVELOPMENT_LOG.md`).

Built in milestone M7 (2026-11-17): key dates (`data/frameworks/key-dates.json`) read by the screening ruleset and the timeline; validated deadlines that can be tied to a key date and follow it; an obligation catalogue proposing obligations from a screening, accepted or rejected with a reason; a re-screen flag; a progress view per matter.

Built since (2026-11-17): edit forms for organisations, obligations (re-applying the verification cap) and controls; soft delete and restore of organisations, systems, obligations and controls, with a Deleted records panel; an `audit_log` written in the same transaction as each change, in the workspace's own file; an optional Change log annex in the reports; a test that the JSON backup covers every table. Milestone M8: a structured risk register in the impact assessment (likelihood and severity, residual scores, owner, linked controls), templates by system type that add unscored draft rows, a visx likelihood × severity matrix, an evidence register linked to controls with a read-only listing of and uploads into a matter's `files/` folder, and a remediation plan created from gap findings or by hand, all printed in the reports. Milestone M9: a report product catalogue (executive summary, impact assessment (FRIA), obligations and controls register and remediation plan with CSV, client questionnaire, alongside the two full reports) on one Reports page per workspace, with numbered versions prepared, reviewed and issued in the workspace's own file, a document-control block with the version history, and heightened confidentiality keeping names out of download file names and requiring the slug to download a matter file.

## Milestone M11: repository-native AI governance (2026-11-29)

| Item | Status |
|---|---|
| M11.1 vertical slice: local repository → deterministic scan (detector registry, hardened read-only git, caps, redaction) → findings with path, lines and redacted evidence → human review → confirmed inventory entry with per-field origins → screening with technical pre-fills only → `repo-governance-assessment` report (`docs/REPO_ASSESSMENT.md`) | done |
| M11.2 Rescan and diff: fingerprint matching across commits (line-insensitive), reviews carried to unchanged findings only, stale findings computed on read, a fixed governance-significance table, reassessment proposals on system and scan pages and through the re-screen flag, scan history and diff view, "Changes since previous scan" in the report (`docs/REPO_ASSESSMENT.md`) | done |
| M11.3 Control observations → evidence register: a confirmed oversight, logging or retention finding recorded by a person as an evidence item (`repo:<connection id>@<sha>:<path>#L…`, provenance kept) linked to a picked or new control, labelled technical presence only, flagged for re-check when the finding is rejected or goes stale, "Technical control observations" in the report (`docs/REPO_ASSESSMENT.md`) | done |
| M11.4a Public GitHub repositories: `npm run repo:fetch -- https://github.com/<owner>/<repo> [--matter <slug>]` clones read-only and shallow (no hooks, tags or submodules, https only, timeout and size cap) into the workspace's own cache (`<data>/repo-cache/`, or the matter's folder) and records a `github` connection (URL, default branch, commit, fetch date); the app scans the cached copy as a local repository and still makes no outbound request (`docs/REPO_ASSESSMENT.md`) | done |
| M11.4b Private GitHub repositories: `npm run repo:token` (set, clear, status) keeps a read-only fine-grained token only in the macOS keychain (never in the database, logs, reports or exports); `repo:fetch` uses it only for a repository the GitHub API does not show as public, after checking it cannot write repository contents (other token permissions cannot be verified), and passes it to git outside argv and `.git/config`; removing a GitHub connection deletes its cached copy (`docs/REPO_ASSESSMENT.md`) | done |
| M11.5 Opt-in model assist: `npm run assist -- <scan-id> --task group\|describe\|questions [--matter <slug>]` prints the exact Claude request (finding metadata and redacted snippets, capped; no whole files, review notes or repository names), sends it only after confirmation with a key kept in the macOS keychain (`npm run assist:key`), validates the reply against a schema and stores it as suggestions labelled model-generated; the scan page shows them read-only with accept (copies into a review note or inventory field, still marked model-generated, audited; existing inventory text replaced only on an explicit choice) and dismiss; never sets a review status, screening answer, legal status, control or verification; the app server still calls no model (`docs/ARCHITECTURE.md`, "Model assist") | done |
| M11.6a Pull-request check from the command line: `npm run repo:check -- <path> [--base <rev>]` scans the head, scans the base from git objects in a temporary directory (no checkout), grades the diff with the M11.2 significance table, exits 1 on a change at or above `--fail-on` (high by default) and 2 on an error, prints text or `--json`, writes a `--markdown` comment body; posts nothing; sample GitHub Actions workflow in the docs (`docs/REPO_ASSESSMENT.md`) | done |
| Detection benchmark (research plan M0): `tests/benchmarks/` with 16 fictional repositories and 40 pull-request cases, `gold.yaml` validated by Zod (detection and significance gold, every label proposed by agent pending owner adjudication), `npm run eval:detect` (per-category precision and recall, must-find and must-not-find, significance agreement, weighted kappa, gold-high recall; deltas against a stored baseline), a CI job, non-blocking until M4 made it a gate (`docs/BENCHMARK.md`) | done |
| M11.6 Scheduled rescans: `npm run repo:rescan-all -- [--matter <slug>] [--fetch [--max-mb <n>]] [--markdown <file>] [--json]` rescans every connection of a workspace (local always; GitHub copies only with `--fetch`, refreshed by repo:fetch's own code), records each scan with its M11.2 diff, summarises the high and medium changes and open reassessment proposals; no timer in the app, scheduled with launchd or cron (`docs/REPO_ASSESSMENT.md`, "Scheduled rescans") | done |
| M11.6 Posting pull-request results and receiving them: covered by TIDE's GitHub Action (comment per pull request) and key-authenticated intake endpoint, not rebuilt (`docs/REPO_ASSESSMENT.md`, "M11.6 and TIDE") | done (TIDE) |
| M11.6 closed (owner decision, 2026-12-05, option D): M11.6a and scheduled rescans built, posting and webhooks covered by TIDE; nothing more is built for posting or webhooks. The local app posting to GitHub or receiving GitHub webhooks is not planned (each needs a new inbound endpoint, stored secret or outbound call). Possible later milestone (option C): `repo:rescan-all` sending scheduled-scan results to TIDE from the command line, which needs a new intake shape and a second key | done |

## Recommended next milestone: Week 2 as full content

1. Re-verify the AI Act record against a consolidated text that incorporates Regulation (EU) 2026/1744 (or keep reading the two texts together) and verify Arts. 16, 25, 43, 49, 111 and Annex III in full. Done for the OJ records on 2026-12-01: the owner signed off the agent checks of 2026-11-30 (unchanged provisions VERIFIED on the AI Act record, amending points VERIFIED on the Regulation (EU) 2026/1744 record, replaced paragraphs REQUIRES UPDATE; Art. 99(4) marked REQUIRES UPDATE by an agent, outside the sign-off, counsel to re-check). Still open: the consolidated record's checks of these provisions (optional), Art. 99(1) and (6a), Art. 6(1a)-(1c) and Annex I, Section A.
2. Write three Week 2 lessons: (a) architecture, scope and extraterritoriality; (b) roles and value chains incl. substantial modification; (c) risk classification incl. Art. 6(3), Art. 50 and Chapter V — each with quizzes. (a) and (b) done on 2026-12-01 (EMI-90), and (c) on 2026-12-01 (EMI-92), citing only verified provisions. Verifying Art. 2(2)-(12), Art. 3(5)-(11) and Art. 3(23) would let (a) and (b) teach the exclusions and the remaining role definitions instead of naming them as unverified. Showing each provision's own status (rather than the source record's) on the lesson page's readings and provisions rows for legislation was done on 2026-12-02 (EMI-97); (a) and (b) list their unverified provisions as badged rows again.
3. A classification assignment for the three Quillmere systems (scoring model, fraud model, chat assistant) using the wizard, with a rubric. Done on 2026-12-01 (EMI-92): Quillmere Exercise 2a. Verifying Art. 3(52), Art. 3(63), Art. 5(1)(d)-(h), Art. 6(1a)-(1c), Art. 50(3)-(7) and Arts. 51-56 would let lesson (c) teach profiling, the remaining prohibitions, the safety-component rules, the deployers' transparency duties and Chapter V from the text instead of naming them as unverified.
4. Extend the wizard with role-specific obligation checklists **only** where each item cites verified text.

## Later milestones

- **Weeks 3–8 content**, each written from verified sources (Türkiye first needs reliable access to consolidated texts on mevzuat.gov.tr and the Resmî Gazete).
- **Human verification pass** over all records verified by the build session; spot-check notes.
- **JSON restore** from the full backup (currently backup only).
- **Spaced revision**: schedule re-attempts of missed questions; revision queue on the dashboard.
- **Citation records from editors**: insert `[[src:id|pinpoint]]` in written work and research drafts, creating citation records automatically.
- **More discovery adapters**: US state legislatures, the ICO and EU guidance pages (the M6 adapters cover the Federal Register, EU acts in the library through Cellar, GOV.UK and the Resmî Gazete).
- **Model rubric feedback on written work** stays out: no AI grade for open-ended work. The model integration that exists is the opt-in repository-scan assist (M11.5).
