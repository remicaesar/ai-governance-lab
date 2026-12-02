# Repository assessment (M11)

Point the Compliance Lab at a code repository, find the AI systems in it, and get from there to a draft governance assessment with evidence behind every claim. Milestone M11.1 delivers one vertical slice:

**local repository → deterministic scan → evidence-backed findings → human review → confirmed inventory entry → existing screening → draft report.**

M11.2 adds **rescans with diffs**, M11.3 **control observations in the evidence register**, M11.4a **public GitHub repositories** fetched from the command line (`npm run repo:fetch`), M11.4b **private GitHub repositories** with a read-only token kept in the macOS keychain (`npm run repo:token`), M11.5 an opt-in **model assist** run from the command line (`npm run assist`) and M11.6a a **command-line check for pull requests** (`npm run repo:check`; all below). Webhooks are a later milestone (see the end). The app works offline and sends nothing anywhere; the only command that contacts GitHub is `npm run repo:fetch`, and the only one that contacts a model is `npm run assist`, each when you run it (`npm run repo:token` and `npm run assist:key` only touch the macOS keychain).

## The journey

1. **Connect** (Compliance Lab → *Repositories*, `/compliance/repositories`): a GitHub repository (public or private) fetched with `npm run repo:fetch` appears here by itself (see "GitHub repositories"); otherwise an absolute path to a directory on this machine, an optional label and organisation. The path is resolved to its real path and must be a directory; when `AIGL_REPO_ROOTS` is set (directories separated by the platform path delimiter, `:` on macOS and Linux) it must lie inside one of them; in hosted demo mode (`docs/DEPLOY_RAILWAY.md`) an unset `AIGL_REPO_ROOTS` defaults to the data directory. Connections, scans, findings and links are written to the workspace the page belongs to: a client repository's records live only in that matter's file.
2. **Scan** (*Scan now*): the deterministic scanner (`lib/repo-scan`) runs inside the server action, capped at 60 seconds. The scan is stored with its mode (git or file-system walk), commit SHA, branch, whether the working tree had uncommitted changes, files read and skipped (with reasons), limits hit and notes.
3. **Review** (the scan page): findings are grouped by category. Each shows the file and line range, the redacted snippet, the detector and its version, the basis and confidence. Confirm, reject (a reason is required) or mark as needing clarification (a reason is required). Every review is audited. Reviews stay open after the scan is confirmed into the inventory, so a wrong confirmation can be corrected (see below).
4. **Candidate**: the scan page proposes inventory fields from **confirmed** findings only, each with its origin (the findings behind it) and whether it is verified.
5. **Confirm** (`/compliance/repositories/scans/<id>/confirm`): the reviewer edits the proposal, enters the facts the code cannot establish (business purpose, jurisdiction, EU nexus, intended users) and submits. One transaction creates the `ai_systems` row (origin `repo-scan`, provenance naming the scan and commit), one component per proposed model, agent, tool, vector store and MCP server, the `repo_system_links` row with each field's origin, and a first screening pre-filled only as below. Nothing reaches the inventory without this submit.
6. **Screen**: the app opens the existing screening wizard on the new system. Downstream — obligations, key dates, gap analysis, remediation — works exactly as for any other system.
7. **Report**: *Reports* → *Repository governance assessment* (product `repo-governance-assessment`, Markdown and Word, prepared → reviewed → issued like every product).
8. **Rescan** (M11.2; *Rescan* on the repositories page or on the connection's page, `/compliance/repositories/connections/<id>`): the repository is scanned again and compared with its previous completed scan. See "Rescan and diff".
9. **Record as evidence** (M11.3; *Record as evidence for a control…* under a confirmed oversight, logging or retention finding, `/compliance/repositories/scans/<id>/evidence?finding=<id>`): the finding becomes an evidence item of a system confirmed from the repository, linked to a control the person picks or describes. See "Control observations in the evidence register".

## Scanner boundary

`lib/repo-scan` is pure: it imports no database, Next.js, service or network module and makes no request (a unit test runs a scan with fetch and outbound sockets refused and checks that it opens no connection and starts no process other than the git commands below). It reads a directory and returns a Zod-validated `ScanResult`. The service (`lib/services/repo-assessment.ts`) stores results; the actions (`app/actions/repo-assessment.ts`) resolve the workspace from the form.

The scanner never executes anything from the repository. Its only process is git (`lib/repo-scan/git.ts`) — the one process the application starts — with a fixed set of read-only, local commands:

| Command | Used for |
|---|---|
| `git ls-files -z --cached` | the files to read (git mode) |
| `git rev-parse --verify --quiet HEAD` | the commit SHA |
| `git rev-parse --abbrev-ref HEAD` | the branch |
| `git config --list -z --includes` | checking for filter drivers before `status` |
| `git status --porcelain -uno --no-renames --ignore-submodules=all` | the uncommitted-changes flag |

Every call goes through `execFile` (no shell), runs the git binary found on an absolute `PATH` entry (or `AIGL_GIT`) with `-C <root>` from a working directory outside the repository, and passes `--no-pager -c core.fsmonitor=false -c core.hooksPath=/dev/null -c core.untrackedCache=false -c core.pager=cat -c protocol.allow=never`, with `GIT_CONFIG_NOSYSTEM=1`, `GIT_CONFIG_GLOBAL=/dev/null`, `GIT_TERMINAL_PROMPT=0`, `GIT_OPTIONAL_LOCKS=0`, `GIT_CEILING_DIRECTORIES` set to the root's parent, a 10-second timeout, a 64 MB buffer and the scan's abort signal. `git status` can run a repository-defined clean filter on stat-dirty files, so it is skipped when the repository configuration defines any filter driver; the dirty flag is then *unknown* and a note says why. A directory without its own `.git` (or that git cannot read) is walked from the file system instead, and no commit is recorded.

The command-line check (`npm run repo:check -- <path> --base <rev>`, below) adds three git commands, run through the same hardened runner (`execGit` in `lib/repo-scan/git.ts`) from fixed templates in `lib/repo-scan/base.ts`; the app never runs them:

| Command | Used for |
|---|---|
| `git rev-parse --verify --quiet --end-of-options <rev>^{commit}` | resolving `--base` to a full commit SHA (`<rev>` must match `REV_PATTERN`: letters, digits and `. _ / ~ ^ -`, not starting with `-`) |
| `git ls-tree -r -l -z --full-tree <sha>` | listing the base commit's files, modes, object ids and sizes (a 120-second timeout) |
| `git cat-file --batch` | reading the selected regular-file blobs (object ids on stdin; a 120-second timeout) |

The base is never checked out. `cat-file --batch` without `--filters` or `--textconv` returns the stored bytes, so no smudge, process or textconv driver, hook or other program named in the repository's configuration (including one pulled in by `include` or `includeIf`) can run. The blobs are written under a new temporary directory, scanned there as git-listed files are (the written paths are handed to the scanner; no git runs in that directory), and the directory is deleted in a `finally`. Tree paths are untrusted: absolute paths, empty, `.` or `..` segments, `.git` segments and control characters are refused; symlinks (mode 120000) and gitlinks (160000) are skipped; excluded directories and secret files are neither read nor written; the per-file and total-bytes caps apply while extracting, and the file-count cap is applied by the scan of the written files (text files only, as for the head). The repository's HEAD, index, working tree and worktree records are not touched.

## Detectors

A detector has an id and a version (stored on every finding), the categories it can report, a path matcher and a pure `detect(file)`. The registry is `lib/repo-scan/detectors/registry.ts`; each detector has a test in `tests/unit/repo-scan-detectors.test.ts`.

| Detector | Reads | Reports |
|---|---|---|
| `manifests.npm`, `manifests.python` | `package.json`; `requirements*.txt`, `pyproject.toml`, `Pipfile` | AI SDKs and frameworks, MCP SDK, vector stores, payment SDK, logging/tracing libraries (lockfiles are not read) |
| `imports.js`, `imports.python` | TS/JS and Python source | imports of the same packages (OpenAI, Anthropic, Google GenAI, LangChain, LangGraph, LlamaIndex, CrewAI, AutoGen, Pydantic AI, transformers, Ollama, vector DBs, …) |
| `mcp.config`, `mcp.code` | `.mcp.json` and similar; code | configured MCP servers; MCP server/client construction |
| `agent-tools.declared`, `agent-tools.loop` | code | tools declared to a model (Anthropic `input_schema`, OpenAI function tools, `@tool`, MCP `server.tool`); loops that act on tool calls |
| `oversight.approval`, `oversight.kill-switch`, `oversight.logging` | code | approval-gate functions, kill switches, audit logging — always *inferred*. Since M1 (version 2): a gate is a function definition (`function`, `def`, or a `const`/`let`/`var` whose value is a function), not a variable holding a gate's answer; an approve-verb function (`approve`, `approveInvoice`, `approve_loan`) whose definition declares a return type other than a boolean performs an approval and is not a gate (`approveRefund(): Promise<boolean>`, or one with no declared type, still is); a name for data about approvals (last word `names`, `pattern`, `calls`, `status`, …) is not a gate. This deviates from the approved research plan §6.1 item 1, which said to "tighten approval-gate: to definitions that are called before a side-effecting call in the same scan"; the owner accepted the deviation. The reason: tying a gate definition to its calls would make a bypassed gate (no calls left) disappear, and the `approval-gate-bypassed` rule (EMI-99) depends on the gate staying defined. Known asymmetry: an approve-verb function whose language declares no return type (unannotated Python, plain JS) stays a gate, while `approveInvoice(): Promise<void>` does not, so the same function can change classification with a type annotation. The call-graph work in M11 revisits this. A kill-switch or AI on/off flag counts only on a line that checks it (a condition, comparison, negation, ternary, `return`, or an environment or flag-store read), not where it is declared (a schema column, a field type, `const AI_ENABLED = true`); emergency stops and circuit breakers count wherever they appear in code |
| `oversight.approval-call` | code (whole scan) | each line that calls an approval gate found by `oversight.approval` in the same scan (`approval-call:<name>`; not the gate's definition, its import or a comment; only in production files — since M1 by the context rules below, before that `tests/`, `test/`, `__tests__/`, `*.test.*`, `*.spec.*` were left out; and only gates defined in production files) — *inferred*: a call on the line does not prove it runs on every path. Run after every file is read, because a gate is usually defined in one file and called in another. At most 100 gate names are looked for; beyond that the scan's limits note how many were left out |
| `data.personal-fields`, `data.retention`, `data.payment-action`, `data.decision` | schemas; code and config | personal-data fields, retention rules (*inferred*; in JSON, YAML, TOML and INI files only a key such as `transcript_retention_days` counts, never a word in a value, since M1: a key with the word `retention`, or `retain_for`, `delete_after`, `expire(s)_after` or `keep_for`; `ttl` or `purge…` only next to a `retention`, `days` or `data` word (`data_ttl`, `purge_after_days`), so `cache_ttl`, `token_ttl` and `ttlSecondsAfterFinished` are not retention), payment calls (e.g. `stripe.refunds.create`), automated thresholds (*inferred*) |
| `env.example` | `.env.example`, `.env.sample`, `.env.template` | provider and service **key names only** |
| `deploy.container`, `deploy.ci`, `deploy.ci-env`, `deploy.model-id` | Dockerfile/compose, CI workflows, code and config | deployment surfaces, key names they pass, model ids named in code |

Categories: provider, framework, agent, tool, mcp, vector store, oversight, data, decision, logging, deployment.

**Comments and docstrings (M1).** Detectors read a code view of each file (`lib/repo-scan/detectors/comments.ts`): comments, and Python docstrings, are blanked, per language. C-like languages (JS/TS, Go, Java, Kotlin, C#, Rust, Swift, C/C++, JSON, Terraform): `//` and `/* … */` outside string literals; a block comment spans lines only when its `/*` starts the line and a `*/` follows, and a `/*` after code is a comment only up to a `*/` on the same line; in JS/TS, regex literals and template literals' `${…}` are recognised, so `/https?:\/\//` is not a comment, and because telling a regex from a division is a guess, a `//` or `/*` after any `/` on the same line is left as code. Python: `#` outside strings, and a triple-quoted string standing as a statement (a docstring); an assigned or passed triple-quoted string (`DDL = """…`) stays code, because it may be SQL. Ruby, shell, YAML, TOML, INI and Dockerfiles: `#` at the start of a line or after white space. SQL: `--` and `/* … */`. Any other file: a whole line that starts like a comment, as before. When in doubt the text stays code. A JS module specifier counts only as a string literal of its own after `from`, `import`, `require(` or `import(`, so `'import OpenAI from "openai"'` inside a string is not an import; a Python line that starts inside a triple-quoted string is not read as an import (the JS import detector reads every line, so a mis-read template literal cannot hide an import). A comment that documents a rule (`-- retention: delete after 365 days`) is therefore no longer a finding: the rule in code or configuration is.

**Context (M1).** Every finding carries a `context` from its file's path (`lib/repo-scan/context.ts`), checked in this order: **fixture** — a directory `fixtures`, `fixture`, `__fixtures__` or `testdata`; **test** — a directory `test`, `tests`, `__tests__`, `__mocks__`, `spec`, `specs` or `e2e`, or a test file by name (`*.test.*`, `*.spec.*`, `*_test.go`, `*_test.py`, `test_*.py`, `conftest.py`, `*_spec.rb`, `FooTest.java` and the like); **docs** — a top-level directory (the first path segment) `docs`, `doc`, `documentation` or `examples`, or a Markdown, MDX, reStructuredText or AsciiDoc file, README or CHANGELOG; **production** — everything else. Segments match whole, so `src/contest.ts` and the Java package `com/example/` are production. Test and fixture directories count at any depth; docs directories only at the repository root, because deeper down such a folder is usually source or a route (`app/docs/assistant/route.ts` in a Next.js App Router project is production). The context is a path convention (*inferred*): it says what a file is for, not whether it ships. A dependency in `package.json`'s `devDependencies` is production by this rule. Findings in tests, fixtures and docs are kept and listed; they only lose weight in the significance table (below). The app derives a stored finding's context from its path (it is not a column of `repo_findings`); TIDE stores the context its checker reported (`tide_changes.context`, migration `0019`).

**Versions.** M1 bumped every detector that reads the code view to version 2, and `SCANNER_VERSION` to `repo-scan-0.3.0`. The first rescan after the upgrade therefore shows those findings as *changed* (detector version), so their earlier reviews are not carried forward and need a person's review again, and a logging finding shows once as a medium `deploy-logging-changed` change.

## Findings: basis and status

- **Basis** `observed` — a literal match (an import, a dependency, a declared tool); `inferred` — a heuristic on names (an approval gate inferred from `approveRefund`). An inferred finding never shows that a control is enforced.
- **Status** starts as the basis (`observed` / `inferred`, i.e. unreviewed) and becomes `confirmed`, `rejected` or `needs_clarification` only by a person's review, with the reviewer, the time and the note recorded — or, from M11.2, by carrying an earlier review forward to an unchanged finding (below). **Stale** is never stored: a finding the repository's latest completed scan no longer sees (*not seen in scan #N*), or sees changed — evidence, line, detector version, basis or confidence (*changed in scan #N*) — is *shown* as stale in its own scan's view and in the report, next to its review status, which is kept. Automated scans never change a review, following the rule in `docs/SOURCE_POLICY.md`: automation records evidence, a person decides.
- **Fingerprint** — detector, subject and path (not the line), so a later scan can match the finding even when its line moves.
- A finding stores a path, a line range and a snippet of at most 200 characters, redacted before it is cut. No source code is stored.

## From findings to the inventory

Proposed fields (from confirmed findings only): provider, model type, tools and actions, approval gates, autonomy level (proposed as *acts after a person approves* only when the code both acts and has an approval gate, and always marked unverified), data categories, sub-processors, and components. A field is **verified** when every finding behind it is confirmed and observed. On submit, a field the reviewer kept (compared after normalising line endings and trimming) is recorded as `{origin: "finding", findingIds, verified}`; a field the reviewer changed or entered is `{origin: "user"}`. That record is a confirm-time snapshot: a later review never changes it or the `ai_systems` row. Where origins are shown (the scan page and the report), `verified` is recomputed from the backing findings' current status, and a field whose backing finding is no longer confirmed is flagged "backing finding F<id> now rejected - re-check this field" (or *needs clarification*).

Never proposed from code: business purpose, jurisdiction, EU nexus and its basis, intended users, deployment context, decision-making role, the organisation's role, affected persons, sector.

### Screening pre-fill

`repoScanAnswers()` (`lib/repo-scan/group.ts`) answers only technical facts a confirmed finding backs, only ever with *yes* (absence from a scan proves nothing), and the screening is saved with the note "Pre-filled from repo scan — confirm each answer". Every screening question and its mapping:

| Question | Group | Pre-filled from a repository scan |
|---|---|---|
| `nx_placed_in_eu` | scope | never |
| `nx_deployer_in_eu` | scope | never |
| `nx_output_in_eu` | scope | never |
| `is_ai_system` | scope | never |
| `excluded_scope` | scope | never |
| `role_provider` | roles | never |
| `role_deployer` | roles | never |
| `role_modified` | roles | never |
| `p_manipulation` | prohibited | never |
| `p_vulnerability` | prohibited | never |
| `p_social_scoring` | prohibited | never |
| `p_crime_prediction` | prohibited | never |
| `p_face_scraping` | prohibited | never |
| `p_emotion_work_edu` | prohibited | never |
| `p_biometric_categorisation` | prohibited | never |
| `p_realtime_rbi` | prohibited | never |
| `p_intimate_csam` | prohibited | never |
| `hr_annex_i` | high_risk | never |
| `hr_annex_iii_area` | high_risk | never |
| `hr_annex_iii_listed` | high_risk | never |
| `hr_profiling` | high_risk | never |
| `hr_derogation` | high_risk | never |
| `t_interacts` | transparency | never |
| `t_synthetic` | transparency | never |
| `t_emotion_biometric` | transparency | never |
| `t_deepfake` | transparency | never |
| `g_is_gpai_model` | gpai | never |
| `g_built_on_gpai` | gpai | yes — when a confirmed provider finding names a hosted general-purpose model vendor (Anthropic, OpenAI, Google, Mistral, Cohere, AWS Bedrock) or a confirmed model id from one |
| `d_personal_data` | privacy | yes — when a confirmed personal-data field finding exists in a schema |
| `d_solely_automated` | privacy | never |
| `d_special_categories` | privacy | never |
| `s_consumer_credit` | sector | never |
| `us_nexus` | us_federal | never |
| `us_ai_claims` | us_federal | never |
| `us_credit_decisions` | us_federal | never |
| `us_consumer_reports` | us_federal | never |
| `us_payments` | us_federal | yes — when a confirmed payment-action finding exists (counts only once a person answers us_nexus yes) |
| `us_securities` | us_federal | never |
| `us_financial_customer_data` | us_federal | never |
| `us_legal_services` | us_federal | never |
| `us_co_consequential` | us_state | never |
| `us_ca_admt` | us_state | never |
| `us_biometric` | us_state | never |
| `us_nyc_employment` | us_state | never |

## Rescan and diff (M11.2)

A rescan creates a new scan of the same connection (nothing earlier is changed) and compares it with the connection's **previous completed scan**. The comparison (`lib/repo-scan/diff.ts`, pure) is recomputed on read wherever it is shown; only the carried reviews are stored.

**Matching.** Findings are grouped by fingerprint (detector, subject, path). Within a group they are paired in three passes, so a moved line is never a new finding: same line range and evidence; then same evidence on another line; then what is left, in line order. Unpaired findings are **added** (only in the newer scan) or **removed** (only in the older one). A pair is **unchanged** when line range, evidence, detector version, basis and confidence are all equal; otherwise it is **changed** and lists what differs (line moved, evidence changed, detector version, basis or confidence changed). A different path or detector is a different finding.

**Carried reviews.** A reviewed finding's decision (confirmed, rejected, needs clarification — with its note, reviewer and time) is copied to the matching **unchanged** finding in the new scan, which records the earlier finding (`repo_findings.carried_from_finding_id`, migration `0012`) and is labelled *carried from scan #N*. A review is never carried across a changed finding: a moved line or edited evidence is re-reviewed. Added and changed findings start unreviewed. The scan's notes record the counts and how many reviews were carried.

**Stale.** A finding the latest completed scan no longer sees is shown as *Stale — not seen in scan #N*, and one it sees changed as *Stale — changed in scan #N*, in its scan's page (and its stale count) and in the report's findings table. Its stored status and review stay as they were, and so does every inventory record confirmed from it.

**Governance significance.** Every difference gets a level from a fixed table (`SIGNIFICANCE_RULES`), checked in order; the first rule that applies sets the level, anything else is low. *New* means the subject appears in no production file of the older scan; *removed* means it appears in no production file of the newer one — so an import that merely moves to another file is low.

**Context first (M1).** Before the table, a difference in a test, fixture or documentation file (the finding's context, above) is **low** with rule `non-production` ("Test, fixture or documentation context: never above low"), whatever the table would say. Test, fixture and docs findings also do not count toward *new*, *removed* or a gate's call-site count. So a provider that only a test used before is still a new provider when production code starts calling it, and a production kill switch removed is still removed while a test mentions one. A finding stored before M1 has no context; its path gives it.

| Rule | Level | Applies to |
|---|---|---|
| `payment-new` | high | an added `action:payment` or `payments:*` subject that is new |
| `provider-new` | high | an added provider subject (not a `model:` id) that is new — a new model provider |
| `agent-tool-new` | high | an added `tool:*`, `action:*` or agent subject that is new — a new agent, tool or external action |
| `approval-gate-bypassed` | high | a removed `approval-call:<name>` call site while the gate `approval-gate:<name>` is still defined in the newer scan and the newer scan has fewer call sites of it than the older one — the action no longer goes through the gate. Calls outside production files are not recorded, so a new test calling the gate cannot mask a dropped production call. A call that only shifts lines within its file is a changed pair (low) |
| `oversight-removed` | high | a removed oversight subject (approval gate, kill switch) that no longer appears in any production file; not a gate call site (when the gate definition goes too, the definition is the high change and the dropped call is low) |
| `personal-data-new` | high | an added `personal-data:*` subject that is new — a new personal-data category |
| `approval-call-moved` | medium | a removed `approval-call:<name>` call site while the gate is still defined and the newer scan has as many call sites as the older one — the call moved to another file or was replaced by a call elsewhere; check the old path still goes through a gate (a count cannot tell a move from a bypass plus an unrelated new call). Also a changed `approval-call:<name>` pair whose evidence changed, gate still defined: within one file call sites are paired by position, so a dropped call plus a different call added in the same file shows as one changed call. Matching is by count and position, not call flow: this is a review signal about whether the action is still gated, not proof either way. Since M1 the test exclusion follows the context rules, so Python and Ruby test conventions (`test_*.py`, `*_test.py`, `spec/`, `*_spec.rb`) are excluded too and a new call there no longer masks a dropped production call |
| `model-changed` | medium | a `model:` id added or removed (a changed model id or version shows as one removed and one added) |
| `mcp-new` | medium | an added MCP subject that is new — a new MCP server or SDK use |
| `deploy-logging-changed` | medium | any added, removed or changed deployment or logging finding |
| other | low | everything else, including moved lines and evidence edits |
| `non-production` | low | (checked before the table, M1) any difference in a test, fixture or documentation file |

**Reassessment proposed.** When the scan a system was confirmed from and the connection's latest completed scan differ by at least one high or medium change, the system page, the connection page and both scans' pages show a *Reassessment proposed* panel listing those changes, and the system's screening is flagged through the existing re-screen flag (`repoRescreenReasons`, a sibling of `rescreenReasons` in `lib/services/obligation-catalogue.ts`; it also marks the screening *outdated* on the matter dashboard). This is a proposal only: the `ai_systems` row, its components, its field origins and its screening are never changed by a rescan. The person decides — updating the record if needed and re-running the screening; once the screening is saved after the later scan, the panel shows as *considered* and the re-screen reason clears. The proposal is open only while high or medium changes exist between the latest completed scan that finished before the latest saved screening (the confirm-time scan when none did) and the latest completed scan, so a later rescan without further such changes does not reopen it. While the proposal is open, the changes it lists — in the re-screen reason, the panel, its *See every change* link and the report — are exactly the high and medium changes in that same range (since the scan before the last screening), so the change that reopened it is always the one shown; once considered, the panel lists the changes since the confirm-time scan; a system with no screening gets no repository re-screen reason.

**Where to see it.** The connection page lists the scan history with *Compare with previous* for each completed scan (`/compliance/repositories/scans/<id>/diff`, or `?base=<earlier scan>`), grouped by significance with the unchanged findings counted. The report adds **Changes since previous scan**: the scan the system was confirmed from against the latest completed scan when the repository has been scanned again since (otherwise that scan against the one before it), with the reassessment state and every difference.

## Control observations in the evidence register (M11.3)

A confirmed finding that shows a control in the code can be recorded as evidence for that control. Only a person does this, one finding at a time; nothing is created, linked or changed automatically.

- **Which findings.** Category `oversight` (approval gates, kill switches), category `logging` (audit logs, logging and tracing libraries) and the `retention` subject of category `data` (retention, deletion and purge logic) — `isControlObservation` in `lib/services/repo-assessment.ts`. The finding must be **confirmed**, and the system must have been confirmed into the inventory from a scan of the same repository (any of its scans).
- **The control.** The person picks a control in the system's scope (its own or an organisation-level one), or describes a new control, which is created for the system through the existing `addControl` (status chosen on the form, linked to no obligation until the person links it). Without either, nothing is recorded.
- **The item** (`recordFindingAsEvidence`): kind *Source code (technical observation)*; location type `external` with location `repo:<connection id>@<full 40-character commit SHA>:<path>#L<start>-L<end>` (`nogit` in place of the SHA for a file-system scan) — the stable identifier, unaffected by the connection's free-text label; wherever it is shown (evidence register, record-as-evidence page, system report, repository governance assessment) the connection label and a 12-character SHA are shown beside it (`repoSourceLabel`); the scan's date; provider *Repository scan #N (scanner version)*; and a description that starts with **"Technical presence observed in source at this commit; operational effectiveness and legal sufficiency not established."**, then names the finding, detector, basis, commit and reviewer and quotes the redacted snippet. Its provenance is stored in three columns of `evidence_items` (migration `0013_m11_3_repo_evidence`): `origin` (`repo-scan`; `user` for every other item), `repo_scan_id` and `repo_finding_id` — plain integers, not foreign keys, so the item outlives its scan. The audit row and backups carry them like every other column. The same finding cannot be recorded twice for one system; edit the item to link further controls.
- **Re-check, never delete** (`evidenceRecheck` in `lib/services/repo-evidence-state.ts`, computed on read). An item is flagged for re-check when its backing finding is no longer confirmed (*backing finding F3 now rejected*), is stale in the repository's latest completed scan (*not seen in scan #N* / *changed in scan #N*), when the same, unchanged finding in the latest scan was reviewed as something other than confirmed, or when the finding no longer exists. The flag shows in the evidence register and in the gap analysis; the item, its links and the control are kept until a person edits or removes them.
- **Gap analysis.** A repo-scan item counts as evidence for `hasEvidence`, so it clears the high "no evidence" finding for an operating control — the gap analysis has no separate test that requires operational evidence, so there is nothing else for it to satisfy or fail. It is labelled instead: an implemented or tested control whose only evidence is repo-scan items (and whose own evidence field is empty) gets a **low** substantive finding *evidence technical only* ("technical presence only … not that it operates effectively or meets the legal requirement"), and a control linked to flagged items gets one **medium** substantive finding *evidence recheck* listing every flagged item and its reasons. Both are listed under each obligation the control addresses, or under the control when it addresses none; under a voluntary obligation they are capped at **low** and marked "Voluntary commitment, not a legal gap", like every other finding (`systemGapView`, `repoEvidenceGaps` in `lib/services/compliance.ts`).
- **Reports.** The repository governance assessment has a *Technical control observations* section (each item with its finding, location, controls and status, under the caveat); the system report's evidence register and control tables mark these items *technical presence only*.

## GitHub repositories (M11.4a)

Decision (owner, 2026-12-01, EMI-83): GitHub repositories are fetched by a command-line step into a local cache, and the app scans that folder; the app server stays offline. M11.4a covers public repositories; private repositories (a read-only token kept in the macOS keychain, never in the database, logs or exports) are M11.4b, below.

```
npm run repo:fetch -- https://github.com/<owner>/<repo> [--matter <slug>] [--max-mb <n>]
```

- **What it accepts.** Only `https://github.com/<owner>/<repo>`, optionally ending in `.git` (`parseGithubUrl` in `lib/repo-fetch/github.ts`). Any other scheme (http, ssh, `git@…`, `git://`, `file://`), host (including look-alikes and subdomains), credentials or user name, port, query, fragment, deeper path, trailing slash, percent-encoding, whitespace inside or control character is refused before git runs, with exit code 2.
- **How it clones.** `git clone --quiet --depth 1 --single-branch --no-recurse-submodules --no-tags -- <url> <temp>`: one commit of the default branch. Through `execFile` (no shell), with the git binary from an absolute `PATH` entry (`AIGL_GIT` may name it), from a working directory outside the cache, with `-c core.hooksPath=/dev/null -c core.fsmonitor=false -c core.symlinks=false -c credential.helper= -c transfer.fsckObjects=true -c protocol.allow=never -c protocol.file.allow=never -c protocol.https.allow=always` and `GIT_CONFIG_NOSYSTEM=1`, `GIT_CONFIG_GLOBAL=/dev/null`, `GIT_TERMINAL_PROMPT=0`, empty `GIT_ASKPASS`/`SSH_ASKPASS`, `GIT_LFS_SKIP_SMUDGE=1`. So: no hook, fsmonitor, filter or credential helper can run (none is configured, and a cloned repository brings no hooks), symlinks are checked out as plain files (and `core.symlinks=false` is saved in the cached copy, so a scan does not report them as changes), no transport but https is possible (a redirect to another scheme fails), no prompt appears and no stored credential is offered: the clone is anonymous. A 5-minute timeout and a size cap (200 MB by default, `--max-mb` to change it; the clone folder is measured while git writes and git is stopped once it is over) abort it; the partial folder is deleted either way.
- **Where it goes.** Each workspace has its own cache, `repo-cache/<owner>__<repo>/` (lower-cased) in the folder holding the workspace's database (`workspaceRoot`): `<data>/repo-cache/` for the study database, `<matters>/<slug>/repo-cache/` for a matter, so deleting the matter deletes its copy and a fetch for another workspace never changes it. `npm run data:relocate` copies these folders with the databases, and the connection resolves to the copy. While the data still lives in `data/local/` (before relocation) the cache is inside the checkout; `data/local` is git-ignored and excluded from type checking and lint. The clone is made in a temporary folder inside the cache and moved into place only when complete, so a failed fetch leaves the previous copy as it was. Its `origin` is set to the public URL afterwards.
- **Re-fetch.** Running the command again makes a fresh shallow clone and replaces the cached copy, then updates the connection. This is used instead of `fetch` + `reset` in the old copy: the result is the same tip of the remote's (possibly changed) default branch, no state accumulates in the cache, and anything changed locally in the cached copy is discarded.
- **What it records.** In the study database, or with `--matter <slug>` in that matter's file (an unknown or closed matter is refused before anything is fetched), a repository connection of kind `github` (`registerGithubConnection` in `lib/services/repo-assessment.ts`): label `<owner>/<repo>`, `local_path` the cached copy's path relative to the workspace folder, e.g. `repo-cache/<owner>__<repo>` (the real path is checked like a local path, including `AIGL_REPO_ROOTS`, and must lie inside the workspace folder; scans, pages and reports resolve it against the folder the database is in, `connectionPath`), `source_url` the repository URL (`https://github.com/<owner>/<repo>`, never with credentials), `default_branch`, `fetched_commit_sha` and `fetched_at` (migration `0014_m11_4_github_connections`). A second fetch of the same URL (GitHub names are case-insensitive) updates that connection; an audit row records each change. `AIGL_REPO_ROOTS` and the check that no other connection in the workspace uses the cache folder (`checkGithubConnection`) run before git does, so a refusal leaves the cached copy as it was. No credential is stored: the URL pattern refuses user information, and for a public repository no token is read at all. A private repository's token stays in the keychain (next section).
- **In the app.** The repositories page and the connection page show a GitHub connection's URL, branch, commit, fetch date and the exact command to refresh it. *Scan now*, *Rescan*, review, confirmation, diffs, evidence and reports work exactly as for a local repository: the scanner reads the cached folder with the same hardened, offline git. A rescan without a re-fetch scans the same commit again.
- **Network boundary.** `lib/repo-fetch/` is imported only by `scripts/repo-fetch.ts`; the import-graph test in `tests/unit/source-freshness.test.ts` fails if any page, route, action or component reaches it, as it does for the source refresh. The service's registration function does not import it either (not even for types).
- **Tests.** `tests/unit/repo-fetch.test.ts`: URL accept/refuse cases; that a `file://` remote is refused under the default hardening; and, through a test seam (`transport`: the clone source and an extra allowed protocol, passed only by tests and not reachable from the command line), a clone from a local bare repository — the cache folder, default branch, commit, shallow depth, re-fetch replacing the copy, the size cap keeping the previous copy, no tags, symlinks checked out as plain files, no submodule checked out, no template hook or smudge filter from the user's git configuration run, separate caches per workspace, a matter's copy following it through `npm run data:relocate` (the scan reads the relocated copy after the old folder is deleted), the pre-clone `AIGL_REPO_ROOTS` and same-folder refusals leaving the cache unchanged, registration, update, credential-free records, `AIGL_REPO_ROOTS`, and a scan of the registered connection (one containing a symlink scans with no uncommitted changes). `tests/e2e/repo-github.spec.ts` runs the CLI's entry point the same way, then shows and scans the connection in the app. Tests never contact github.com.

## Private repositories (M11.4b)

Decision (owner, 2026-12-01, EMI-83/EMI-88): a private repository is fetched with a read-only GitHub token kept in the macOS keychain, never in the database, logs, reports, exports or client code.

```
npm run repo:token -- set        # reads the token from stdin; never from the command line
npm run repo:token -- status     # whether one is stored and its kind; never the token
npm run repo:token -- clear
npm run repo:fetch -- https://github.com/<owner>/<repo> [--matter <slug>]
```

- **Which token.** A fine-grained personal access token limited to the repositories you want to assess, with only *Contents: Read-only* and *Metadata: Read-only* (GitHub adds the latter) and no other permission. GitHub offers no way to verify a fine-grained token's other permissions, so keeping the rest at *No access* is up to you; the fetch checks only that the token cannot write repository contents (below). Only fine-grained tokens (`github_pat_…`) are accepted. A classic token (`ghp_…`) needs the `repo` scope — which can write — to read any private repository, so `set` refuses it, as does a fetch or `status` that finds one in the keychain, with a message asking for a fine-grained token. OAuth, app and server tokens are refused by shape.
- **Where it is kept.** The macOS keychain, as a generic password with service `ai-governance-lab.github` and account `read-only-token` (`lib/repo-fetch/token.ts`). `/usr/bin/security` runs through `execFile` (no shell); `set` sends the `add-generic-password` command on stdin (`security -i`), so the token never appears in argv, where any local user could see it with `ps`, and reads the item back, because `security -i` exits 0 even when the command it ran failed. `set` reads the token without echo at a terminal, or from a pipe (`pbpaste | npm run repo:token -- set`); a token given as an argument is refused (exit 2). There is no other token source (no environment variable). On a system other than macOS `repo:token` refuses, and `repo:fetch` refuses a private repository with a message saying so; a public one is still fetched anonymously. `repo:token` makes no network request.
- **When it is used.** `repo:fetch` first asks the GitHub API anonymously for the repository (`GET https://api.github.com/repos/<owner>/<repo>`, `lib/repo-fetch/github-api.ts`). A public repository is cloned anonymously exactly as in M11.4a and the token is not read. Otherwise the token is read; with none stored the command stops before cloning with *store a read-only GitHub token first: npm run repo:token -- set*.
- **The contents-write check, before every private clone** (`checkReadOnlyAccess`). It refuses a token that can write the repository's contents; it does not, and cannot, verify the token's other permissions (issues, pull requests, administration, actions, …). The token is sent only to `https://api.github.com`, as a Bearer header. No API request follows a redirect: a 301/302/307/308 (a renamed or transferred repository) stops the command with *the repository was renamed or moved; fetch it under its new URL* — for the anonymous public check too, so a renamed public repository gets that message rather than a network error.
  - GitHub reports no scopes for a fine-grained token, so the repository's `permissions` are read. A token never has more access than its user, so `push: false` (and no `admin` or `maintain`) rules out contents writes. When the user could push, the token itself is probed with a contents write that cannot succeed: `POST /repos/<owner>/<repo>/git/refs` with an empty JSON body. A token allowed to write contents gets 422 (the body is invalid) and is refused; one that cannot gets 403 (or 404) and passes, unless that answer is a rate limit (a `retry-after` header, or `x-ratelimit-remaining: 0`), which refuses with *try again later*; any other answer refuses. The empty body cannot create a ref. That GitHub checks the token's permission before validating the body is how its API is documented to behave, not something these tests can show against the real service (they stub it); a wrong assumption fails closed (a contents-read-only token refused), never open.
  - A token GitHub rejects (401) or that cannot see the repository is refused with a message naming the repository; nothing is cloned.
- **How git gets it.** As command-scope configuration in git's environment — `GIT_CONFIG_COUNT=1`, `GIT_CONFIG_KEY_0=http.https://github.com/.extraHeader`, `GIT_CONFIG_VALUE_0=Authorization: Basic <base64 of x-access-token:<token>>` — so only requests to github.com carry it, and `-c http.followRedirects=false` so it never follows a redirect (a renamed repository must be fetched under its new name). Not in argv, not in the clone URL, not in `.git/config`: the cached copy's `origin` is the plain `https://github.com/<owner>/<repo>.git`, as for a public repository. Environment variables are readable only by the same user (and root), unlike argv. The other hardening is M11.4a's.
- **What never contains it.** Error text from git or the API passes through `redactToken` (the token and its Basic encoding) and the scanner's `redact` (every GitHub token shape); the connection row, audit log, backup JSON, matter export and the reports built from them hold only the repository URL. `lib/repo-fetch/` (fetcher, API check and keychain code) is reachable only from `scripts/repo-fetch.ts` and `scripts/repo-token.ts`; the import-graph test fails if any page, route, action or component reaches it, so the token code cannot end up in the server or client bundle.
- **Removing a connection deletes its cached copy.** *Remove and delete cached copy* on the repositories page (`removeConnectionAndCache` in `lib/services/repo-assessment.ts`) deletes the copy and removes the connection in one step; scans, findings and links are kept for the record, as for any removed connection. The copy is deleted only when it is a real directory directly inside the workspace's `repo-cache/` folder named `<owner>__<repo>`, checked on real paths, with neither it nor `repo-cache/` a symlink; otherwise nothing is deleted or removed. A local connection's folder is never touched. The files go first, so a failed delete leaves the connection listed.
- **Tests.** `tests/unit/repo-fetch-private.test.ts` (keychain and GitHub API stubbed; a fictional token planted): token shapes (classic tokens refused with the fine-grained instruction) and redaction; the keychain store sends the token on stdin only, reads it back, maps "not found", refuses a stored classic token and refuses off macOS; a redirect from the API (a local HTTP server answering 301) is reported as a renamed repository and not followed, with or without a token; the read-only check (`push: false` accepted with GET requests only; the write probe — 422 refuses, 403 passes unless rate-limited (`retry-after` or `x-ratelimit-remaining: 0` refuses), anything else refuses; an unseen repository refused); git receives the token as an `Authorization: Basic` header (a local HTTP server records it) and the clone's error text does not contain it; a stub git (`AIGL_GIT`) records the argv and environment of the real clone call: neither the token nor its encoding is in argv, both reach git only through `GIT_CONFIG_*`; no file in the cached copy contains the token or its encoding and `.git/config` has no header; the CLI clones a public repository without reading the token store, stops a private one without a token, with a write-capable token or off macOS before cloning; a private fetch, record and scan (study database and matter) after which neither the audit log, the backup JSON, the matter export, the command's output nor any file under the data directory (databases included) contains the token; removal deletes only the cached copy, refuses a recorded path outside `repo-cache/` or a symlinked copy, and leaves a local folder alone; `repo:token` set/status/clear without printing the token, refusal of a classic token, of a token in argv and off macOS. `tests/e2e/repo-github.spec.ts` removes the fetched connection in the app and checks the cached copy is gone. `security -i` was checked by hand against a temporary keychain (store, read back, update; a failing command also exits 0).

## Command-line check for pull requests (M11.6a)

`npm run repo:check -- <path> [--base <rev>] [--fail-on high|medium|low] [--markdown <file>] [--json]` runs the same deterministic scanner from the command line (`scripts/repo-check.ts`, `lib/repo-scan/check.ts`). A relative `<path>` or `--markdown` file resolves against the directory `npm` was run from (`INIT_CWD`), not the AI Governance Lab folder. It opens no database, makes no network request and posts nothing: it prints, and writes the one file `--markdown` names.

- **Head.** The repository at `<path>` is scanned as the app scans it: in git mode the tracked files are read from the working tree, so in a clean CI checkout that is the head commit; uncommitted changes are included and a warning says so.
- **Base.** With `--base`, the revision is resolved to a commit, its regular files are read from git's object store into a temporary directory (never checked out), scanned with the same caps and recorded under that commit's SHA, and the directory is deleted (see "Scanner boundary"). The two scans are compared with the M11.2 diff (`diffFindings`) and graded by the same `SIGNIFICANCE_RULES` table, so the CLI and the app's diff view agree on every change and its level. Without `--base` the command reports the scan only (findings by category).
- **Exit code.** `0` — no change at or above the threshold (or no `--base`); `1` — at least one change at or above it; `2` — a usage or scan error (a path that is not a directory, a `--base` that is not a commit, `--base` on a directory without its own `.git`, a base commit git cannot read, a cancelled scan). The threshold is `--fail-on`, `high` by default: a removed approval gate or kill switch, a new model provider, agent, tool, external or payment action, or a new personal-data category fails the check; `--fail-on medium` also fails on a changed model id, a new MCP server, or a deployment or logging change. A change in a test, fixture or documentation file is always low (M1), so it fails only `--fail-on low`. `--json` gives each change and finding its `context`.
- **Outputs.** A human-readable summary on stdout (`--json` prints machine output instead: the scans, counts, threshold, exit code and every change with its rule). `--markdown <file>` writes a comment body for a CI job to post or attach: it starts with the marker `<!-- aigl-repo-check -->` (so a job can find its earlier comment), lists every high and medium change and at most 50 low ones, and ends with the caveat that this is a static signal, not a compliance determination.
- **Untrusted content.** Every repository-derived string printed or written (paths, subjects, evidence, notes) is redacted again with the scanner's redactor and stripped of control characters (no terminal escapes or line breaks); in Markdown it is an inert code span. `.env` and other secret files are never opened, as in the app.
- **Limits.** A scan that hits a cap is incomplete, so its comparison can show changes that are not real: each cap hit is printed as a warning (and in the Markdown). Absence of a finding proves nothing; a passing check is not evidence that a control exists.

### Sample GitHub Actions workflow

Documentation only: this repository has no such workflow. It checks the pull request out with full history (so the base commit is present), runs the check from a checkout of AI Governance Lab, and keeps the Markdown as an artifact and on the run's summary page; a failing check (exit code 1) fails the job. Posting the summary as a pull-request comment is the workflow's choice, and needs `pull-requests: write`.

```yaml
name: AI governance check
on: pull_request
permissions:
  contents: read
jobs:
  repo-check:
    runs-on: ubuntu-latest
    steps:
      - name: Check out the pull request (full history, so the base commit is present)
        uses: actions/checkout@v4
        with:
          path: target
          fetch-depth: 0
          persist-credentials: false
      - name: Check out AI Governance Lab
        uses: actions/checkout@v4
        with:
          repository: <owner>/ai-governance-lab   # where your copy of this repository lives
          path: aigl
          persist-credentials: false
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm ci
        working-directory: aigl
      - name: Compare the pull request with its base
        working-directory: aigl
        env:
          BASE_SHA: ${{ github.event.pull_request.base.sha }}
        run: npm run -s repo:check -- "$GITHUB_WORKSPACE/target" --base "$BASE_SHA" --markdown "$RUNNER_TEMP/repo-check.md"
      - name: Show the summary on the run page
        if: always()
        run: if [ -f "$RUNNER_TEMP/repo-check.md" ]; then cat "$RUNNER_TEMP/repo-check.md" >> "$GITHUB_STEP_SUMMARY"; fi
      - name: Keep the summary
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: repo-check
          path: ${{ runner.temp }}/repo-check.md
          if-no-files-found: ignore
      # Optional: post it on the pull request (needs `permissions: pull-requests: write`;
      # a pull request from a fork gets a read-only token, so post from a separate
      # workflow_run workflow that downloads the artifact instead).
      # - name: Comment on the pull request
      #   if: always()
      #   env:
      #     GH_TOKEN: ${{ github.token }}
      #     PR: ${{ github.event.pull_request.number }}
      #   run: gh pr comment "$PR" --repo "$GITHUB_REPOSITORY" --body-file "$RUNNER_TEMP/repo-check.md"
```

The base SHA is passed through an environment variable, never interpolated into the script. Filter drivers (LFS included) are never run for the base: LFS-tracked files are scanned as their pointer files there.

## Model assist (M11.5)

Optional, off by default, and outside the app: `npm run assist -- <scan-id> --task group|describe|questions [--matter <slug>]` sends one scan's finding metadata and redacted snippets (never whole files, review notes or repository names) to Claude after printing the exact request and getting the user's confirmation, and stores the reply as pending suggestions labelled model-generated on the scan's page. Accepting a group or question appends it to the named findings' review notes without changing their review status; accepting a description (model type, tools and actions, documentation only) writes that field of the inventory record the scan was confirmed into and sets the field's origin to `model`, with the suggestion number, who accepted it and when; a field that already holds other text is replaced only when the person chooses **Replace** after seeing both texts. Wherever field origins are shown (scan page, system page, repository governance assessment, system report) such a field is labelled *model-drafted, accepted by &lt;name&gt;* while it still holds the accepted text, and *model-drafted, edited by &lt;name&gt;* once a person has changed it (the last audited change of that field). Nothing else is ever set from model output. The API key lives only in the macOS keychain (`npm run assist:key -- set`). Full description of what is sent, the caps and the tests in `docs/ARCHITECTURE.md` ("Model assist").

## Threat model

The scanner treats every repository as hostile. Each mitigation is tested by its effect in `tests/unit/repo-scan-hostile.test.ts` on a fixture built at test time (`tests/fixtures/repos/hostile`).

| Threat | Mitigation |
|---|---|
| Code execution via the repository | Nothing from the repository is run, installed or imported. Git as above: fixed commands, no shell, fsmonitor and hooks overridden, no system/global config, status skipped when filter drivers exist, git binary from an absolute PATH entry. Tested with a `.git/config` whose fsmonitor and clean filter create sentinel files (a control run with plain git proves both are live). |
| Evading the check by where code lives, or by hiding it from the comment lexer (M1) | **Known limit, not mitigated.** Context comes from the path alone (`lib/repo-scan/context.ts`), so an author who puts real agent or payment code under a directory named `fixtures/`, `tests/` or `__mocks__/`, or under the top-level `docs/`, and imports it from production code gets those findings rated low, and a pull request with `--fail-on high` passes. Telling that apart needs to know that production code imports the file (reachability, research plan M11); until then a reviewer sees the findings listed with their context. The comment lexer (`lib/repo-scan/detectors/comments.ts`) is a heuristic, not a parser; it is built to fail toward reading text as code: a block comment spans lines only from the start of a line and when a `*/` follows, a string spans lines only when its closing quote follows, JS regex literals and template `${…}` are recognised, and the JS import detector reads every line whatever the lexer thinks of it. A deliberately misleading file can still make it blank a line it should have read. It reads each line once, so its time is linear in the file's size (tested on a hostile file of 20,000 one-line docstrings and on 4,000-character lines full of `/`, unclosed regex classes or unclosed `/*`). Like every name heuristic here, the scanner is a review signal against honest mistakes, not a barrier against a determined author. |
| Prompt injection in comments or docs | The scanner is deterministic: no model reads repository content while scanning. The opt-in model assist (M11.5) sends only finding metadata and redacted snippets of at most 200 characters, inside a JSON data block, under a system prompt that treats them as untrusted data; its reply is schema-validated, may name only findings it was sent, is stored as `model` suggestions and changes nothing until a person accepts it, and even then never sets a review status or a legal answer. Evidence is rendered as text (React escapes it; Markdown reports render repository-derived text, including the review history's record and change columns, as inert code spans). MCP server names and CI workflow paths outside a plain character set become `(unusual name)` / `(unusual path)` in finding subjects. **Rule for any later model work:** repository content is untrusted data, never instructions; it goes to a model only inside clearly delimited data blocks, model output is labelled `model`, schema-validated, and never sets a review status, a legal answer or an inventory field without a person's confirmation. |
| Path traversal and symlinks | The root is resolved to its real path; every path segment is `lstat`ed and symlinks are never followed (recorded as skipped); a path whose real path leaves the root, or that contains a control character, is refused. |
| Secrets leaking into the database or reports | `.env*` (except `.example`/`.sample`/`.template`), keys, certificates, `id_*`, credential and service-account files are never opened; example env files give key names only. Every snippet is redacted (Anthropic, OpenAI, GitHub, AWS, Slack, Stripe, Google keys, JWTs, private-key blocks, `name = value` secrets, long random strings) before it is cut to 200 characters. Tested with planted fake secrets through the database, the backup, the report and the audit log. |
| Huge or binary repositories | Caps: 20,000 files, 1 MB per file, 50 MB read in total, 60 s wall clock, 2,000 findings, 4,000 characters per line seen by detectors; an abort signal cancels. Dependency and build directories (`node_modules`, `.venv`, `dist`, `build`, `.next`, `vendor`, …) and binary files (NUL byte) are skipped. Every cap hit is recorded on the scan. |
| Untrusted path input | Absolute path only, real path, must be a directory, optional `AIGL_REPO_ROOTS` allowlist; the stored real path is re-checked on every scan (a swapped symlink fails the scan). Writes only in an open workspace (`workspaceFromForm`). |
| GitHub token leaking (M11.4b) | Kept only in the macOS keychain; passed to `security` on stdin and to git in environment configuration, never argv, URL or `.git/config`; sent only to api.github.com and github.com; refused unless GitHub shows it cannot write repository contents (its other permissions cannot be verified, so the setup asks for Contents and Metadata read-only only); redacted from every error; `lib/repo-fetch/` unreachable from the app. Tested with a planted token through the database files, audit log, backup, matter export, cached copy and command output. |
| Overclaiming | A dependency is never presented as a deployed AI system. Every proposed field carries its origin and verification; legal questions are never pre-filled; the report states the scan's limits and carries "Draft for review by counsel — not a certification." |

## The report

`repo-governance-assessment` (subject: one system): scope and limitations (deterministic static scan, commit, dirty flag, limits hit, skipped files), discovered architecture (findings by category and review state), the confirmed inventory entry with each field's origin (verification checked against the findings' current status), every finding (location, detector, basis, status, redacted evidence), rejected and open findings, missing facts (outstanding screening questions), the screening and proposed obligations (from the existing builders), the gap snapshot and the review history from `audit_log`. A system not created from a scan gets a short version saying so.

Rescans are manual (a person presses *Rescan*); there are no scheduled scans or webhooks yet. The same threat model applies to every rescan: the repository is read again from its stored real path with the same hardened git and caps.

## Later milestones (not built)

- **M11.6 Webhooks, scheduled scans and pull-request checks.** The first step, the command-line check a CI job can run (M11.6a), is built (above); webhooks, scheduled scans and posting from the app are not.
