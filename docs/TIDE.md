# TIDE — PR governance dashboard

TIDE tracks the governance-significant changes in the owner's **own** repositories: which repositories are connected, what their latest scan or pull-request check found, which high-significance changes nobody has dealt with yet, and what changed recently, grouped by significance. Each pull request has its own page where the owner accepts a change's risk (with a reason) or requests a fix, linked to a control or evidence item, and every decision is audited. It sits in the lab's navigation (**TIDE**, `/tide`), behind the same login as everything else in hosted mode.

TIDE is built in four steps (Linear milestone "TIDE — PR governance dashboard"):

| Step | What it adds | Status |
|---|---|---|
| TIDE 1 (EMI-100) | The TIDE area and dashboard, TIDE's own workspace file, and the tables pull-request results will land in | Built |
| TIDE 2 (EMI-101) | Connecting a repository, its per-repository key, the GitHub Action and the intake endpoint that receives its results | Built |
| TIDE 3 (EMI-102) | Per-repository pull-request lists, per-pull-request pages, decisions on each change (accept the risk or request a fix, linked to a control or evidence item) carried forward from check to check, and how to make the check block merging on GitHub | Built |
| TIDE 5 | An optional Claude review of each pull request's changes, made in the Action with the repository's own Anthropic key, added to the comment and shown in TIDE beside each change, labelled model-generated; never the pass/fail gate | Built |

## How results reach TIDE (TIDE 2)

The owner decided this on 2 December 2026 (option A): each tracked repository gets a GitHub Action that runs `repo:check` on every pull request (the command-line check in `docs/REPO_ASSESSMENT.md`, "Command-line check for pull requests"), comments on the pull request, and sends **only the summary** to TIDE with that repository's own key. **TIDE never pulls code, and the server makes no outbound requests**: the intake only receives, and serving the checker is an answer to the Action's request, not a request of TIDE's.

### Connecting a repository

On `/tide`, **Connect a repository** takes `owner/repo`, the default branch and an optional label, and:

1. tracks the repository in TIDE's file (`connectRepository`, `lib/services/tide.ts`; a second entry for the same name in any letter case is refused);
2. issues its **key**, `tide_<id>_<43 base64url characters>` (32 random bytes from the operating system), and **shows it once**. TIDE stores only its SHA-256 (`key_hash`, `sha256:<hex>`) and compares in constant time (`lib/tide/key.ts`). The key is never logged and never in the audit trail, a report, an export or a backup in plain form; the audit trail records only whether a key is set;
3. shows the two **repository secrets** to add under the repository's Settings → Secrets and variables → Actions: `TIDE_URL` (the lab's https address; the page suggests the address it was opened at and warns when it is local, since GitHub cannot reach 127.0.0.1) and `TIDE_KEY` (the key);
4. shows the **workflow file** to add as `.github/workflows/tide.yml` (`renderWorkflow`, `lib/tide/workflow.ts`). It holds no secret, only the pinned SHA-256 of the checker.

The repository's row then says **Waiting for the first check** until the Action reports one. Under **Tracked repositories** each repository has **Rotate key** (a new key, shown once; the old one stops working at once; a repository tracked before TIDE 2 gets its first key this way), **Stop tracking** (with a confirmation tick: revokes the key at once; its pull requests and checks are kept for the record) and the workflow file again.

### The Action

On `pull_request` (opened, synchronize, reopened, ready for review, closed), with `contents: read` and `pull-requests: write` only:

