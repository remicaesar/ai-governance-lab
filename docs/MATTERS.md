# Client matters

AI Governance Lab keeps client work apart from study work and apart from every other client. This page describes how, and how a Lab matter maps to the matter workspaces of the Claude for Legal plugins.

## The database files

| Database | File | Holds |
|---|---|---|
| Study database | `<data>/aigl.sqlite` (`AIGL_DB_PATH`; `<data>` is the data directory, see `docs/ARCHITECTURE.md` "Data locations") | Learning progress, quiz attempts, written work, journal, the research library, the Policy Observatory, Research Studio, and the fictional Quillmere case. Organisations here are always recorded as fictional. |
| One file per client matter | `<data>/matters/<slug>/matter.sqlite` (`AIGL_MATTERS_DIR`, default: a `matters/` folder next to the study database) | One client's organisation(s), AI-system inventory, screenings, impact assessments, obligations, controls, and the library sources and annotations used in that matter. No seed or example data. |
| TIDE's file (not a matter) | `<data>/tide/tide.sqlite` | The owner's own repositories for the TIDE dashboard (`docs/TIDE.md`): their connections, scans and findings, and the tables for pull-request results. Never a client's repository. A TIDE decision linked to a matter's control or evidence item stores only the reference (the matter's key, the kind and the id), never the matter's name or the record's text; the label is read from the matter's own file when the page renders. TIDE's workspace key is `_tide`, which no matter slug can be (slugs cannot start with an underscore), so no slug is reserved for it. |

Both use the same schema and migrations (`drizzle/`). Every matter file is migrated when it is opened and by `npm run db:setup`. Each matter directory also has a `files/` folder for working documents (plugin outputs, notes, evidence). A system's Evidence tab lists that folder read-only, uploads files into `files/uploads/`, and records evidence items that point at a file in it; a path outside the matter's own `files/` folder is refused (see `docs/COMPLIANCE_WORKFLOWS.md`, "Evidence register"). GitHub repositories fetched for the matter (`npm run repo:fetch -- <url> --matter <slug>`) are cached in the matter's own `repo-cache/` folder, recorded relative to the matter's folder; `npm run data:relocate` copies it with the matter (see `docs/REPO_ASSESSMENT.md`, "GitHub repositories"). By default the data directory is outside the repository; on an installation that still uses `data/local/` inside the checkout, that folder is git-ignored and `npm run data:relocate` copies it out.

A matter file describes itself (`matter_info`: slug, name, client, description, open/closed, confidentiality, prepared-by, plugin matter slug), so a copy of the file is complete on its own.

## Working with matters

- **Create** — Client Matters → *New matter (startup intake)*. The intake asks for the matter, the organisation (real client, own company or fictional), its markets (EU establishment, EU users, US users) and each AI system (purpose, who built it, foundation model, users, personal data, chat, generated content, decisions about people, actions, payments). It creates the matter file and pre-fills the organisation, the inventory and a first screening per system. Only what the answers establish is pre-filled; everything else stays "not known" and is listed as an outstanding question, and the screening is labelled as pre-filled from the intake.
- **Switch** — the active matter is remembered by the browser (a cookie). A banner names it on every page. The Compliance Lab, the wizard, system pages and exports then work in that matter. Links inside the Compliance Lab carry `?ws=<slug>` and every form carries its workspace key, so a page always writes to the matter it shows, even in a stale tab.
- **Close / reopen** — a closed matter is read-only (forms are hidden and server actions refuse writes) but can still be viewed, exported, backed up or deleted.
- **Progress** — *Progress by system* (`/matters/<slug>`): where each system stands, from inventory and screening to proposed and accepted obligations, controls, open questions and substantive gaps (`docs/COMPLIANCE_WORKFLOWS.md`).
- **Back up** — *Back up this matter file* (SQLite online backup to `<data>/backups/matters/<slug>-<timestamp>.sqlite`), *Download matter file (.sqlite)*, or `npm run backup -- --matter <slug>`. Only that matter's file is read.
- **Export** — JSON of every table in the matter file, the inventory as `ai-systems.yaml`, and the reports below.
- **Delete** — type the slug to confirm; the matter's directory (database, `files/` and `repo-cache/`) is removed. Other matters, the study database and earlier backups are untouched.

The study database's own backup (`npm run backup`, Settings → JSON backup) contains no matter data.

## Library sources inside a matter

The research library stays in the study database. When an obligation in a matter cites a library source, the source record is copied into the matter file (origin `library-snapshot`, with the verification status and provision checks at the time of copying), so the matter carries its own sources and its obligations' bases rest on that copy. On a library page, while a matter is active, an annotation can be stored in *this matter only*; it is then not visible in the study library or in any other matter.

## Reports

Every deliverable is listed on the workspace's *Reports* page (`/compliance/reports`, linked from the Compliance Lab and from each matter on the Matters page) and downloads through one route, `/api/export/report/<product>?ws=&subject=&format=` (catalogue: `lib/reports/catalogue.ts`). The per-system and engagement reports are also on a system's *Report* tab and per organisation on the Compliance Lab page:

- **Per-system report** — every recorded field, untruncated: scope, assumptions, the full inventory record (including EU nexus and its basis, agentic fields, components, dependencies and any plugin record), the full screening (EU nexus basis, roles, prohibited practices, high-risk route, transparency, GPAI, privacy, sectoral findings, the US module, answers marked not applicable with their reasons, every outstanding question, analyst notes, all answers), the impact assessment with its risk register and the likelihood × severity matrices (inherent and residual) as tables, substantive findings laid out by obligation (the system's own and the organisation-level ones) with the linked controls and their evidence, the control register, the evidence register, a gap summary, the remediation plan, recommendations, limitations, items for legal review, sources and a Record hygiene annex. The engagement report prints each organisation-level obligation once, under cross-cutting obligations, with its findings per system and the record hygiene of the organisation-level obligations and controls; the system annexes refer to it.
- **Engagement report** — a cover with document control, scope, a table of all systems, dependencies between them, cross-cutting obligations (the same provision and source recorded for several systems), screening findings shared by several systems, consolidated open questions, a findings summary, then each system's full report as an annex.
- **Change log annex (optional)** — the "with change log" export links add an annex listing every recorded creation, edit, deletion and restore for the report's records, oldest first, with the matter's "prepared by" name and each changed field in full. Deleted records are left out of every report section except this annex.

- **Executive summary** (per organisation) — about two pages: scope, systems and screening indications, the principal substantive findings, key dates ahead, open questions and remediation status.
- **AI impact assessment (FRIA)** (per system) — the impact assessment arranged by the elements of AI Act Art. 27(1)(a)-(f), with the risk register and the DPIA cross-reference (Art. 27(4)).
- **Obligations and controls register** and **Remediation plan** (per organisation) — also as CSV (RFC 4180 quoting; a cell starting with `=`, `+`, `-`, `@`, tab or carriage return is prefixed with `'` so a spreadsheet opens it as text).
- **Client questionnaire** (per organisation) — the questions the records leave open, grouped by system, with an answer column.

Every product downloads as Markdown or Word (`.docx`, generated locally with the `docx` library), the two registers also as CSV. Exports from a matter start with — and in Word repeat in every page header — the neutral legend **"Confidential - draft for review by counsel"**, with no firm name or letterhead (the report identity lives in `lib/reports/template.ts`). Study exports of the fictional case keep the teaching framing instead.

**Versions: prepare, review, issue.** A download from the Reports page without a version is a *working copy* built from the records as they stand. *Versions* on the Reports page prepares a numbered draft (who prepared it, notes), which a named reviewer can mark *reviewed* and which can then be *issued*; a new draft supersedes an unissued one, and issuing supersedes the previously issued version. "Reviewed" records that the named person reviewed that version; it is not a legal approval, an audit opinion or a certification. Each version stores its rendered document and a SHA-256 fingerprint of the body in the workspace's own file (`report_issues`), and downloads exactly as it was prepared or issued. Reviewing and issuing are refused when the records changed after the draft was prepared. A draft prepared after an issue summarises the changes the audit trail recorded since that issue. Every document carries a *Document control* block with its version, status, preparer, reviewer and the product's version history.

**Heightened confidentiality.** For a matter recorded as heightened, report file names carry the matter slug and record numbers instead of the client's, organisation's or system's name, and downloading the matter file (`.sqlite`) or its JSON export requires retyping the slug on the Matters page.

## Mapping a matter to the Claude for Legal plugins

The plugins run in Claude Code, not in the Lab. Each plugin has its own matter workspaces, stored per plugin:

| Plugin | Matter workspace folder |
|---|---|
| ai-governance-legal | `~/.claude/plugins/config/claude-for-legal/ai-governance-legal/matters/<slug>/` |
| privacy-legal | `~/.claude/plugins/config/claude-for-legal/privacy-legal/matters/<slug>/` |
| regulatory-legal | `~/.claude/plugins/config/claude-for-legal/regulatory-legal/matters/<slug>/` |

Each plugin's practice-level `CLAUDE.md` has a `## Matter workspaces` section (`Enabled`, `Active matter`, `Cross-matter context`). Matter workspaces are off by default; they are turned on in the plugin's cold-start interview by choosing a private-practice (multi-client) setting, or later with `/<plugin>:cold-start-interview --redo`. The cold-start interviews are interactive and run in the owner's own Claude Code session; the Lab does not run them. Keep `Cross-matter context: off`.

Convention: **one Lab matter = one plugin matter with the same slug** in each plugin you use for that client. The Lab stores that slug as the matter's *plugin matter workspace slug* (default: the Lab slug; editable on the Matters page). Then:

1. `/<plugin>:matter-workspace new <slug>` in each plugin, and `/<plugin>:matter-workspace switch <slug>` before running its skills for the client.
2. **Inventory into the Lab** — `ai-inventory` writes `ai-systems.yaml`. Switch the Lab to the matter and import it on the Compliance Lab page. The importer keeps the plugin's fields (id, name, owner, description, status, role, role basis, tier, tier basis, obligations note, next review) and these extended fields, which a real engagement needs: `provider`, `users` (or `intended_users`), `data_categories`, `decision_role`, `oversight` (or `human_oversight`), `model` (or `model_type`), `deployment_context`, `jurisdiction`, `eu_nexus` as `true` / `false` / `depends` / `unknown` with `eu_nexus_basis`, `autonomy` (`none`, `assistive`, `human_approves`, `human_on_the_loop`, `autonomous`), `tools`, `reversibility`, `approval_gates`, `kill_switch`, `sub_processors`, `retention`, and `components` (a list of `name`, `kind`, `supplier`, `model_version`, `description`). Lists become `;`-separated text. Unknown keys are kept verbatim in the system's plugin record. Records already imported (same plugin `id`) are skipped, including ones whose system was since deleted or is hidden by a deleted organisation; the import message names the system or organisation to restore from Deleted records instead. Imported systems are tagged `plugin-import` with a provenance note; the plugin's role and tier are kept as the plugin's own (unreviewed) analysis and are never turned into a Lab classification.
3. **Inventory back to the plugin** — *Export ai-systems.yaml* (Compliance Lab or Matters page) writes the same shape, with the plugin fields returned as imported and the Lab's latest screening under `lab_screening`, labelled as an indication. `eu_nexus` is written as `true`/`false`, or as `depends`/`unknown` where the Lab has no yes/no answer. A file exported and re-imported keeps every field above.
4. **Other plugin outputs** — AIAs (`aia-generation`), PIAs/DPIAs (`pia-generation`), gap analyses (`reg-gap-analysis`, `policy-diff`) stay in the plugin's matter folder, or are copied into the Lab matter's `files/` folder. Summarise the reviewed content into the matter's impact assessment or obligations by hand, keeping the plugin's `[verify]` tags until the cited text has been checked. **Do not put client material in the repository's `compliance-workspace/`**: that folder is version-controlled and is for fictional or anonymised teaching material.

## Limits

- No automated restore from the JSON export; restore a matter by copying a `.sqlite` backup to `<data>/matters/<slug>/matter.sqlite` while the server is stopped (delete any `-wal` and `-shm` files beside it first).
- A library snapshot inside a matter is not refreshed automatically when the study library record changes. The system page and the library page warn when the matter's copy differs from the study library, and "Refresh the matter's copy" on the library page brings it up to date, recording the change in the matter's own history.
- No authentication locally; the app listens on 127.0.0.1 and is single-user (the hosted demo mode, `docs/DEPLOY_RAILWAY.md`, adds a shared-password login and holds fictional data, plus the owner's own repositories in TIDE, never a client matter).
