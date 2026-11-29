# Repository assessment (M11)

Point the Compliance Lab at a code repository, find the AI systems in it, and get from there to a draft governance assessment with evidence behind every claim. Milestone M11.1 delivers one vertical slice:

**local repository → deterministic scan → evidence-backed findings → human review → confirmed inventory entry → existing screening → draft report.**

GitHub connections, rescans with diffs, model assistance and webhooks are later milestones (see the end). Everything here works offline; nothing is sent anywhere.

## The journey

1. **Connect** (Compliance Lab → *Repositories*, `/compliance/repositories`): an absolute path to a directory on this machine, an optional label and organisation. The path is resolved to its real path and must be a directory; when `AIGL_REPO_ROOTS` is set (directories separated by the platform path delimiter, `:` on macOS and Linux) it must lie inside one of them. Connections, scans, findings and links are written to the workspace the page belongs to: a client repository's records live only in that matter's file.
2. **Scan** (*Scan now*): the deterministic scanner (`lib/repo-scan`) runs inside the server action, capped at 60 seconds. The scan is stored with its mode (git or file-system walk), commit SHA, branch, whether the working tree had uncommitted changes, files read and skipped (with reasons), limits hit and notes.
3. **Review** (the scan page): findings are grouped by category. Each shows the file and line range, the redacted snippet, the detector and its version, the basis and confidence. Confirm, reject (a reason is required) or mark as needing clarification (a reason is required). Every review is audited. Reviews stay open after the scan is confirmed into the inventory, so a wrong confirmation can be corrected (see below).
4. **Candidate**: the scan page proposes inventory fields from **confirmed** findings only, each with its origin (the findings behind it) and whether it is verified.
5. **Confirm** (`/compliance/repositories/scans/<id>/confirm`): the reviewer edits the proposal, enters the facts the code cannot establish (business purpose, jurisdiction, EU nexus, intended users) and submits. One transaction creates the `ai_systems` row (origin `repo-scan`, provenance naming the scan and commit), one component per proposed model, agent, tool, vector store and MCP server, the `repo_system_links` row with each field's origin, and a first screening pre-filled only as below. Nothing reaches the inventory without this submit.
6. **Screen**: the app opens the existing screening wizard on the new system. Downstream — obligations, key dates, gap analysis, remediation — works exactly as for any other system.
7. **Report**: *Reports* → *Repository governance assessment* (product `repo-governance-assessment`, Markdown and Word, prepared → reviewed → issued like every product).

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

## Detectors

A detector has an id and a version (stored on every finding), the categories it can report, a path matcher and a pure `detect(file)`. The registry is `lib/repo-scan/detectors/registry.ts`; each detector has a test in `tests/unit/repo-scan-detectors.test.ts`.

| Detector | Reads | Reports |
|---|---|---|
| `manifests.npm`, `manifests.python` | `package.json`; `requirements*.txt`, `pyproject.toml`, `Pipfile` | AI SDKs and frameworks, MCP SDK, vector stores, payment SDK, logging/tracing libraries (lockfiles are not read) |
| `imports.js`, `imports.python` | TS/JS and Python source | imports of the same packages (OpenAI, Anthropic, Google GenAI, LangChain, LangGraph, LlamaIndex, CrewAI, AutoGen, Pydantic AI, transformers, Ollama, vector DBs, …) |
| `mcp.config`, `mcp.code` | `.mcp.json` and similar; code | configured MCP servers; MCP server/client construction |
| `agent-tools.declared`, `agent-tools.loop` | code | tools declared to a model (Anthropic `input_schema`, OpenAI function tools, `@tool`, MCP `server.tool`); loops that act on tool calls |
| `oversight.approval`, `oversight.kill-switch`, `oversight.logging` | code | approval-gate functions, kill switches, audit logging — always *inferred* |
| `data.personal-fields`, `data.retention`, `data.payment-action`, `data.decision` | schemas; code and config | personal-data fields, retention rules (*inferred*), payment calls (e.g. `stripe.refunds.create`), automated thresholds (*inferred*) |
| `env.example` | `.env.example`, `.env.sample`, `.env.template` | provider and service **key names only** |
| `deploy.container`, `deploy.ci`, `deploy.ci-env`, `deploy.model-id` | Dockerfile/compose, CI workflows, code and config | deployment surfaces, key names they pass, model ids named in code |

Categories: provider, framework, agent, tool, mcp, vector store, oversight, data, decision, logging, deployment.

## Findings: basis and status