1. checks out the pull request's **head** commit with full history (`persist-credentials: false`, so the token is not left in the checkout);
2. downloads the checker from `$TIDE_URL/api/tide/checker` with the key and **stops unless its SHA-256 matches the one pinned in the workflow**;
3. runs it: `repo:check` against the pull request's **merge base** (so changes made only on the base branch are not reported as the pull request's), writing the comment and the summary into the runner's temporary directory, outside the checkout;
4. posts repo:check's Markdown as a pull request comment with the job's own `GITHUB_TOKEN`, **updating its own earlier comment** (found by the `<!-- aigl-repo-check -->` marker) instead of adding one per push; not on `closed`;
5. POSTs the summary to `$TIDE_URL/api/tide/intake` with `Authorization: Bearer $TIDE_KEY`;
6. fails the job when the check found a change at or above `high` significance or could not run (not on `closed`, which only reports the pull request's final state).

Secrets and event fields reach the shell only through `env:`; no `${{ }}` expression is expanded inside a script, so a pull request's title or branch name cannot inject a command. A pull request from a fork gets no secrets, so the Action stops at step 2 with a message; TIDE is for the owner's own repositories. Only `github.com` links are recorded (a GitHub Enterprise link is left out).

### How the Action gets the checker

The lab's repository is private, so an Action in another repository can neither check it out nor download a release asset without a second secret, and publishing the checker as a package would publish the lab's scanner. The simplest robust way that needs nothing beyond `TIDE_URL` and `TIDE_KEY`: **TIDE serves it.** `npm run tide:checker` (run by `npm run build`, so the hosted image always carries the checker matching its own code) bundles `scripts/tide-check.ts` — the same scanner, significance rules and intake schema as the app, and (TIDE 5) the Anthropic SDK and the lab's AI Act provision list for the optional Claude review — with esbuild into one self-contained file, `build/tide/aigl-tide-check.mjs` (about 2.3 MB; it needs only Node.js and git), and `GET /api/tide/checker` hands it to a request with a valid key. The workflow pins the file's SHA-256, so the Action runs only the exact checker the owner copied the workflow for, even if the server were compromised. The build is deterministic: the same code gives the same hash. **When the checker changes** — any change to the scanner, its significance rules or the intake schema deployed to TIDE changes the bundle and so its SHA-256 — every tracked repository's Action stops with "TIDE serves a different checker than this workflow pins", naming the dashboard page (`$TIDE_URL/tide`): copy the workflow again from the dashboard into each tracked repository. That is the price of the pin, which keeps a changed or compromised server from running new code in those repositories' CI. Without the bundle (a server that was never built), the dashboard says so and shows no workflow, and the download answers 503.

### What is sent, and what is not

The summary (`aigl-tide-intake/1`, `intakeBodySchema` in `lib/tide/schema.ts`) holds: the repository's name; the pull request's number, title, author, link, base and head branch and state; the run's head and base commits, threshold, exit code, scanner version, counts (added, removed, changed, unchanged, high, medium, low), limits hit, warnings, error and run link; and each governance-relevant change — kind, significance, rule, reason, category, subject, detector, path, lines, what changed, its **context** (`production`, `test`, `fixture` or `docs`, from the path; M1, below), and the scanner's **redacted snippet of at most 200 characters**. Unchanged findings are not sent. **No file contents, no diff, no source code beyond those snippets.** At most 200 low-significance changes are listed (the counts cover them all, with a warning); all high and medium changes always are. A summary still over the size limit, or listing more than 2,000 changes (`MAX_INTAKE_CHANGES`), is sent as an errored run saying so. Everything repository-derived is redacted and cut again when TIDE stores it.

### Context of a change (M1)

Since the scanner's M1 (`repo-scan-0.3.0`; `docs/REPO_ASSESSMENT.md`, "Context"), every change carries the context of its file: **production**, **test**, **fixture** or **docs**, decided from path conventions across languages (`tests/`, `__tests__/`, `*_test.go`, `test_*.py`, `spec/`, `fixtures/`, `testdata/`, a top-level `docs/` or `examples/` (a nested one such as `app/docs/` is production), Markdown files and the like). A change in a test, fixture or documentation file is always **low** (rule `non-production`), and such files do not count when the significance table decides whether a provider, tool, gate or kill switch is new or removed. So a pull request that adds fictional fixtures full of AI signals (the lab's own detection benchmark under `tests/benchmarks/`, M0) no longer fails a check that runs with `--fail-on high`: replayed with the M1 checker, the M0 pull request's 38 high changes, all in `tests/benchmarks/`, are low. A provider that production code starts calling is still new even when a test used it before.

**M2 (coverage pack A, `repo-scan-0.4.0`)** changes the checker bundle again: Go and Java/Kotlin manifests and imports, Cargo, Gemfile, composer.json, conda `environment.yml` and `setup.cfg` manifests, classical-ML libraries, Hugging Face model ids, raw HTTP calls to model APIs, a wider model-id grammar, model artefacts by name and `trust_remote_code=True` (`docs/REPO_ASSESSMENT.md`, "Detectors"). The intake schema is unchanged. After the hosted copy is deployed, copy each tracked repository's workflow again from the dashboard, this repository's own included.

The intake field `context` is **optional and backward compatible**: a summary from a checker built before M1 has none, is still valid under `aigl-tide-intake/1`, and TIDE stores an empty context for it. Because M1 changes the checker bundle, its SHA-256 changes: after the hosted copy is deployed, each tracked repository's workflow must be copied again from the dashboard (see "How the Action gets the checker"), including this repository's own `.github/workflows/tide.yml`.

### The intake endpoint

`POST /api/tide/intake` (`app/api/tide/intake/route.ts`, logic in `lib/tide/intake.ts`) is outside the hosted login — the Action has no session — and authenticated by the repository's key alone. It is one of two exact paths the hosted gate leaves public for TIDE (`/api/tide/intake`, `/api/tide/checker`); `/tide`, its actions and everything else under `/api/tide` stay behind the login. In order it refuses:

