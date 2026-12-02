# TIDE — PR governance dashboard

TIDE tracks the governance-significant changes in the owner's **own** repositories: which repositories are connected, what their latest scan or pull-request check found, which high-significance changes nobody has dealt with yet, and what changed recently, grouped by significance. It sits in the lab's navigation (**TIDE**, `/tide`), behind the same login as everything else in hosted mode.

TIDE is built in four steps (Linear milestone "TIDE — PR governance dashboard"):

| Step | What it adds | Status |
|---|---|---|
| TIDE 1 (EMI-100) | The TIDE area and dashboard, TIDE's own workspace file, and the tables pull-request results will land in | Built |
| TIDE 2 | Connecting a repository and the intake of results from a GitHub Action, with a per-repository key | Not built |
| TIDE 3 | Per-pull-request pages, tracking and decisions | Not built |

## How results will reach TIDE (TIDE 2)

The owner decided this on 2 December 2026: each tracked repository gets a GitHub Action that runs `npm run repo:check` on every pull request (the command-line check in `docs/REPO_ASSESSMENT.md`, "Command-line check for pull requests"), comments on the pull request, and sends **only the summary** to TIDE with that repository's own key: the counts, the changes with their significance and redacted snippets of at most 200 characters, and the head and base commits. **TIDE never pulls code, and the server makes no outbound requests.** Nothing of TIDE 2 exists yet: there is no intake endpoint and no Action.

## Where TIDE's data lives

TIDE has its own workspace file, `<data>/tide/tide.sqlite` beside the study database (`tideDbPath` in `lib/db/data-dir.ts`; with `AIGL_DATA_DIR=/data` on the hosted copy, `/data/tide/tide.sqlite`). It uses the one schema and the migrations every file shares (`drizzle/`), is migrated when opened and by `npm run db:setup`, and is never seeded. Client matters are never touched: TIDE is not a matter, and its workspace key `_tide` starts with an underscore, which no matter slug can, so no slug is reserved and a matter named `tide` stays an ordinary matter.

- **Workspace key `_tide`.** The existing repository pages work in TIDE's file when their link or form carries `?ws=_tide` / `ws=_tide` (`lib/db/workspace.ts`), exactly as they do for a matter: connect a local folder, scan, review, compare. The active-matter cookie never remembers TIDE (choosing it as the active workspace is refused), so TIDE is reached only through its own links.
- **Backup.** `npm run backup -- --tide` writes an online SQLite backup to `<backups>/tide-<timestamp>.sqlite`. Every TIDE table is in the JSON backup's table list (`lib/services/backup.ts`; `tests/unit/backup.test.ts` fails if one is missing).
- **Relocation.** `npm run data:relocate` copies `tide/tide.sqlite` and its `repo-cache/` with the study database and the matters.
- **Audit.** Every write to a TIDE table records an `audit_log` row in TIDE's own file, in the same transaction (`tide_repo`, `tide_pull_request`, `tide_check_run`).
- **Hosted copy.** The hosted demo may hold data from the owner's own repositories in TIDE (owner's decision, 2 December 2026: it is a demo, only the owner's repositories, all the owner's data). Client matters stay on the owner's Mac.

## The dashboard (TIDE 1)

`/tide` (`app/tide/page.tsx`, read model `tideDashboard` in `lib/services/tide.ts`) reads only. It lists every tracked repository and every live connection in TIDE's file (a tracked repository and the connection it names form one row):

- **Latest scan** — the connection's latest scan of any status, with its commit, time and finding count, linking to the existing scan page.
- **Latest check** — the tracked repository's latest reported check run: passed, failed or error (from `repo:check`'s exit code), its pull request, base and head commits and counts. Until TIDE 2 no check is ever reported, and the cell says so.
- **Open high** — high-significance changes nobody has dealt with yet. *From scans:* the high changes between the connection's two latest completed scans, except an added or changed one whose newer finding a person has confirmed or rejected; a removed one (an approval gate or kill switch gone) stays open until a later comparison no longer shows it. *From pull requests:* the high count of each open pull request's latest check run that did not error.
- **Open PRs** — open pull requests of a tracked repository (— for a repository only scanned in the app).
- **Recent changes by significance** — from the last 5 scan comparisons and the last 10 check runs of each repository, newest first, at most 25 listed per group with the total: each change with its kind, subject, category, path, the rule's reason, and a link to the comparison (`/compliance/repositories/scans/<id>/diff?base=<id>&ws=_tide`) or the pull request. A visx bar chart shows the high and medium counts per repository.
- **Empty state** — explains how connecting will work (above) and links to connecting a local folder in TIDE's workspace meanwhile.

Significance is the M11.2 table (`SIGNIFICANCE_RULES`, `lib/repo-scan/diff.ts`), consumed through its exports, so the dashboard, the comparison view and `repo:check` agree on every change. A change is a static signal for review, not a compliance determination.

## Data model for pull-request results (TIDE 2 and 3)

Migration `0016_tide_dashboard` (`lib/db/schema.ts`):

| Table | Holds |
|---|---|
| `tide_repos` | A tracked GitHub repository: `owner/repo` (the service refuses a second live row for the same name in any letter case), label, default branch, the connection in the same file whose scans belong to it, the hash of its intake key (`key_hash`, empty until TIDE 2 issues one; the key itself is never stored), removed-at. |
| `tide_pull_requests` | One row per (repository, number): title, author, link, base and head branch, state (open, closed, merged), closed-at. |
| `tide_check_runs` | One `repo:check` run: event, pull request, head and base SHA, threshold (`--fail-on`), exit code and outcome, counts (added, removed, changed, unchanged, high, medium, low), limits hit, warnings, error, scanner version, run time and run link. |
| `tide_changes` | One governance-relevant difference of a run: kind, significance, rule, reason, category, subject, detector, path and lines, evidence (redacted, at most 200 characters), and what changed. Unchanged findings are not stored. |

The service layer (`lib/services/tide.ts`) is what TIDE 2's intake will call: `trackRepository`, `untrackRepository`, `upsertPullRequest` and `recordCheckRun`, each validated with Zod and audited. `recordCheckRun` stores nothing when the run contradicts itself: an exit code that does not match the counts and the threshold, listed high or medium changes that differ from their counts, more low changes listed than counted, a completed run without its base commit and counts, or an errored run (exit code 2) that carries counts or changes. Repository-derived text is redacted again with the scanner's redactor, stripped of control characters and cut to its limit before it is stored; pull-request and run links must be `https://github.com` links.

## Tests

`tests/unit/tide.test.ts` (data home, a workspace key no matter slug can take, migrations, backup and audit coverage, tracking, pull requests, check runs with redaction and refusals, the dashboard on a real two-commit git fixture and on reported check runs), `tests/unit/actions/tide-actions.test.ts` (the existing repository forms with `ws=_tide` write only TIDE's file; TIDE is never the active workspace; a matter named `tide` stays a matter), `tests/unit/relocate.test.ts` (TIDE's file is relocated, and a matter named `tide` with it as a matter), `tests/unit/hosted.test.ts` (TIDE behind the login), `tests/e2e/tide.spec.ts` (navigation, empty state, connect and scan in TIDE's workspace, rescan, dashboard, through to the comparison, the study workspace unchanged) and `tests/e2e/hosted-login.spec.ts` (TIDE after login, with the demo banner).