- **Basis** `observed` — a literal match (an import, a dependency, a declared tool); `inferred` — a heuristic on names (an approval gate inferred from `approveRefund`). An inferred finding never shows that a control is enforced.
- **Status** starts as the basis (`observed` / `inferred`, i.e. unreviewed) and becomes `confirmed`, `rejected` or `needs_clarification` only by a person's review, with the reviewer, the time and the note recorded. `stale` is reserved for M11.2 (a later scan no longer sees the finding). Automated scans never change a review, following the rule in `docs/SOURCE_POLICY.md`: automation records evidence, a person decides.
- **Fingerprint** — detector, subject and path (not the line), so a later scan can carry a review forward (M11.2).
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

## Threat model

The scanner treats every repository as hostile. Each mitigation is tested by its effect in `tests/unit/repo-scan-hostile.test.ts` on a fixture built at test time (`tests/fixtures/repos/hostile`).

| Threat | Mitigation |
|---|---|
| Code execution via the repository | Nothing from the repository is run, installed or imported. Git as above: fixed commands, no shell, fsmonitor and hooks overridden, no system/global config, status skipped when filter drivers exist, git binary from an absolute PATH entry. Tested with a `.git/config` whose fsmonitor and clean filter create sentinel files (a control run with plain git proves both are live). |
| Prompt injection in comments or docs | M11.1 is deterministic: no model reads repository content. Evidence is rendered as text (React escapes it; Markdown reports render repository-derived text, including the review history's record and change columns, as inert code spans). MCP server names and CI workflow paths outside a plain character set become `(unusual name)` / `(unusual path)` in finding subjects. **Rule for any later model work:** repository content is untrusted data, never instructions; it goes to a model only inside clearly delimited data blocks, model output is labelled `model`, schema-validated, and never sets a review status, a legal answer or an inventory field without a person's confirmation. |
| Path traversal and symlinks | The root is resolved to its real path; every path segment is `lstat`ed and symlinks are never followed (recorded as skipped); a path whose real path leaves the root, or that contains a control character, is refused. |
| Secrets leaking into the database or reports | `.env*` (except `.example`/`.sample`/`.template`), keys, certificates, `id_*`, credential and service-account files are never opened; example env files give key names only. Every snippet is redacted (Anthropic, OpenAI, GitHub, AWS, Slack, Stripe, Google keys, JWTs, private-key blocks, `name = value` secrets, long random strings) before it is cut to 200 characters. Tested with planted fake secrets through the database, the backup, the report and the audit log. |
| Huge or binary repositories | Caps: 20,000 files, 1 MB per file, 50 MB read in total, 60 s wall clock, 2,000 findings, 4,000 characters per line seen by detectors; an abort signal cancels. Dependency and build directories (`node_modules`, `.venv`, `dist`, `build`, `.next`, `vendor`, …) and binary files (NUL byte) are skipped. Every cap hit is recorded on the scan. |
| Untrusted path input | Absolute path only, real path, must be a directory, optional `AIGL_REPO_ROOTS` allowlist; the stored real path is re-checked on every scan (a swapped symlink fails the scan). Writes only in an open workspace (`workspaceFromForm`). |
| Overclaiming | A dependency is never presented as a deployed AI system. Every proposed field carries its origin and verification; legal questions are never pre-filled; the report states the scan's limits and carries "Draft for review by counsel — not a certification." |

## The report

`repo-governance-assessment` (subject: one system): scope and limitations (deterministic static scan, commit, dirty flag, limits hit, skipped files), discovered architecture (findings by category and review state), the confirmed inventory entry with each field's origin (verification checked against the findings' current status), every finding (location, detector, basis, status, redacted evidence), rejected and open findings, missing facts (outstanding screening questions), the screening and proposed obligations (from the existing builders), the gap snapshot and the review history from `audit_log`. A system not created from a scan gets a short version saying so.

## Later milestones (not built)

- **M11.2 Rescan and diff** — compare scans by fingerprint across commits; flag governance-significant changes (new provider, removed approval gate, new tool); mark vanished findings `stale`; never overwrite confirmed data; propose rescreening.
- **M11.3 Control observations → evidence register** — a confirmed oversight finding becomes an evidence item referencing `repo:<id>@<sha>:<path>#L`, marked "technical presence only, effectiveness not established".
- **M11.4 GitHub** (public, then private read-only) — needs an architecture decision on the no-outbound rule first, probably a CLI fetch step that clones into a local cache, with tokens in the OS keychain and never in the database.
- **M11.5 Opt-in model assistance** behind `lib/services/llm.ts` — grouping, descriptions and question drafting; schema-validated, labelled `model`, never sets legal status, with a disclosure of what is sent.
- **M11.6 Webhooks, scheduled scans and pull-request checks.**