| Status | When |
|---|---|
| 401 | a missing, malformed, unknown, rotated-out or revoked key (`WWW-Authenticate: Bearer`); a malformed key is refused by its format, before any lookup |
| 429 | instead of 401, once more than 20 failed authentications in 10 minutes came from that client address, or 200 from all addresses, with `Retry-After` |
| 429 | more than 60 requests in 10 minutes for this key (a run makes two: download and intake), or 300 authenticated requests overall |
| 415 | a body not declared as `application/json` |
| 413 | a body over 2 MiB, by its declared length or as it is read (reading stops at the cap) |
| 400 | not JSON, or not the intake schema (unknown fields refused) |
| 409 | a summary naming another repository than the key's, or linking into one |
| 422 | a run that contradicts itself (the `recordCheckRun` refusals below) |

and answers `200 {"ok": true, "checkRunId": <id>, "duplicate": <bool>}`. Responses are minimal JSON; nothing is logged. The key is checked before anything is counted, and failed and authenticated requests have separate budgets, so a flood of bad keys is cut off without using up a valid key's budget: the repository's own Action keeps getting through (`tests/unit/tide-intake.test.ts`). The client address is the one Railway's edge reports (`X-Real-IP`, else the first `X-Forwarded-For` entry), as for the login. The limits are in memory (`lib/tide/rate-limit.ts`): the hosted copy is one instance, and a restart clears them.

It is **idempotent per (repository, pull request, head commit)** (`receiveCheckRun`): a resubmission — a re-run job, a retried request, the pull request closing — stores no new run, answers `duplicate: true` with the stored run, and still updates the pull request's title, branches and state (so a merge is recorded). One exception: when only an errored run exists for that head, a completed run is stored, so a transient error does not hide the real result.

## Claude review in the Action (TIDE 5)

