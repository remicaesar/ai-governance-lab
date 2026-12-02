# TIDE — PR governance dashboard

TIDE tracks the governance-significant changes in the owner's **own** repositories: which repositories are connected, what their latest scan or pull-request check found, which high-significance changes nobody has dealt with yet, and what changed recently, grouped by significance. It sits in the lab's navigation (**TIDE**, `/tide`), behind the same login as everything else in hosted mode.

TIDE is built in four steps (Linear milestone "TIDE — PR governance dashboard"):

| Step | What it adds | Status |
|---|---|---|
| TIDE 1 (EMI-100) | The TIDE area and dashboard, TIDE's own workspace file, and the tables pull-request results will land in | Built |
| TIDE 2 (EMI-101) | Connecting a repository, its per-repository key, the GitHub Action and the intake endpoint that receives its results | Built |
| TIDE 3 | Per-pull-request pages, tracking and decisions | Not built |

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

The lab's repository is private, so an Action in another repository can neither check it out nor download a release asset without a second secret, and publishing the checker as a package would publish the lab's scanner. The simplest robust way that needs nothing beyond `TIDE_URL` and `TIDE_KEY`: **TIDE serves it.** `npm run tide:checker` (run by `npm run build`, so the hosted image always carries the checker matching its own code) bundles `scripts/tide-check.ts` — the same scanner, significance rules and intake schema as the app — with esbuild into one self-contained file, `build/tide/aigl-tide-check.mjs` (about 830 KB; it needs only Node.js and git), and `GET /api/tide/checker` hands it to a request with a valid key. The workflow pins the file's SHA-256, so the Action runs only the exact checker the owner copied the workflow for, even if the server were compromised. The build is deterministic: the same code gives the same hash. **When the checker changes** — any change to the scanner, its significance rules or the intake schema deployed to TIDE changes the bundle and so its SHA-256 — every tracked repository's Action stops with "TIDE serves a different checker than this workflow pins", naming the dashboard page (`$TIDE_URL/tide`): copy the workflow again from the dashboard into each tracked repository. That is the price of the pin, which keeps a changed or compromised server from running new code in those repositories' CI. Without the bundle (a server that was never built), the dashboard says so and shows no workflow, and the download answers 503.

### What is sent, and what is not

The summary (`aigl-tide-intake/1`, `intakeBodySchema` in `lib/tide/schema.ts`) holds: the repository's name; the pull request's number, title, author, link, base and head branch and state; the run's head and base commits, threshold, exit code, scanner version, counts (added, removed, changed, unchanged, high, medium, low), limits hit, warnings, error and run link; and each governance-relevant change — kind, significance, rule, reason, category, subject, detector, path, lines, what changed, and the scanner's **redacted snippet of at most 200 characters**. Unchanged findings are not sent. **No file contents, no diff, no source code beyond those snippets.** At most 200 low-significance changes are listed (the counts cover them all, with a warning); all high and medium changes always are. A summary still over the size limit, or listing more than 2,000 changes (`MAX_INTAKE_CHANGES`), is sent as an errored run saying so. Everything repository-derived is redacted and cut again when TIDE stores it.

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

## Where TIDE's data lives

TIDE has its own workspace file, `<data>/tide/tide.sqlite` beside the study database (`tideDbPath` in `lib/db/data-dir.ts`; with `AIGL_DATA_DIR=/data` on the hosted copy, `/data/tide/tide.sqlite`). It uses the one schema and the migrations every file shares (`drizzle/`), is migrated when opened and by `npm run db:setup`, and is never seeded. Client matters are never touched: TIDE is not a matter, and its workspace key `_tide` starts with an underscore, which no matter slug can, so no slug is reserved and a matter named `tide` stays an ordinary matter.

- **Workspace key `_tide`.** The existing repository pages work in TIDE's file when their link or form carries `?ws=_tide` / `ws=_tide` (`lib/db/workspace.ts`), exactly as they do for a matter: connect a local folder, scan, review, compare. The active-matter cookie never remembers TIDE (choosing it as the active workspace is refused), so TIDE is reached only through its own links.
- **Backup.** `npm run backup -- --tide` writes an online SQLite backup to `<backups>/tide-<timestamp>.sqlite`. Every TIDE table is in the JSON backup's table list (`lib/services/backup.ts`; `tests/unit/backup.test.ts` fails if one is missing).
- **Relocation.** `npm run data:relocate` copies `tide/tide.sqlite` and its `repo-cache/` with the study database and the matters.
- **Audit.** Every write to a TIDE table records an `audit_log` row in TIDE's own file, in the same transaction (`tide_repo`, `tide_pull_request`, `tide_check_run`).
- **Hosted copy.** The hosted demo may hold data from the owner's own repositories in TIDE (owner's decision, 2 December 2026: it is a demo, only the owner's repositories, all the owner's data). Client matters stay on the owner's Mac.

## The dashboard

`/tide` (`app/tide/page.tsx`, read model `tideDashboard` in `lib/services/tide.ts`) reads only. It lists every tracked repository and every live connection in TIDE's file (a tracked repository and the connection it names form one row):

- **Latest scan** — the connection's latest scan of any status, with its commit, time and finding count, linking to the existing scan page.
- **Latest check** — the tracked repository's latest reported check run: passed, failed or error (from `repo:check`'s exit code), its pull request, base and head commits and counts; **Waiting for the first check** for a tracked repository that has not reported one.
- **Open high** — high-significance changes nobody has dealt with yet. *From scans:* the high changes between the connection's two latest completed scans, except an added or changed one whose newer finding a person has confirmed or rejected; a removed one (an approval gate or kill switch gone) stays open until a later comparison no longer shows it. *From pull requests:* the high count of each open pull request's latest check run that did not error.
- **Open PRs** — open pull requests of a tracked repository (— for a repository only scanned in the app).
- **Recent changes by significance** — from the last 5 scan comparisons and the last 10 check runs of each repository, newest first, at most 25 listed per group with the total: each change with its kind, subject, category, path, the rule's reason, and a link to the comparison (`/compliance/repositories/scans/<id>/diff?base=<id>&ws=_tide`) or the pull request. A visx bar chart shows the high and medium counts per repository.
- **Connect a repository** and **Tracked repositories** — the connect flow above; the only writes on the page.
- **Empty state** — explains how tracking works and links to connecting a local folder in TIDE's workspace.

Significance is the M11.2 table (`SIGNIFICANCE_RULES`, `lib/repo-scan/diff.ts`), consumed through its exports, so the dashboard, the comparison view and `repo:check` agree on every change. A change is a static signal for review, not a compliance determination.

## Data model for pull-request results (TIDE 2 and 3)

Migration `0016_tide_dashboard` (`lib/db/schema.ts`):

| Table | Holds |
|---|---|
| `tide_repos` | A tracked GitHub repository: `owner/repo` (the service refuses a second live row for the same name in any letter case), label, default branch, the connection in the same file whose scans belong to it, the SHA-256 of its intake key (`key_hash`, empty when none is issued or it was revoked; the key itself is never stored) and when it was issued, removed-at. TIDE 2 needed no migration. |
| `tide_pull_requests` | One row per (repository, number): title, author, link, base and head branch, state (open, closed, merged), closed-at. |
| `tide_check_runs` | One `repo:check` run: event, pull request, head and base SHA, threshold (`--fail-on`), exit code and outcome, counts (added, removed, changed, unchanged, high, medium, low), limits hit, warnings, error, scanner version, run time and run link. |
| `tide_changes` | One governance-relevant difference of a run: kind, significance, rule, reason, category, subject, detector, path and lines, evidence (redacted, at most 200 characters), and what changed. Unchanged findings are not stored. |

The service layer (`lib/services/tide.ts`; its input schemas in `lib/tide/schema.ts`, which has no database import so the checker bundle uses the same contract): `trackRepository`, `connectRepository`, `rotateRepositoryKey`, `authenticateRepositoryKey`, `untrackRepository` (revokes the key), `upsertPullRequest`, `recordCheckRun` and the intake's idempotent `receiveCheckRun`, each validated with Zod and audited. `recordCheckRun` stores nothing when the run contradicts itself: an exit code that does not match the counts and the threshold, listed high or medium changes that differ from their counts, more low changes listed than counted, a completed run without its base commit and counts, or an errored run (exit code 2) that carries counts or changes. Repository-derived text is redacted again with the scanner's redactor, stripped of control characters and cut to its limit before it is stored; pull-request and run links must be `https://github.com` links.

## Tests

`tests/unit/tide.test.ts` (data home, a workspace key no matter slug can take, migrations, backup and audit coverage, tracking, pull requests, check runs with redaction and refusals, the dashboard on a real two-commit git fixture and on reported check runs), `tests/unit/tide-intake.test.ts` (TIDE 2: the key issued once, high-entropy, stored only as its hash and never in the audit trail or a backup; rotation and revocation; idempotent receipt; the intake's 401 for a missing, bad, rotated-out or revoked key, 413 for an oversized body declared or streamed, 400 for a malformed one, 415, 409, 422 and 429 per key and overall; a good submission on the dashboard; the checker download), `tests/unit/tide-intake-route.test.ts` (the routes through the real proxy in hosted mode: public without a session, refused without the key), `tests/unit/tide-action.test.ts` (the checker on a real git fixture: merge base, the comment and a valid summary accepted by the service, merged state, the error run, the size fit; the workflow's permissions and no expression inside a script; its step scripts run under bash with a stub `curl`: the checker kept only when it matches the pinned SHA-256, the summary file POSTed with the key, the comment updated or posted; the bundle built and run with plain `node` outside the repository), `tests/unit/actions/tide-actions.test.ts` (the existing repository forms with `ws=_tide` write only TIDE's file; TIDE is never the active workspace; a matter named `tide` stays a matter; connect, rotate and untrack), `tests/unit/relocate.test.ts`, `tests/unit/hosted.test.ts` (TIDE behind the login; only its two key-authenticated endpoints public), `tests/unit/source-freshness.test.ts` (no page, route, action, component or the proxy reaches a network fetcher), `tests/e2e/tide.spec.ts` (TIDE 1's journey, and TIDE 2's: connect, the key shown once and gone on reload, the workflow, the intake refusing a missing or bad key, an oversized and a malformed body, accepting the summary once, the dashboard showing the pull request's result, rotation and untracking) and `tests/e2e/hosted-login.spec.ts` (TIDE after login; a connected repository's summary received without a session, by key).