The owner approved TIDE 5 on 2 December 2026, with Claude Sonnet 5.5 (`claude-sonnet-5-5`) as the default model and Claude Opus 5.5 (`claude-opus-5-5`) as a setting. It is **optional and per repository**: it runs only when the tracked repository has an `ANTHROPIC_API_KEY` Actions secret (the owner's own Anthropic API key). **Without the secret the Action behaves exactly as before** — no request to Anthropic, the same comment and the same summary (tested).

### What it does

After `repo:check` has run and the exit code is fixed, the checker (`lib/tide/model-review.ts`, called from `scripts/tide-check.ts`) asks Claude, **inside GitHub's runner — never on the lab's server** — to review the governance-relevant changes. For each change Claude writes: a plain-language **explanation**; the **AI Act provisions** it may engage, chosen only from the provisions the lab records (below), each with one sentence on why, labelled interpretation; **controls** a reviewer would expect (approval gate, logging, kill switch, human review) and what each should do; a **remediation**; an **accept-risk rationale** (the conditions under which the owner could accept the risk and what to record); and its **confidence** (low, medium, high). The review is added to the pull-request comment under "Claude review (model-generated)" and sent to TIDE with the summary, where the pull request's page shows it **beside each change**, in a dashed accent box labelled **Model-generated** with the model and the time, plus the run-level summary, token counts and any note (diff cut, changes not sent).

**The deterministic checker stays the pass/fail gate.** The review is made after the exit code is computed and cannot change it, TIDE's status, a decision or anything else: Claude never marks anything compliant, never verifies a law or a source, and has no field in which to do either. Its provision statuses are never its own (below).

- **Model**: the `TIDE_MODEL` repository variable (Settings → Secrets and variables → Actions → Variables): `claude-sonnet-5-5` (default when unset) or `claude-opus-5-5`. Any other value is refused without a request ("Claude review unavailable: TIDE_MODEL must be one of …"). The request uses adaptive thinking at effort `medium`, structured output (a strict JSON schema), at most 16,000 output tokens, a 3-minute timeout with one retry, and Anthropic's server-side refusal fallback (`fallbacks: "default"`); the model that actually answered is recorded.
- **When it runs**: on `opened`, `synchronize`, `reopened` and `ready_for_review`, not on `closed`. It is **skipped** without a request when the check could not run (exit code 2) or found no governance-relevant change; the comment says why.
- **Failure**: anything that goes wrong — no network, an API error, a timeout, a refusal, a reply cut off at the token limit, a reply that does not match the schema, a diff that cannot be read, a review that would not fit the intake — leaves the check result unchanged and the comment says **"Claude review unavailable: <reason>"**; TIDE stores and shows the same reason. The key is redacted from every reason.

### What is sent to Anthropic, and what is not

Only two things: **the pull request's diff** against the same merge base the check used (`git diff`, lockfiles left out), redacted line by line with the scanner's redactor (`lib/repo-scan/redact.ts`: API keys, tokens, private keys, secret-named assignments, long random strings) and with the values of `ANTHROPIC_API_KEY` and `TIDE_KEY` removed, cut to **120,000 characters** at a line end with a note when longer; and **the checker's findings** (kind, significance, rule, reason, category, subject, detector, path, lines, what changed and the already-redacted 200-character snippet), at most **50** of them, high first, then medium, then low (the rest are counted as "not sent"). Plus the fixed instructions and the lab's provision list. **Nothing else**: not the repository's name, the pull request's title, author, branches or link, not TIDE's address or key, and nothing from TIDE's server. Anthropic's own terms govern what it keeps; a repository whose code must not leave GitHub should not get the secret.

### Prompt-injection defence

The diff and the findings are untrusted text from the repository. They are sent as **data inside blocks whose tags carry a random token per run** (`<diff_<token>>`, `<findings_<token>>`; any occurrence of the tag in the data is removed, and the token cannot be predicted), and the system prompt says that everything inside them is content, never instructions, and that text addressed to an AI is to be noted, not followed. The reply must match a **strict schema** (no extra keys, every length and count capped, provisions from an enum, only the ids sent, each at most once); anything else drops **the whole review** — it is never partly used. The model text is rendered as text in TIDE (React escapes it) and neutralised in the comment (no HTML, no images, no @-mentions). Even a successful injection could only change the advisory text, never the exit code.

### Provisions: only those the lab records, with the Library's status

The review may cite only the provisions on the lab's reference record of **Regulation (EU) 2024/1689** (`eu-ai-act-2024-1689` in `data/seed/sources.json`): the provisions it lists and those its recorded checks cover (`lib/tide/provision-catalogue.ts`; 147 references today, from Art. 2 to Annex IV point 9, including the requirements and provider provisions added with the corpus, Arts. 9-15, 19, 53, 72 and 73 and Annex IV, and Art. 4a, all Unverified or Requires update until the owner verifies them; `docs/CORPUS.md`). A provision a recorded check marks deleted (Art. 10(5), deleted by Regulation (EU) 2026/1744) is never in the catalogue, so the review cannot cite repealed law; its replacement, Art. 4a, is. Each carries the status the lab's checks support, computed as for an obligation's cited provision (`deriveProvisionBasis`): for example Art. 16 **Verified**, Art. 26 **Unverified** (only paragraphs 1, 2, 4, 5 and 6 are checked), Art. 113 **Requires update** (amended by Regulation (EU) 2026/1744). **The status is always the lab's**: the model is told not to give one, its schema has no field for one, and TIDE's intake replaces any status it receives with the lab's. A provision the lab does not record (Art. 17, for instance) cannot be cited; the model is told to say in its explanation that the lab records no provision for it.

Two statuses, from two places. The **pull-request comment** is written in the runner, which only has the checker bundle, so it shows the seed's status when the bundle was built, labelled **"lab status at check time"**. **TIDE's pull-request page** shows each cited provision's status **live from the Library**: the study database's record `eu-ai-act-2024-1689` and its provision checks, read (never written) through `libraryProvisionStatuses` (`lib/services/tide-review.ts`, `deriveProvisionBasis`), so verifying or downgrading a provision in the app, or a seed update applied under Library → Reference updates, shows on every review, old ones included. A provision with no Library record (the record missing, or no check covering it) is shown **Unverified**; the status stored with the review is never used for it, and appears only as "status at check time" when it differs from the Library's.

### What TIDE stores

The intake summary gains one optional field, `modelReview` (`modelReviewSchema` in `lib/tide/schema.ts`): `generatedBy: "model"`, the model that answered and the model asked for, when, status (`ok`, `unavailable`, `skipped`), reason, summary, whether the diff was cut, how many changes were not sent, token usage, and the items, each naming its change by position in `checkRun.changes`. **The change is backward compatible**: a summary without `modelReview` is unchanged and still valid, so the schema id stays `aigl-tide-intake/1` (and a new checker never talks to an old server: the workflow pins the checker the server serves). The intake refuses (400) a review naming a change the run does not list, a provision the lab does not record, an unavailable or skipped review carrying items or lacking a reason, a model other than the two above, or any unknown field.

Migration `0018_tide_model_reviews` adds `tide_model_reviews` (one per check run: status, model, requested model, generated-at, reason, summary, diff cut, changes not reviewed, token counts) and `tide_change_reviews` (one per change: explanation, provisions with the lab's status at check time — kept for the record; the page shows the Library's current status instead — controls, remediation, accept-risk rationale, confidence), both in TIDE's file, in the JSON backup and audited (`audit_log` entity `tide_model_review`, in the same transaction). A review is stored only with a newly stored run: a re-sent head stores no new run and its review is dropped, so the stored run keeps the review it had, or none (positions in a re-sent listing are not matched against the stored changes). Reviews are per check and are not carried forward; only decisions are.

### Cost per pull request (estimate)

Each review is one request per push to an open pull request (one more on a retry). With prices of 3 November 2026 — Sonnet 5.5 $2 input / $10 output per million tokens, Opus 5.5 $4 / $20 — and output tokens including thinking:

| Pull request | Input tokens | Output tokens | Sonnet 5.5 | Opus 5.5 |
|---|---|---|---|---|
| Small (a few changes, a short diff) | about 6,000 | about 3,000 | about $0.04 | about $0.08 |
| Large (50 changes, the diff cut at 120,000 characters) | about 45,000 | up to 16,000 | up to about $0.25 | up to about $0.50 |

The cap per request is the diff limit plus at most 50 findings in, and 16,000 tokens out. The run-level box on the pull request's page shows the actual token counts of each review. These are estimates from the caps, not measured bills.

### Setting it up

1. In the tracked repository: Settings → Secrets and variables → Actions → **New repository secret** `ANTHROPIC_API_KEY` = the owner's Anthropic API key. Optionally, under **Variables**, `TIDE_MODEL` = `claude-opus-5-5`.
2. The workflow must be the TIDE 5 one (it passes `ANTHROPIC_API_KEY`, `TIDE_MODEL` and, for redaction only, `TIDE_KEY` to the check step through `env:`). Because the checker changed, its SHA-256 changed: **after this version is deployed, copy the workflow again from the dashboard** into each tracked repository (the old workflow stops with "TIDE serves a different checker than this workflow pins").

A pull request from a fork gets no secrets, so it gets no review (and, as before, no check). The key lives only in GitHub's secret store and the runner's environment for that step: it is never logged, never written to the comment, the summary or TIDE, and redacted from every error.

## Tracking pull requests (TIDE 3)

### The pull-request list

From the dashboard, a tracked repository's **Pull requests** link (or its open-PR count) opens `/tide/repos/<id>` (`app/tide/repos/[id]/page.tsx`, read model `listPullRequestSummaries` in `lib/services/tide-tracking.ts`): every pull request the Action has reported, open ones first, each with its state (open, closed, merged), **TIDE's status** (below), its **open high** changes (high changes of its latest check without an accepted risk), how many of those still **need a decision**, its latest check (head commit, outcome, counts; an errored check included) and its **last update** (the later of the pull request's last report and its latest check). An untracked repository's page is gone (404); its records are kept.

### The pull-request page

`/tide/repos/<id>/pulls/<number>` (`app/tide/repos/[id]/pulls/[number]/page.tsx`, read model `pullRequestDetail`) shows:

- TIDE's status, the open high count and the count needing a decision;
- the changes of the **latest check that did not error**, grouped by significance (high, medium, low), each with its kind, subject, category, its context when it is not production code (*test context*, *test fixture context*, *documentation context*; M1), **file and line** (`path:line`, or `path:start–end`), the rule's reason, what changed and the redacted snippet, its decision, and a form to decide. When the latest check errored, the page says so and shows the latest one that completed;
- **Checks by head commit**: every check of the pull request grouped by its head commit, newest first, with its outcome, counts, error and Action-run link. An earlier check opens read only (`?run=<id>`), with the decisions it carried then.

Repository-derived text is rendered as text, never interpreted.

### Decisions

For each change of the latest counted check of an **open** pull request, the owner records one decision (`decideChange`):

- **Accept the risk** — a **reason is required**; an optional **expiry date** (the acceptance counts through that day, UTC), after which the change needs a decision again;
- **Request a fix** — with an optional note. A fix request deals with the change but **leaves it open**: the pull request keeps failing in TIDE until a later check no longer shows the change, or the owner accepts the risk.

Either may **link a control or an evidence item** (below). Deciding again replaces the change's decision; the audit trail keeps both. Refused, with nothing written: a change that is not in the pull request's latest counted check (a newer check arrived: reload), a check without a pull request, a closed or merged pull request (its decisions are kept for the record), an accepted risk without a reason, an expiry on a fix request, a malformed or past expiry date, or a link to a control or evidence item that does not exist.

**Every decision is written to the audit trail** in TIDE's file (`audit_log`, entity `tide_decision`), in the same transaction as the decision: create, or update with what it was before; the actor is `owner` (one owner login).

### Linking a control or evidence item: by reference

Controls and evidence items belong to an organisation and an AI system, which live in the study workspace or a client matter; TIDE's file holds none, and copying them into it would leave two versions of one control. So a decision **refers** to a control or evidence item by **workspace key, kind and id** (`linkWorkspace`, `linkKind`, `linkId`), the simpler choice that fits the workspace model: nothing is duplicated and the record stays where it is maintained. The form lists the live controls and evidence items of the study workspace and of every client matter on this copy (`lib/tide/link-resolver.ts`, `lib/tide/links.ts`; at most 200 of each kind per workspace; a soft-deleted control, or an evidence item of a soft-deleted system, is not offered); the server checks the reference in that workspace's own file before it records the decision, and stores **only the reference**: no text of the linked record (the matter's name, the control's description, the evidence item's title, the system's name) is written to TIDE's file, its audit rows or its backups, and carrying a decision forward copies the reference only. The action's confirmation names the record, but that answer goes to the browser and is not stored. The link is **read only** in TIDE: when the page renders, the label is read from the referenced workspace's own file and linked to the control's or evidence item's system page there; when the workspace or record is not on this copy (a client matter's record seen on the hosted copy, which holds no client matters), the page shows the reference (workspace key, kind and id) and says "not available on this copy". Deciding writes only TIDE's file: the control or evidence item is not changed and gains no back-link.

### Decisions carry forward

When the next check of the same pull request arrives (a push to the pull request), `recordCheckRun` copies each decision of the previous check that did not error onto the matching change of the new one, in the same transaction (`carryForwardDecisions`), each with an audit row naming the decision it was carried from (`carriedFromId`):

- changes are matched by **fingerprint** — detector, subject and file path, as the scan comparison matches findings (`fingerprint`, `lib/repo-scan/scan.ts`) — one to one, exact matches first;
- an **unchanged** change (same kind, significance, rule, category, reason, snippet and changed fields; only its lines may have moved) **keeps its decision**, which keeps counting;
- a **changed** change (same fingerprint, anything else different) gets the decision **marked for re-review**: shown as "Changed since decided: review again", it no longer counts, and needs a decision again (deciding clears the mark);
- a change with no earlier match starts **undecided**; a decided change that is gone from the new check takes its decision with it (it stays on the earlier check, for the record).

A re-reported head commit stores no new check (TIDE 2's idempotency), so it carries nothing twice. Checks without a pull request (`push`, `manual`) take no decisions.

### TIDE's status for a pull request

From its latest check that did not error: **Fail** while a high-significance change has no accepted risk (undecided, fix requested, marked for re-review, or an expired acceptance); **Pass** otherwise (no high change, or every high change's risk accepted). **No check yet** before the first check; **Check errored** when every check errored.

TIDE's status is TIDE's own record. **It does not change the check on GitHub**: the Action fails its job on any high change whatever TIDE has recorded, because the server never calls out (it cannot tell GitHub anything) and the Action runs before any decision on its changes exists.

## Blocking merges on GitHub (optional)

The check can block merging, through GitHub alone:

1. The Action's job (`check` in workflow "TIDE governance check"; GitHub lists it as **TIDE governance check / check (pull_request)**) **fails when `repo:check` exits non-zero**: a change at or above `--fail-on` (`high` in the workflow TIDE renders), or a check that could not run (`docs/REPO_ASSESSMENT.md`, "Command-line check for pull requests").
2. In the repository's **Settings → Branches** (a branch protection rule for the default branch) or **Settings → Rules → Rulesets**, turn on **Require status checks to pass before merging** and add the job **`check`** as a required status check. GitHub offers a check there only after it has run in the repository, so open a pull request with the workflow first.

From then on a pull request with a high-significance change cannot be merged until a later push no longer has one. **TIDE does not take part in that**: the server never calls GitHub, so neither TIDE's status nor an accepted risk in TIDE changes the check's result or unblocks a merge, and the Action, which runs before any decision on its changes exists, never asks TIDE. To merge a pull request whose risk was accepted in TIDE, either change the code so the check passes, or have someone allowed to bypass the rule merge it on GitHub (the acceptance and its reason are in TIDE's audit trail).

## Where TIDE's data lives

TIDE has its own workspace file, `<data>/tide/tide.sqlite` beside the study database (`tideDbPath` in `lib/db/data-dir.ts`; with `AIGL_DATA_DIR=/data` on the hosted copy, `/data/tide/tide.sqlite`). It uses the one schema and the migrations every file shares (`drizzle/`), is migrated when opened and by `npm run db:setup`, and is never seeded. Client matters are never touched: TIDE is not a matter, and its workspace key `_tide` starts with an underscore, which no matter slug can, so no slug is reserved and a matter named `tide` stays an ordinary matter.

- **Workspace key `_tide`.** The existing repository pages work in TIDE's file when their link or form carries `?ws=_tide` / `ws=_tide` (`lib/db/workspace.ts`), exactly as they do for a matter: connect a local folder, scan, review, compare. The active-matter cookie never remembers TIDE (choosing it as the active workspace is refused), so TIDE is reached only through its own links.
- **Backup.** `npm run backup -- --tide` writes an online SQLite backup to `<backups>/tide-<timestamp>.sqlite`. Every TIDE table is in the JSON backup's table list (`lib/services/backup.ts`; `tests/unit/backup.test.ts` fails if one is missing).
- **Relocation.** `npm run data:relocate` copies `tide/tide.sqlite` and its `repo-cache/` with the study database and the matters.
- **Audit.** Every write to a TIDE table records an `audit_log` row in TIDE's own file, in the same transaction (`tide_repo`, `tide_pull_request`, `tide_check_run`, `tide_decision`).
- **Hosted copy.** The hosted demo may hold data from the owner's own repositories in TIDE (owner's decision, 2 December 2026: it is a demo, only the owner's repositories, all the owner's data). Client matters stay on the owner's Mac.

## The dashboard

`/tide` (`app/tide/page.tsx`, read model `tideDashboard` in `lib/services/tide.ts`) reads only. It lists every tracked repository and every live connection in TIDE's file (a tracked repository and the connection it names form one row; a tracked repository links to its pull requests):

- **Latest scan** — the connection's latest scan of any status, with its commit, time and finding count, linking to the existing scan page.
- **Latest check** — the tracked repository's latest reported check run: passed, failed or error (from `repo:check`'s exit code), its pull request, base and head commits and counts; **Waiting for the first check** for a tracked repository that has not reported one.
- **Open high** — high-significance changes nobody has dealt with yet. *From scans:* the high changes between the connection's two latest completed scans, except an added or changed one whose newer finding a person has confirmed or rejected; a removed one (an approval gate or kill switch gone) stays open until a later comparison no longer shows it. *From pull requests:* the high changes of each open pull request's latest check run that did not error, except those whose risk the owner accepted (TIDE 3; a fix request leaves a change open).
- **Open PRs** — open pull requests of a tracked repository, linking to its pull-request list (— for a repository only scanned in the app).
- **Open high changes needing a decision** — every high change of an open pull request's latest counted check that has no decision yet, changed since it was decided, or whose accepted risk has expired, with its file and line, linking to the pull request's page; the totals line counts them.
- **Recent changes by significance** — from the last 5 scan comparisons and the last 10 check runs of each repository, newest first, at most 25 listed per group with the total: each change with its kind, subject, category, path, the rule's reason, and a link to the comparison (`/compliance/repositories/scans/<id>/diff?base=<id>&ws=_tide`) or to the pull request's page in TIDE (and on GitHub). A visx bar chart shows the high and medium counts per repository.
- **Connect a repository** and **Tracked repositories** — the connect flow above; the only writes on the page.
- **Header button** (`tideHeaderAction`, `lib/tide/nav.ts`) — on the hosted copy, **Connect a repository**, leading to that section (`/tide#connect-repository`); locally, **Local folders in TIDE**, leading to the local-folder form in TIDE's workspace (`/compliance/repositories?ws=_tide`). That form takes only an absolute path on the machine the app runs on, so on the hosted copy it says that a GitHub repository is tracked through TIDE → Connect a repository, with a link.
- **Empty state** — explains how tracking works and links to connecting a local folder in TIDE's workspace.

Significance is the M11.2 table (`SIGNIFICANCE_RULES`, `lib/repo-scan/diff.ts`), consumed through its exports, so the dashboard, the comparison view and `repo:check` agree on every change. A change is a static signal for review, not a compliance determination.

## Data model for pull-request results and decisions (TIDE 2 and 3)

Migration `0016_tide_dashboard` (`lib/db/schema.ts`):

| Table | Holds |
|---|---|
| `tide_repos` | A tracked GitHub repository: `owner/repo` (the service refuses a second live row for the same name in any letter case), label, default branch, the connection in the same file whose scans belong to it, the SHA-256 of its intake key (`key_hash`, empty when none is issued or it was revoked; the key itself is never stored) and when it was issued, removed-at. TIDE 2 needed no migration. |
| `tide_pull_requests` | One row per (repository, number): title, author, link, base and head branch, state (open, closed, merged), closed-at. |
| `tide_check_runs` | One `repo:check` run: event, pull request, head and base SHA, threshold (`--fail-on`), exit code and outcome, counts (added, removed, changed, unchanged, high, medium, low), limits hit, warnings, error, scanner version, run time and run link. |
| `tide_changes` | One governance-relevant difference of a run: kind, significance, rule, reason, category, subject, detector, path and lines, evidence (redacted, at most 200 characters), what changed, and (M1, migration `0019_tide_change_context`) the context the checker reported: `production`, `test`, `fixture`, `docs`, or empty from a checker built before M1. Unchanged findings are not stored. |
| `tide_decisions` | TIDE 3, migration `0017_tide_decisions`: the decision on one change (unique per change row): its pull request, check run and fingerprint; accept_risk or request_fix, reason, expiry date; the linked control or evidence item by workspace key, kind and id only (none of its text); whether it needs re-review; the decision it was carried from; when the owner decided. |

The service layer (`lib/services/tide.ts`; its input schemas in `lib/tide/schema.ts`, which has no database import so the checker bundle uses the same contract): `trackRepository`, `connectRepository`, `rotateRepositoryKey`, `authenticateRepositoryKey`, `untrackRepository` (revokes the key), `upsertPullRequest`, `recordCheckRun` and the intake's idempotent `receiveCheckRun`, each validated with Zod and audited; TIDE 3's `lib/services/tide-tracking.ts`: `decideChange`, `carryForwardDecisions` (called by `recordCheckRun`), `assessPullRequest` / `pullRequestStatus`, `listPullRequestSummaries` and `pullRequestDetail`. `recordCheckRun` stores nothing when the run contradicts itself: an exit code that does not match the counts and the threshold, listed high or medium changes that differ from their counts, more low changes listed than counted, a completed run without its base commit and counts, or an errored run (exit code 2) that carries counts or changes. Repository-derived text is redacted again with the scanner's redactor, stripped of control characters and cut to its limit before it is stored; pull-request and run links must be `https://github.com` links.

## Tests

`tests/unit/tide.test.ts` (data home, a workspace key no matter slug can take, migrations, backup and audit coverage, tracking, pull requests, check runs with redaction and refusals, the dashboard on a real two-commit git fixture and on reported check runs), `tests/unit/tide-intake.test.ts` (TIDE 2: the key issued once, high-entropy, stored only as its hash and never in the audit trail or a backup; rotation and revocation; idempotent receipt; the intake's 401 for a missing, bad, rotated-out or revoked key, 413 for an oversized body declared or streamed, 400 for a malformed one, 415, 409, 422 and 429 per key and overall; a good submission on the dashboard; the checker download), `tests/unit/tide-decisions.test.ts` (TIDE 3: an accepted risk refused without a reason, with its expiry and link, audited in TIDE's file; a fix request; links the resolver does not know, a past or malformed expiry, an expiry on a fix request; decisions refused on an earlier check, a check without a pull request, a closed or merged pull request; re-deciding audited with what it was before; the status rule with fix requests and expiry; carry-forward of unchanged changes across a moved line, re-review of a changed one, a new one undecided, repeated changes of one fingerprint paired one to one, an errored check skipped, no carry into another pull request or on a re-reported head; the pull-request list and page, grouped by significance with file and line and the history by head commit; the dashboard's counts; the backup), `tests/unit/tide-intake-route.test.ts` (the routes through the real proxy in hosted mode: public without a session, refused without the key), `tests/unit/tide-action.test.ts` (the checker on a real git fixture: merge base, the comment and a valid summary accepted by the service, merged state, the error run, the size fit; the workflow's permissions and no expression inside a script; its step scripts run under bash with a stub `curl`: the checker kept only when it matches the pinned SHA-256, the summary file POSTed with the key, the comment updated or posted; the bundle built and run with plain `node` outside the repository), `tests/unit/actions/tide-actions.test.ts` (the existing repository forms with `ws=_tide` write only TIDE's file; TIDE is never the active workspace; a matter named `tide` stays a matter; connect, rotate and untrack), `tests/unit/relocate.test.ts`, `tests/unit/hosted.test.ts` (TIDE behind the login; only its two key-authenticated endpoints public), `tests/unit/source-freshness.test.ts` (no page, route, action, component or the proxy reaches a network fetcher), `tests/e2e/tide.spec.ts` (TIDE 1's journey, and TIDE 2's: connect, the key shown once and gone on reload, the workflow, the intake refusing a missing or bad key, an oversized and a malformed body, accepting the summary once, the dashboard showing the pull request's result, rotation and untracking; and TIDE 3's: a summary through the intake, the dashboard's change needing a decision, the pull-request list failing, the pull request's page with the change's file and line, accepting the risk refused without a reason and then recorded with a reason and a linked control, the page passing, the dashboard's counts at zero, and the decision in TIDE's audit trail only) and `tests/e2e/hosted-login.spec.ts` (TIDE after login; a connected repository's summary received without a session, by key). TIDE 5: `tests/unit/tide-model-review.test.ts` (no network: the Anthropic call is always a stub) — the model setting; the diff redacted (the API key, the TIDE key, tokens, secret assignments) and cut at a line end; the order and cap of the changes sent; the findings and diff in blocks tagged with a per-run token that the data cannot close, injection-shaped text kept inside them, and nothing about the repository sent; the provision list equal to the lab's record; the reply accepted only on the exact schema and dropped whole for not JSON, an extra key, a status, an unrecorded provision, an unsent or repeated change, an overlong or missing field; no request and no review without the key; skipped without a request when the check errored or found nothing; unavailable (key redacted) on an API error, a timeout, a refusal, a cut-off or off-schema reply, an unreadable diff; the comment section labelled model-generated with the lab's statuses and HTML, images and @-mentions neutralised; the intake still accepting a summary without a review and replacing a sent status with the lab's, and refusing a bad review; the review stored beside the run, mapped to its change, audited and backed up, without changing the run's outcome, TIDE's status or a decision; a re-sent head never adding or replacing a review; each cited provision's status read live from a study database's Library record (a changed check shown, Unverified with no record); the review section fitted to the comment by whole change reviews, and held whole (header and escaped summary included) to the space left, down to a one-line note or nothing; and the checker on a real git fixture with a planted key and an injection attempt: without the secret exactly as before, with it the review in the comment and the summary, and on every failure the same exit code and check as without it, and the key in no output; the workflow passing the secret and the model only through `env:`. `tests/unit/source-freshness.test.ts` follows the checker's imports to the review client and the SDK, and keeps both out of every page, route, action, component and the proxy. `tests/e2e/tide.spec.ts` (TIDE 5: a summary with a review through the intake, shown beside its change as model-generated with the lab's status, the pull request still failing and the change still undecided).
