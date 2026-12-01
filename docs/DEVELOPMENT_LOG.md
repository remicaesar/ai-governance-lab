# Development log

## 2026-12-01 — private GitHub repositories (M11.4b)

Branch `fm/aigl-m11-4b-private-github` (Linear EMI-88). No migration. `npm run repo:token -- set|clear|status` (`scripts/repo-token.ts`, `lib/repo-fetch/token.ts`) keeps a read-only GitHub token in the macOS keychain; `npm run repo:fetch` uses it for a repository the GitHub API does not show as public, after `checkReadOnlyAccess` (`lib/repo-fetch/github-api.ts`); *Remove* on a GitHub connection deletes its cached copy (`removeConnectionAndCache`). Behaviour in `docs/REPO_ASSESSMENT.md` ("Private repositories").

### Decisions

- **Public or private is asked of the GitHub API anonymously**, not given as a flag: a public repository never reads the token, and a private one without a token fails with the `repo:token -- set` instruction. Costs one anonymous API request per fetch (60 per hour without a token).
- **Fine-grained tokens only** (owner's decision, review round 1). A classic token needs the write-capable `repo` scope for any private repository, so a classic path could never fetch one; `set` refuses a classic token (and the keychain read refuses one stored earlier) with a message asking for a fine-grained token with *Contents: Read-only*. `status` shows presence and kind only and makes no network request. For a fine-grained token, `permissions.push: false` on the repository rules out contents writes; when the user can push, a contents-write probe that cannot succeed (`POST …/git/refs` with `{}`: 422 = may write contents → refuse, 403/404 = cannot unless rate-limited (`retry-after` or `x-ratelimit-remaining: 0` → refuse, try again later), anything else → refuse). **Only contents writes are checked** (owner's decision, review round 2): GitHub offers no way to list a fine-grained token's other permissions (issues, pull requests, administration …), so docs and messages say exactly that and the setup asks for only *Contents: Read-only* and *Metadata: Read-only*; no further probes. That GitHub authorises before validating the body is documented behaviour, unverified against the live API here (no real private token was used); a wrong assumption fails closed.
- **Token to git through `GIT_CONFIG_*` environment variables** as an `http.<origin>/.extraHeader` (Basic `x-access-token:<token>`), with `http.followRedirects=false`; never argv (visible in `ps`), the URL or `.git/config`. A local HTTP server in the tests shows git sends exactly that header.
- **`security -i` on stdin** for `set`, so the token is never in `security`'s argv; checked by hand against a temporary keychain, which showed `security -i` exits 0 even when its command fails — hence the read-back after storing.
- **Keychain only** (owner's decision, review round 1): no environment-variable token source. Off macOS, `repo:token` refuses and `repo:fetch` refuses private repositories with a clear message; public ones still fetch anonymously.
- **Redirects are never followed by the API check** (`redirect: "manual"`): a 301/302/307/308 for a renamed or transferred repository is reported as *renamed or moved; fetch it under its new URL*, for the anonymous public check as well as the authenticated calls, instead of a misleading network error.
- **Removal deletes files first, then soft-removes the connection**, only for a real directory directly inside the workspace's `repo-cache/` (real-path checks, no symlinks); scans and findings stay. The existing *Remove* button calls it; for a GitHub connection it reads *Remove and delete cached copy*.
- **Out of scope**: webhooks, model assistance; no visibility column on the connection (the page does not say whether a cached copy came from a private repository).

### Tests

Test-first (red output kept with the task: 40 failing, 2 invariants already holding). `tests/unit/repo-fetch-private.test.ts`, 40 tests after review round 1: see `docs/REPO_ASSESSMENT.md` ("Private repositories", Tests). The M11.4a CLI tests and the e2e spec now pass a stub of the GitHub API reporting the repository public, so no test contacts github.com; the e2e spec also removes the connection in the app and checks the cached copy is deleted. `tests/unit/source-freshness.test.ts` checks `repo:fetch` reaches `lib/repo-fetch/token.ts` and `github-api.ts`, `repo:token` reaches `token.ts`, and the app reaches neither. By hand: `npm run repo:fetch` of a small public repository (anonymous, fetched and registered) and of a missing one (stops with the token instruction), and `npm run repo:token -- status` (no token stored).

## 2026-12-01 — Week 2 lessons (a) and (b) from verified provisions (EMI-90)

Branch `fm/aigl-week2-lessons-ab`. No schema change, no seed change. Two Week 2 lessons with diagnostic questions, exercises and deterministic quizzes, in the Week 1 shape: `w2-l1-ai-act-architecture-scope` (architecture, Art. 2(1) scope and nexus facts, extraterritoriality, entry into force, application and transition) and `w2-l2-roles-value-chains` (operator roles, Art. 16, the Art. 25(1) triggers, substantial modification, Art. 25(2) and (4) as replaced, Art. 99(4), point (da)). Both are listed in Week 2, which stays an outline until lesson (c) exists.

### Decisions

- **Only verified text is stated as law.** Every provision cited in a provisions table, a `[[src:…]]` body link or a quiz `sourceRef`, and every provision a reading's pinpoint names, resolves VERIFIED through `provisionBasis` on the seeded library, with no exemption; the owner's 2026-12-01 sign-off is the main basis. Replaced paragraphs are cited on the amending regulation (2026/1744 Art. 1(12), 1(38)(b), 1(39)(a), 1(40)) or on the consolidated record where its check is verified (Art. 111(4), Art. 113). Quotations were compared with the Official Journal texts (CELEX 32024R1689 and 32026R1744) fetched from the Publications Office on 2026-12-01.
- **Unverified provisions are named in text, never in a row.** The lesson page shows the source record's badge on readings and provisions rows, so a row for an unverified provision on the verified AI Act record would read "Verified". Art. 2(2)-(12), Art. 3(5)-(11) and Art. 3(23) (no verified check) and Art. 25(2), 25(4) and 99(4) (REQUIRES UPDATE on the AI Act record) therefore have no provisions row and are not in a reading pinpoint. The lesson text names them with a "not yet verified in the library" note and does not state their content; exercises ask the learner to read them and decide whether to record a check. The current wording of Art. 25(2), (4) and 99(4), point (da) is cited only through the verified 2026/1744 Art. 1(12) and Art. 1(38)(b) rows (owner decision on review). No provision check was added or changed.
- **Plain-text mentions say when a provision is not verified.** Lesson (a)'s chapter table is marked orientation only (its headings, article numbers and ranges are not verified), the provisions named in the Art. 113 table (Art. 5(1a)-(1b), Art. 6(5), Art. 78, Art. 101, Arts. 102-110, Annex I) and Annex X are flagged; lesson (b) flags Annex IV, Annex I and the Art. 3 definitions.
- **The adopted Art. 111(2) reading** (2 December 2027 for Annex III, 2 August 2028 for Annex I) is labelled "Interpretation, counsel to re-check" in lesson (a), as in the provision-check note.
- **No badge behaviour change.** The lesson page and `lib/services/provisions.ts` are as on main: readings and provisions rows show the source record's status, so every Week 1 badge is unchanged. Showing each provision's own status on the lesson page is deferred to a separate change (owner decision on review). In w1-l2 the 2026/1744 pinpoint "Art. 1(6) (new AI Act Art. 4a)" and the row "Art. 1(6) — AI Act Art. 4a" now read "Art. 1(6)", with the Art. 4a explanation in the note and "why"; the gloss parsed as a separate, unchecked AI Act reference. Badges are unaffected.
- **`lessonCitations`** (`lib/content/curriculum.ts`) collects a lesson's provision citations from the three places; body links and quiz pinpoints that name no provision ("Commission AI Act page", "Abstract") are not citations.

### Tests

Test-first (red output kept with the task): `tests/unit/week2-lessons.test.ts` failed 5/5 before the lessons existed. It asserts that both lessons are in Week 2 with quizzes of at least seven questions; that every citation, and every provision a Week 2 reading names, resolves VERIFIED with no exemption; that the unverified scope and role provisions and the replaced paragraphs have no provisions row (and are indeed not VERIFIED); that lesson (b) cites 2026/1744 Art. 1(12) and 1(38)(b), VERIFIED; that the Art. 111(2) reading is labelled interpretation; that every Week 1 reading and provisions source id exists in the library (badge behaviour is unchanged because the lesson page is identical to main, not because this test checks it); and that w1-l2 cites 2026/1744 Art. 1(6), VERIFIED. E2e `tests/e2e/week2-lessons.spec.ts`: the Week 2 page lists both lessons, lesson (b) renders its provisions table, and the lesson (a) quiz saves an answer-key-graded attempt.

## 2026-12-01 — public GitHub repositories (M11.4a)

Branch `fm/aigl-m11-4-github` (Linear EMI-87). Migration `0014_m11_4_github_connections` (three columns on `repo_connections`: `source_url` default `''`, nullable `fetched_at` and `fetched_commit_sha`). `npm run repo:fetch -- https://github.com/<owner>/<repo> [--matter <slug>] [--max-mb <n>]` (`scripts/repo-fetch.ts`, `lib/repo-fetch/github.ts`) clones a public repository into the workspace's own cache (`<data>/repo-cache/<owner>__<repo>/`, or `<matters>/<slug>/repo-cache/<owner>__<repo>/` for a matter) and records it as a `github` connection; the app shows and scans it as a local repository. How it behaves is in `docs/REPO_ASSESSMENT.md` ("GitHub repositories").

### Decisions

- **CLI fetch, offline app** (owner's decision, EMI-83). The fetcher lives in `lib/repo-fetch/`, imported only by the script; the existing import-graph test now treats it as a fetcher module, so a page, route, action or component that reached it (even through a type import) fails the suite. `registerGithubConnection` in the service takes structural types for that reason.
- **Strict URL parse, no `URL` object.** One anchored pattern for `https://github.com/<owner>/<repo>[.git]`; everything else (other schemes and hosts, credentials, ports, queries, fragments, deeper paths, encodings, control characters) is refused before git runs. Since user information is refused, no credential can reach the database, the audit log or the cache's `origin`.
- **Hardening.** Shallow, single-branch, no tags or submodules; hooks and fsmonitor off; `core.symlinks=false` (also saved in the cached copy, so a scan does not report checked-out symlinks as changes); `credential.helper=` and empty askpass (anonymous clone, no keychain); `transfer.fsckObjects=true`; `protocol.allow=never` with only `https` re-allowed (so `file://` and a redirect to another scheme fail); system and global config ignored; no shell; git from an absolute `PATH` entry; a 5-minute timeout; a size cap enforced by measuring the clone folder while git writes (git is killed once it is over, default 200 MB).
- **Re-fetch is a fresh clone swapped into place**, not `fetch --depth 1` + `reset` in the old copy (the task brief suggested the latter). Same result (the remote default branch's tip), but nothing accumulates in the cache, local edits to the cached copy are discarded, a changed default branch is followed, and a failed or over-cap fetch leaves the previous copy untouched because the swap happens only after a complete clone.
- **Test seam.** `protocol.file.allow=never` rules out cloning a local bare repository in tests, and tests must not touch github.com. `fetchGithubRepository` and the CLI's `main` take an optional `transport` (clone source plus extra allowed protocol); only tests pass it, the command line cannot set it, and a test proves the default hardening refuses `file://`. Chosen over a local git daemon or HTTP server: deterministic, no ports, no extra transport to allow.
- **Per-workspace cache, relative path** (review rounds 1–3). Each workspace caches in `repo-cache/` beside its own database, so a matter's copy is deleted with the matter and no other workspace's fetch changes it; the connection stores the path relative to that folder and `npm run data:relocate` copies `repo-cache/`, so the copy moves with the workspace. `data/local` is excluded from type checking and lint, since a cache there is inside the checkout until relocation.
- **Registration.** One connection per URL (case-insensitive) per workspace, updated on re-fetch with an audit row; the cached path is checked like a local path (real path, `AIGL_REPO_ROOTS`, inside the workspace folder); a folder already connected by hand is not taken over. Those checks, and the refusal of an unknown or closed matter, run before cloning. `--label` was dropped; `--max-mb` remains.
- **Scope.** Public repositories only; no tokens (EMI-88), model assistance or webhooks.

### Tests

Test-first (red output kept with the task): `tests/unit/repo-fetch.test.ts` — 26 refused URL shapes and the accepted ones; `file://` refused by default; clone from a local bare repository through the seam (cache folder, default branch `trunk`, commit, shallow depth 1, no temporary folders left); re-fetch replaces the copy and drops a planted file; the size cap aborts, cleans up and keeps the previous copy; no tags, no submodule and symlinks only as plain files; a hook template and a smudge filter in the user's own git configuration do not run; registration creates then updates a `github` connection (audit create → update) and a scan of it completes in git mode at the fetched commit (with no uncommitted changes when the repository holds a symlink); no credential or transport URL in the record, audit or cache `origin`; `AIGL_REPO_ROOTS`; a hand-made connection to the same folder is not replaced; CLI parsing, refusal of an ssh URL and of an unknown matter with exit 2 before anything is written, separate caches per workspace, the pre-clone `AIGL_REPO_ROOTS` and same-folder refusals leaving the cache unchanged, and a matter's copy followed through `npm run data:relocate`. `tests/unit/source-freshness.test.ts` checks the CLI reaches `lib/repo-fetch/github.ts` and the app does not. `tests/e2e/repo-github.spec.ts` runs the CLI entry point through the seam against the e2e database, then checks the GitHub details and refresh command on the repositories and connection pages and scans the connection.

## 2026-12-01 — owner sign-off of the AI Act re-check against Regulation (EU) 2026/1744 (EMI-96)

Branch `fm/aigl-aiact-signoff`. No schema change, no app change. On 2026-12-01 the owner (verifier "Emir Murat Sezer") reviewed the agent re-check of 2026-11-30 (Arts. 16, 25, 43, 49, 111 and Annex III; OJ texts 32024R1689 and 32026R1744 compared with the consolidated text 02024R1689-20260727) and signed it off. The provision checks in `data/seed/sources.json` record the sign-off.

### What changed

- **AI Act record (`eu-ai-act-2024-1689`, rev 2 → 3).** VERIFIED: Art. 16; Art. 25(1),(3),(5); Art. 43(1)-(2),(4)-(6); Art. 49; Art. 111(1),(3); Annex III points 1-4, 5(a),(c)-(d), 6-8 (point 5(b) keeps its 2026-11-01 check). Art. 25(2), 25(4), 43(3) and 111(2) stay REQUIRES UPDATE (the Art. 4 / Art. 113 precedent). `Art. 99(3)-(5)` is split so that Art. 99(4) is REQUIRES UPDATE (2026/1744 Art. 1(38)(b) inserted point (da)); that check is an agent check (verifier "Claude (agent, aigl-aiact-signoff), counsel to re-check"), not part of the owner's sign-off, while Art. 99(3) and (5) keep their 2026-11-01 checks. Art. 99(1) and (6a) were not reviewed and have no check.
- **Regulation (EU) 2026/1744 record (`eu-ai-omnibus-2026-1744`, rev 3 → 4).** VERIFIED: Art. 1(12), Art. 1(19), Art. 1(42) and a new Art. 1(39)(a) check. The `Art. 1(38)` check is replaced by `Art. 1(38)(b)` (VERIFIED, the only point signed off) and `Art. 1(38)(a),(c)` (UNVERIFIED, seen but not reviewed). A whole-point UNVERIFIED `Art. 1(38)` check would have lowered a citation of point (b), because a broader weaker check lowers every citation it covers.
- **The consolidated record** (`eu-ai-act-consolidated`) is unchanged. Its checks of these provisions were optional and not signed off.
- **Round 3 interpretation.** Key dates (`data/frameworks/key-dates.json`) have no interpretation-label field. The adopted reading is therefore written into two provision-check notes, labelled "Interpretation, counsel to re-check (adopted by the owner on 2026-12-01)": the new Art. 1(39)(a) check, and the Art. 111(2) REQUIRES UPDATE check, whose earlier unlabelled "Interpretation:" sentence it replaces. The reading: the Art. 111(2) cut-off is 2 December 2027 for Annex III systems and 2 August 2028 for Annex I systems (Art. 111(2) read with amended Art. 113, third paragraph, point (c)). Screening logic and key dates are unchanged.
- **Quillmere case pack (rev 2 → 3).** The provider-obligations rationale (`aia-provider-role`) now says that the Art. 16 text was checked against the OJ text (32024R1689) compared with the consolidated text 02024R1689-20260727 and verified on 2026-12-01. It also says the row stays UNVERIFIED because Art. 3(11) has no verified check.

### How existing study databases pick this up

- **Library records.** On the next start, the `rev` bumps update both records in every database where nobody has edited them in the app: their provision checks become exactly the new set, and the dropped `Art. 1(38)` check is listed as removed in the record history. A database where someone has edited either record lists the update under **Library → Reference updates** until it is accepted. Obligation bases are computed on read, so anything that cites Art. 99(4) on the AI Act record drops to REQUIRES UPDATE as soon as the update is applied.
- **Case pack.** Revision 3 adds no records, so an existing database moves its stored pack revision to 3 and adds nothing. Under the case-pack rule (`lib/services/case-packs.ts`), records a database has already seeded are never changed. The Quillmere row therefore keeps its old rationale text there; the learner can edit it in the Compliance Lab. A newly seeded database gets the new text. The row's basis is computed on read, and it is UNVERIFIED in both cases (Art. 3(11)).

### Tests

Test-first: `tests/unit/aiact-signoff.test.ts` failed 5/5 against the previous seed and pack, then passed. It asserts through `provisionBasis` that every signed-off provision resolves VERIFIED; that Art. 1(38)(a) and (c) and Art. 1(38) as a whole do not; and that Art. 25(2), 25(4), 43(3), 111(2), 99(4), 4 and 113 resolve REQUIRES UPDATE. It also checks that the Art. 99(4) check is attributed to the agent, not the owner, that each signed-off check names the owner, the date and the copy read, that the interpretation is labelled, that the consolidated record is untouched, and that the Quillmere row is updated and still UNVERIFIED. Updated tests that hard-coded the old state:
- `tests/unit/compliance.test.ts`: the REQUIRES UPDATE list now includes Art. 99(4).
- `tests/unit/cases.test.ts`: the Quillmere pack revision is now 3, and the probe revision is now `rev + 1` instead of a literal 3.
- `tests/unit/cases.test.ts`: the cap test uses Art. 26(7). Its old probe, Annex III point 4, is now verified.

## 2026-11-30 — pull-request check from the command line (M11.6a)

Branch `fm/aigl-m11-6a-repo-check`. No migration, no app change. `npm run repo:check -- <path> [--base <rev>] [--fail-on high|medium|low] [--markdown <file>] [--json]` (`scripts/repo-check.ts`, `lib/repo-scan/check.ts`, `lib/repo-scan/base.ts`) runs the deterministic scanner on a repository and, with `--base`, on that commit read from git's object store into a temporary directory, and grades the difference; how it behaves, its exit codes and a sample GitHub Actions workflow are in `docs/REPO_ASSESSMENT.md` ("Command-line check for pull requests").

### Decisions

- **Reuse, no refactor.** The diff and the significance table were already pure (`lib/repo-scan/diff.ts`); the CLI calls `scanRepository` and `diffFindings` directly, so the CLI and the app's diff view grade every change identically. `lib/services/repo-assessment.ts` is unchanged.
- **The base from git objects, never checked out.** `git ls-tree -r -l -z` lists the commit and `git cat-file --batch` (no `--filters`, no `--textconv`) reads its regular-file blobs into a temporary directory deleted in a `finally`; the scanner reads the written files as it reads git-listed ones and the result records the commit SHA. A first version used `git worktree add` behind a `git config --list` check for filter drivers; review showed an `includeIf "gitdir:**/worktrees/**"` include hides a smudge filter from that check and still runs it during checkout, so the checkout and the config pre-check were removed rather than hardened. Tree paths are checked like the scanner's (no absolute, `..`, `.git` or control-character paths), symlinks and gitlinks are skipped, secret files are never written, the per-file and total-bytes caps apply while extracting, and the file-count cap is left to the scan of the written files (not a file-system walk, whose listing cap counts binaries) so binaries count the same way on both sides. The three new commands go through the scanner's hardened runner (`execGit`/`execGitBytes`, split out of `runGit`) from fixed templates; `--base` must match a revision pattern and is passed after `--end-of-options`.
- **Relative paths resolve against `INIT_CWD`** (where `npm` was run), not the AI Governance Lab folder `npm run` switches to.
- **The head is the working tree**, as the app scans it: identical to the head commit in a clean CI checkout; a dirty tree is flagged.
- **Exit codes** 0/1/2 with `--fail-on` (default high). A scan that hits a cap is a warning, not an error, because a partial scan of a large repository is still useful; the warning says the comparison may show changes that are not real.
- **Output hygiene.** Repository-derived text is redacted again and stripped of control characters before it reaches a terminal or a file; Markdown renders it as code spans with a fence longer than any backtick run. The Markdown lists every high and medium change and at most 50 low ones, behind a `<!-- aigl-repo-check -->` marker.
- **Scope.** No webhooks, no GitHub API, no posting, no workflow added to this repository's `.github`.

### Tests

Test-first (red output kept with the task): `tests/unit/repo-check.test.ts` on the acme fixture committed in a temp git repository — a removed approval gate exits 1 and names `oversight-removed` in text, JSON and Markdown; a README edit and an unchanged repository exit 0; a missing path, a bad base, an option as the base, an unknown option, a bad `--fail-on`, and `--base` on a non-git directory exit 2; a model-id change passes by default and fails with `--fail-on medium`; no `--base` reports the scan only; planted fake secrets never appear in any output; the temporary directory is gone afterwards and the repository's worktree list and status are unchanged; with a plain and an `includeIf`-gated smudge filter configured the base is still scanned and neither filter runs; `resolveBaseCommit` refuses option-like revisions before running git and resolves a branch name to the full SHA; relative paths resolve against `INIT_CWD`; every git call is hardened and either a fixed scanner command or a base template, with no network; untrusted text is stripped and fenced; and `npm run repo:check`, run through npm itself, returns the real process exit codes.

## 2026-11-29 — control observations in the evidence register (M11.3)

Branch `fm/aigl-m11-3-control-evidence`. Migration `0013_m11_3_repo_evidence` (three columns on `evidence_items`: `origin` default `user`, nullable `repo_scan_id`, `repo_finding_id`). A person records a confirmed oversight, logging or retention finding as an evidence item linked to a control they pick or create; how the item, the re-check flag and the gap labels work is in `docs/REPO_ASSESSMENT.md`.

### Decisions

- **Provenance as columns, not a link table.** One item comes from at most one finding; `origin` distinguishes repo-scan items, and the two ids are plain integers (no foreign keys), like `carried_from_finding_id`, so the evidence outlives its scan. `addEvidence` takes the provenance as a service-only option; no form sets it.
- **Re-check is computed on read** (`lib/services/repo-evidence-state.ts`), as stale findings are in M11.2: rejecting the finding, a rescan that no longer sees it or sees it changed, or a non-confirmed review of the same finding in the latest scan flags the item; nothing is written, unlinked or deleted. `staleFindings` moved into that module (re-exported from `repo-assessment.ts`) so `systemGapView` can use it without an import cycle.
- **Gap analysis behaviour.** `hasEvidence` has no operational-versus-technical distinction, so a repo-scan item clears "no evidence" for an operating control. It is labelled instead: a low substantive *evidence technical only* finding when a control's only evidence is repo-scan items, and one medium substantive *evidence recheck* finding per control listing every flagged item, each under every obligation the control addresses (capped at low and marked voluntary under a voluntary obligation) (control-level substantive findings now render in the gap view and the system report when the control addresses none).
- **New evidence kind** `source_code` ("Source code (technical observation)"); the technical-only label follows `origin`, not the kind, so editing the kind does not remove it.
- **Scope**: the finding must be confirmed and the system confirmed from a scan of the same repository; one item per finding per system. No GitHub, no model, no automatic control creation, no change to any legal status.

### Tests

Test-first (red output kept with the task): `tests/unit/repo-evidence.test.ts` — the acme fixture committed in a temp git repository; confirm finding → record as evidence → linked control → gap labels → reject → flagged and kept, with the report section; a rescan without the gate flags it; a new control through `addControl`; refusals (unconfirmed, ineligible, unrelated system, foreign control, no control, duplicate). Action test in `tests/unit/actions/repo-assessment-actions.test.ts`; e2e `tests/e2e/repo-evidence.spec.ts` for the record-as-evidence journey.

## 2026-11-29 — repository rescan and diff (M11.2)

Branch `fm/aigl-m11-2-rescan-diff`. Migration `0012_rescan_diff` (one nullable column, `repo_findings.carried_from_finding_id`). A manual rescan of a connected repository is compared with its previous completed scan; how matching, carried reviews, stale findings, the significance table and reassessment proposals work is in `docs/REPO_ASSESSMENT.md` ("Rescan and diff").

### Decisions

- **Computed on read, except carried reviews.** The diff, stale status and reassessment proposals are recomputed from stored findings wherever they are shown; only a carried review is written, on the new scan's own findings at insert time, with `carried_from_finding_id` naming its source. A column rather than a note keeps the provenance queryable and the review note verbatim.
- **Stale is a view, not a status write.** Writing `stale` over a confirmed finding would lose the review and silently lapse the field origins of the inventory record confirmed from it; the finding keeps its status and is shown as stale next to it, as *not seen* (removed) or *changed* in the latest scan. Stale is relative to the connection's latest completed scan.
- **Moved lines are changes, not new findings, and are re-reviewed.** Matching is line-insensitive (three passes inside each fingerprint), but a review is carried only across an unchanged pair, as specified: a reviewer confirmed evidence at a location, and a moved or edited line is re-checked.
- **Significance is a fixed, ordered table on subject novelty** (`SIGNIFICANCE_RULES` in `lib/repo-scan/diff.ts`): "new" means absent from the whole older scan, so a dependency moving between files is low. Model id changes are medium both ways (removed and added).
- **Reassessment is a proposal through the existing re-screen flag.** `repoRescreenReasons` is a sibling reason source merged into `systemProposals().rescreen`, so the system page, the matter dashboard ("outdated") and everything reading that list see it without a new mechanism. It clears when the person saves a screening after the later scan and stays clear until a later scan adds further high or medium changes (compared with the latest scan that finished before that screening, not with the confirm-time scan); a system with no screening gets no reason; no dismiss button and no automatic change to `ai_systems`, its components, field origins or screening.
- **Report comparison base**: the scan the system was confirmed from against the latest completed scan when one exists, otherwise that scan against its predecessor; sections are now numbered as they are emitted.

### Tests

Test-first: `tests/unit/repo-scan-diff.test.ts` (classification, line-insensitive pairing of repeated findings, every significance rule) and `tests/unit/repo-rescan.test.ts` (the acme fixture committed in a temp git repository, then a second commit adding a Mistral import, deleting the approval gate and inserting a line above the refund call: classification, carried reviews and their label, no carry across a changed finding, stale in the old scan (removed and changed findings) with its stored rows unchanged, the `ai_systems` row, components and link unchanged, the reassessment proposal and re-screen reason until the screening is re-saved and not reopened by a rescan of identical code, no repository re-screen reason without a screening, the report section, no carry across connections and no comparison with a failed scan). Playwright `tests/e2e/repo-rescan.spec.ts` runs the rescan through the real forms.

## 2026-11-29 — repository-native AI governance, vertical slice (M11.1)

Branch `fm/aigl-m11-repo-scan`. Migration `0011_repo_assessment`. A local repository is scanned by a deterministic scanner, a person reviews the findings, the reviewed candidate is confirmed into `ai_systems`, the existing screening and downstream workflow take over, and a new report product documents the result. How it works, the detectors and the threat model are in `docs/REPO_ASSESSMENT.md`.

### Decisions

- **Local repositories only; no model.** GitHub would break the no-outbound rule (`tests/unit/source-freshness.test.ts`) and needs its own decision (M11.4); `lib/services/llm.ts` stays disabled, so the scanner is fully deterministic.
- **The scanner is pure** (`lib/repo-scan`: no db, Next.js, service or network imports — checked by a test that runs a scan with fetch and sockets refused and only the fixed git commands allowed) and returns a Zod-validated result; storage is `lib/services/repo-assessment.ts`, forms `app/actions/repo-assessment.ts`. Repository tables live in each workspace's own file, so matter isolation comes from the existing per-matter databases.
- **Git is the first spawned process.** Fixed read-only commands via `execFile` with fsmonitor/hooks/pager overridden, system and global config off, `protocol.allow=never`, timeout, buffer cap, abort signal, the binary taken from an absolute PATH entry and run with `-C` from outside the repository. Beyond the plan's four commands, `git config --list` runs first so that `git status` is skipped when the repository defines filter drivers (a clean filter is a second code-execution vector besides fsmonitor); the dirty flag is then recorded as unknown.
- **Findings never change status by themselves.** Status starts as the detector's basis (observed/inferred) and changes only through a person's review (reject and needs-clarification require a reason), following the source-policy precedent of automated evidence, human decision.
- **One candidate per scan, from confirmed findings only.** Proposed fields carry `{origin, findingIds, verified}`; `verified` means confirmed and a literal match, so heuristic fields (approval gates, autonomy level) are proposed unverified. Purpose, jurisdiction, nexus and intended users are entered by the reviewer.
- **Screening pre-fill is limited to three technical facts** (`g_built_on_gpai`, `d_personal_data`, `us_payments`), only ever "yes", saved with the note "Pre-filled from repo scan — confirm each answer"; every other question stays outstanding. The full question-by-question mapping is in `docs/REPO_ASSESSMENT.md`.
- **Fake secrets and hostile parts are generated at test time** (secret strings assembled from pieces, `.env`, symlinks, oversized file, `node_modules`, the hostile `.git/config`), so nothing secret-shaped or executable is committed; the committed hostile fixture holds only inert text and a small binary file.
- **Report rendering**: tables and key/value blocks gained an optional `code` marker; Markdown renders those cells as inert code spans (backtick-safe fences), so repository-derived paths, subjects and snippets cannot inject links, images or HTML. Word output is plain text as before.

### Tests

Unit tests per detector, redaction, path rules, the acme fixture scan (every category found; every finding points at its real line), the hostile fixture (symlinks, excluded and oversized files, secrets, prompt injection, caps, cancellation, fsmonitor and filter driver with a control run), scanner boundary, the service flow on in-memory SQLite (connections, scans, review, candidate, confirm with field origins and pre-filled screening, report), secrets through database, backup, report and audit log, matter isolation, server actions through the harness, and a Playwright journey in a matter. Backup and audit coverage tests include the four new tables and entities.

## 2026-11-17 — source coverage and discovery (M6)

Branch `fm/aigl-m6-coverage`. Migration `0010_development_candidates` (renumbered after M8's `0007_ia_registers`, M7's `0008_m7_deadlines_obligation_proposals` and M9's `0009_m9_report_issues` merged first). How discovery works is in `docs/SOURCE_POLICY.md` ("Discovery"); this entry records the decisions only.

### Decisions

- **Discovery is a queue, never an insert**: `npm run sources:discover` writes `development_candidates` rows (unique `candidate_key`, response hash, verbatim evidence) and a run report; accepting creates an UNVERIFIED development (origin `monitor`), dismissing records a reason. A test runs discovery over the seeded database and compares every development, source, provision check and verification before and after.
- **eu-cellar uses SPARQL**: the Cellar endpoint returns JSON for `resource_legal_amends_resource_legal` and `act_consolidated_consolidates_resource_legal`; Cellar also links the consolidated versions of acts the watched act amended, so only CELEX numbers of the form `0yyyyXnnnn-date` of the watched act count. The CELEX recipe now accepts consolidated numbers (`02024R1689-20260727`).
- **Last run per adapter** in `meta` (`discovery_last_run:<adapter>`), advanced only when every request of the run succeeded (to today, or to the date read through when a read cap stopped the adapter); first run looks back 30 days.
- **HTTP types split out** (`lib/sources/http-types.ts`) so the server-side queue service can type the adapters without reaching `lib/sources/fetchers/http.ts`; the no-network import-graph test now also covers `lib/monitoring/discover.ts`.
- **Per-record verification in the seed**: a seed record may carry `verification` (verifier, date, method) and a provision entry `verifiedBy`/`date`, so an agent check on 2026-11-17 is recorded as such while older provision checks keep the 2026-11-01 build-session verifier. History entries take the record's method (`agent`).
- **Coverage (6a)**: 34 new records, each fetched before it was added; ISO/IEC 42005, 22989, 23053, 42006, HUDERIA, California SB 53, the ICO automated-decision guidance, Utah, Illinois (HB 3773, BIPA) were **not** added because no official page could be fetched to confirm them. Provision-level verification by the agent is listed in the PR; every agent-verified record names its scope in its note (enforced by a content test).
- **Findings that changed records**: EO 14110 was revoked by EO 14148 Sec. 2(ggg) (record now VERIFIED as revoked; REQUIRES_UPDATE resolved); the CFPB withdrew Circulars 2022-03 and 2023-03 as of 12 May 2025 (the press-release record is REQUIRES_UPDATE); the AI bill record now points at TBMM 2/2234 (in committee); a Presidential Circular of 17 August 2026 issued the Türkiye AI Action Plan 2026-2030; the Turkish strategy page became `manual` (it times out for scripts); Cellar lists Regulation (EU) 2025/327 as amending the CRA.
- **US module**: each question carries a `refCheck` (verified / partly / unverified, with the copies read); the caveat moved from the module to each finding whose reference is not fully verified. `US_RULESET_VERSION` is `us-screening-2026-11-17`.
- **Tests that used the seed as a fixture** (GDPR verified for Arts. 22 and 99 only; one US sub-jurisdiction; the Turkish strategy record's html recipe) were moved to provisions and records that are still in that state, or made revision-relative, keeping what each test checks.

## 2026-11-17 — case packs ready to use (M10)

Branch `fm/aigl-m10-cases`. No schema change. The pack format is in `data/README.md` and the cases in `docs/COMPLIANCE_WORKFLOWS.md` ("The seeded case packs"); this entry records the decisions only.

### Decisions

- **Discovery, not registration**: `lib/content/cases.ts` lists `data/case-studies/*/` and validates each pack's three files with Zod (cross-references between keys, `sinceRev` ordering, names ending in "(fictional)", an exercise's links naming the pack's own systems). An invalid pack fails loudly; `npm test` fails with it. Packs read from disk at runtime, as lessons do (`turbopackIgnore` on the paths, build has no tracing warnings).
- **Revisions without a schema change**: the applied revision and the row id of every seeded record key are stored per pack in `meta` (`case_pack:<id>`), so this milestone adds no migration while M6 and M7 change the schema. A pack `rev` bump adds the records introduced since, linked to the earlier ones by key, with audit rows naming `case pack <id> rev <n>`. Unlike library sources (M4), existing case records are never updated: they are exercise material the learner is meant to edit and delete, so a revision only adds, and a record the learner deleted (hard-deleted risks and evidence included) is never re-created. A database seeded before packs had revisions counts as rev 1; its Quillmere rows are matched in the order the original seeder inserted them (so learner edits do not break the match), falling back to system name, provision and control description. Nothing is attached to a soft-deleted parent: a deleted organisation defers the whole revision, and a record skipped for a deleted system leaves the stored revision unadvanced so it is added once the system is restored (module header of `lib/services/case-packs.ts`).
- **Verification cap at seeding**: a pack obligation recorded VERIFIED is stored UNVERIFIED unless its cited provision is VERIFIED in that database's library (the same cap as the app's forms). A unit test requires every pack to need no capping, so the pack data itself says what the library supports. This changed one Quillmere row: the AI-literacy citation on Regulation (EU) 2026/1744, previously stored VERIFIED and shown UNVERIFIED, is now recorded UNVERIFIED in the pack. Existing databases keep their stored value (records are never updated) and display as before.
- **Quillmere rev 2**: the fraud model and the chat assistant, which the scenario always described and the Week 2 assignment asks to classify, became systems of their own; QPD Engine gained four risk-register rows and two evidence items with deliberate gaps. Rev-1 records are unchanged, so fresh and older databases differ only by what rev 2 adds. Seeding order keeps Quillmere first, so system 1 and organisation 1 are still QPD Engine and Quillmere.
- **Deadlines follow M7**: a pack obligation may carry `deadlineKey`; the loader refuses an unknown key date or a deadline that differs from the key date's date, and the seeder stores the key so `syncTiedDeadlines` moves it with the law. Annex III obligations in the new packs are tied to the Annex III application date.
- **Week 7 uses the reports that exist today** (system report and engagement report); the M9 report products had not merged when this was written.
- **Sources**: the new packs cite only records in the library. The US instruments the plan names (NYC Local Law 144, the Illinois provisions, EFTA/Regulation E, FTC Act s. 5) are not in the library on main, so the scenarios name them as pointers "from memory, not verified" and the exercises ask the learner to locate, record and verify them; none is cited as a source.
- **Routes**: `/compliance/cases` and `/compliance/cases/[id]`; `/compliance/case-study` redirects to the Quillmere case. Week pages, the portfolio and the system page link to the case of the record.
- **Names**: Corvane Talent, Tidewren Labs and Velderhaven were checked with a web search on 2026-11-17 and matched no company or place of that exact name; the plan asks a reviewer to repeat the check.

## 2026-11-17 — workflow from screening to obligations, with dates tied to the law (M7)

Branch `fm/aigl-m7-workflow`. Migration `0008_m7_deadlines_obligation_proposals`. The workflow itself is described in `docs/COMPLIANCE_WORKFLOWS.md` (steps 3, 4, 6 and 13, "Key dates and deadlines"); this entry records the decisions only.

### Decisions

- **Key dates are content, read at run time**: `data/frameworks/key-dates.json`, validated by `lib/content/frameworks.ts` (full calendar dates that exist, unique keys, every key date and catalogue entry citing a library source). The screening ruleset reads every date it states from it; a test fails if an ISO or written-out date literal is left in `lib/assessment/classification.ts`. They are not copied into SQLite, so the plan's "through the M4 seed update" became: deadlines tied to a key date are moved to its current date whenever a database is opened (`syncTiedDeadlines`, called from `openDatabase` for the study database and every matter), each move with an audit row whose actor names the key-dates version. A closed matter is never written; its pages and reports show the current date with "recorded as …".
- **Citation of the high-risk dates**: the plan and the old finding text said "Art. 113(c)". The Official Journal excerpt in `tests/fixtures/sources/` shows that original point (c) is Art. 6(1) (2 August 2027) and that there was no Annex III date; which point of amended Art. 113 carries 2 December 2027 was never recorded. The key dates therefore cite "Art. 113 as amended by Reg. (EU) 2026/1744 Art. 1(40)" (verified on the amending regulation's record), and the high-risk finding now names its own key date (Annex III or Annex I). `RULESET_VERSION` was not bumped: the screening logic and every date are unchanged; results now carry `keyDatesVersion`.
- **Deadlines**: `deadline` must be YYYY-MM-DD (and exist); `deadline_key` ties it to a key date, and a typed date that contradicts the key date is refused rather than ignored. The field is a text input so a free-text deadline recorded before validation is shown as it was; saving that obligation then asks for a valid date. Reports print "2027-12-02 — tied to Applies from: …".
- **Obligation catalogue**: `data/frameworks/obligation-catalogue.json` with a closed set of screening conditions. Every AI Act entry also requires that applicability is not ruled out on the answers (it is proposed when applicability is undetermined). Beyond the plan's list it carries Art. 50(2), GDPR Art. 22 and CCD2 Art. 18, which the screening already flags. US-module findings get entries only where the library holds a source (credit decisions → the CFPB guidance record; Colorado → SB24-205), both unverified pointers; the other US findings have no library source yet (M6 adds US sources) and the content test requires one. AI literacy uses the same provision text as the seeded case and therefore stays an unverified pointer.
- **Decisions, not proposals, are stored**: `obligation_proposals` holds accepted (with the obligation created) and rejected (with the reason) decisions; open proposals are derived from the latest screening. An organisation-level entry is decided once for the organisation. Accepting records the entry's source and provision (copied into a matter from the study library), the basis its provision checks support today, `implementation_status = not_started`, the tied deadline and `obligations.provenance`; the analyst may edit the wording, actor, rationale, controls, evidence, owner, deadline and open question first.
- **Re-screen flag**: shown on the system page and in the progress view when the latest screening's ruleset, US-module version or key-dates version differs from the current one.
- **Progress view**: `/matters/<slug>` only (matters, not the study workspace); counts in a table, no chart, so no visx dependency. "Report state" waits for M9.
- **Lint**: adding the dynamic `/matters/[slug]` route made `@next/next/no-html-link-for-pages` flag the Settings page's `<a href="/matters">`; it is now a `Link`.

### Tests

- `npm test` — 271 passed (22 new in `tests/unit/obligation-catalogue.test.ts`, 1 in `tests/unit/classification-key-dates.test.ts` screening against shifted key dates, 6 new action tests in `tests/unit/actions/proposal-actions.test.ts` submitting the real accept, reject and deadline form fields).
- `npm run test:e2e` — 17 passed; the matter journey now screens the system in the wizard, accepts two proposals (one edited), rejects one with a reason, checks the matrix, the report ("Accepted from obligation catalogue entry …", "tied to", "considered, not applied") and the progress view.

## 2026-11-17 — impact-assessment risk register, evidence register, remediation plan (M8)

Branch `fm/aigl-m8-registers`. Migration `0007_ia_registers`. How the registers work is in `docs/COMPLIANCE_WORKFLOWS.md` (steps 5, 8 and 10); this entry records the decisions only.

### Decisions

- **Tables**: `ia_risks` (linked to the impact assessment; adding a risk to a system with none creates an empty draft assessment, audited) with `ia_risk_controls`; `evidence_items` (one system) with `evidence_controls`; `remediation_actions` (one system; obligation, control and risk links `ON DELETE SET NULL`). All five are in `fullBackup`. The plan's text left open whether evidence and actions may be organisation-level; they belong to one system, and may link the organisation-level obligations and controls that apply to it.
- **Removal is a hard delete with an audit row** (like components and dependencies), not a soft delete: the plan did not extend M2's soft delete to these records. The audit snapshot of a risk carries `systemId` and `controlIds`, so a system's Change log annex finds it.
- **Links to records deleted since**: lists show only links to live controls in the system's scope; saving a risk or evidence form keeps a stored link to a control that is no longer live (the form cannot show it), and a remediation action keeps an unchanged link to an obligation or control deleted since.
- **"No evidence"**: an operating control has evidence when its evidence field is filled in or an evidence item is linked to it (`hasEvidence`). Controls now carry `evidenceItemIds`.
- **Scores**: both likelihood and severity, or neither (also for the residual pair). The band (1–4 low, 5–9 medium, 10–16 high, 20–25 very high) is indicative and labelled as not a legal threshold.
- **Templates** add only rows whose description is not already in the register, so a second application adds nothing. The rows are generic prompts that cite no provision.
- **Files**: the study workspace has no `files/` folder, so file evidence and uploads are refused there. A path is checked on save only when it changes, so a file moved later does not block editing other fields; the tab flags a recorded file that is no longer there. Uploads go to `files/uploads/` with an extension allow-list and a 10 MB cap; `experimental.serverActions.bodySizeLimit` is set to `11mb` for the multipart overhead (the Next default is 1 MB). Nothing reads, parses or serves file contents.
- **From a gap**: the server looks the finding up again in the current gap analysis by kind, obligation and control; the form's text is not trusted. One action per finding, matched on the finding's kind and the obligation and control stored at creation (`gap_obligation_id`, `gap_control_id`), not on the action's editable links.
- **New dependencies**: `@visx/group` and `@visx/scale` 4.0.0 (2026-06-11), pinned exactly. The matrix is rendered on the server as SVG with the theme's colour tokens; no client JavaScript.

## 2026-11-17 — source refresh command (M5)

Branch `fm/aigl-m5-refresh`. Migration `0006_source_checks`. How the refresh works is in `docs/SOURCE_POLICY.md` ("Source refresh"); this entry records the decisions only.

### Decisions

- **CLI only, statuses untouched**: `npm run sources:refresh` writes `source_checks` rows, review items, the local cache and a run report; it never writes the `sources` table or a provision check. A test runs it over the whole seed registry and compares every status, note, verifier and date before and after. No page, route, action or component reaches the fetchers, the refresh or `unpdf` (unit test over the TypeScript import graph).
- **Recipes outside the revision hash**: the fetch recipe columns are not seed-managed state (`SOURCE_STATE_FIELDS`), so adding them did not invalidate the stored `seed_hash` of existing databases, and a recipe change needs no `rev` bump. Seed recipes are applied on every start unless the user set the recipe in the app (`fetch_recipe_origin = user`).
- **Baselines**: "changed since verified" compares, separately for each endpoint and recipe, the first successful check made after the verification was recorded (its `source_verifications` timestamp; the date only for seed and migrated verifications) with that endpoint's newest successful check. A refresh compares a reading only with the previous reading from the same endpoint, so the EUR-Lex fallback is a first reading, not a change. `source_provisions.excerpt_hash` is no longer written. A change between a verification and the first check after it cannot be detected (documented).
- **Provision excerpts**: an article's container ends at the next article in the document's own sequence (the next five numbers, or the same number with a later letter), so articles inserted by an amending act ("Article 75b") do not cut the amending article short. Instrument-qualified references (for example "GDPR Art. 22(1)" on a CJEU record) are not located; the check says so.
- **Cadence**: by source type (7 / 14 / 30 / 180 days); judgments monthly (the plan named no cadence for them); manual sources at least every 30 days.
- **Seed recipes after the first live run**: EUR-Lex home (HTTP 202 challenge) and the ISO 42001 catalogue page (403 on 2026-11-17, where the plan's 4.2 table recorded 200) became manual, joining Colorado, Council of Europe, ICO, UNESCO, ISO 23894 and the Federal Register home. The Turkish national AI strategy page stays `html` and currently fails (connection timeout), so it surfaces as failing rather than silently manual.
- **Politeness**: requests to one host are spaced two seconds apart and an HTTP 429 is retried once after Retry-After (capped at 30 s); the first live run without spacing got 429 from the Commission's site.
- **`sources:check`** now runs the refresh in reachability-only mode (block-page aware, records nothing); `scripts/check-source-urls.ts` remains as a wrapper keeping its old id filter.
- **New dependency**: `unpdf` 2.1.0 (2026-10-30), pinned exactly, used only by the CLI.
- **Not installed**: the launchd job (`npm run sources:schedule`) is rendered and documented; nothing was installed.

## 2026-11-17 — organisation-level obligations, many-to-many controls, gap analysis rework (M3)

Branch `fm/aigl-m3-obligations`. Migration `0005_org_obligations_control_links`.

### Decisions

- **Scope of a record**: obligations and controls carry `organization_id` (not null) and a nullable `system_id`; null means organisation-level. An organisation-level obligation applies to every live system of the organisation: each system lists it read-only after its own (`listApplicableObligations`), and it is edited on the new organisation page, `/compliance/orgs/[id]`. The services take a system id or `{ organizationId }` (`ScopeArg`); forms send `systemId` or `organizationId`.
- **Many-to-many controls**: `control_obligations` (primary key control + obligation). The migration moves each `controls.obligation_id` into one join row and drops the column. A system's control may address its own and the organisation-level obligations; an organisation-level control any live obligation of the organisation; never across organisations. A link stays when either side is soft-deleted; lists and the gap analysis read only links to live records, and the edit form keeps a link to a deleted obligation ticked until it is unticked. Control audit rows carry `obligationIds` before and after.
- **Per-system gap analysis**: a system's own and the organisation-level obligations against its own and the organisation-level controls (`systemGapView`). A system's own control addressing an organisation-level obligation covers it for that system only. Findings about an organisation-level control's own record (testing method, links) are shown on the organisation page and once in the engagement report, not repeated in every system.
- **Substantive versus record hygiene**: each finding has a `category`. Substantive: no control (high), ineffective (high), not yet implemented (one finding while any linked control is at design stage, medium), no evidence (only when implemented or tested controls exist and none has evidence, high), open question, unclear status, basis requiring update (medium). Hygiene: no owner (medium), no testing method (only once a control operates, medium), unverified basis (low), unlinked control (low). Substantive findings sort first.
- **Voluntary commitments**: an obligation whose source type is `nonbinding_framework` or `technical_standard`, or that is marked `voluntary`, gets findings capped at low that say "Voluntary commitment, not a legal gap (reason)".
- **Reports**: findings by obligation print substantive findings only; hygiene is a "Record hygiene" annex (per-system report) or subsection (each engagement annex). The engagement report's cross-cutting section prints each organisation-level obligation once, with its controls and each system's substantive findings, followed by the record hygiene of the organisation-level obligations and controls; the annexes refer to it instead of repeating it, and their hygiene subsections cover only the system's own obligations. The system change log includes the organisation-level records.
- **Migrations and foreign keys** (found while building): drizzle's better-sqlite3 migrator runs every pending migration inside one `BEGIN`, where `PRAGMA foreign_keys=OFF` is ignored, so the table rebuild (`DROP TABLE obligations`) would have fired `ON DELETE CASCADE` on the new join table and silently lost every migrated link. `migrateDatabase` (`lib/db/open.ts`) now turns enforcement off around the migrator, runs `foreign_key_check`, and turns it back on. The migration test fails without it.
- **Quillmere seed**: AI literacy (Art. 4, as replaced by Reg. (EU) 2026/1744) is recorded once for the organisation; the classification-memo control addresses both the classification and the provider-role obligations (its stated purpose is "Record role and risk-tier analysis"). Existing databases keep their records as they were; only new seeds use the new mapping.
- **Quillmere gap counts** (seeded system, study database): before, 27 findings (12 high: 9 no control, 3 no evidence; 13 medium: 9 open questions, 2 design-stage, 1 unclear status, 1 no testing method; 2 low: unverified basis). After, 25 findings: 22 substantive (9 high: 8 no control, 1 no evidence; 13 medium: 9 open questions, 3 not yet implemented, 1 unclear status) and 3 record hygiene (1 no testing method, 2 unverified basis). "No control" drops by one because one control now addresses the provider-role obligation; "no evidence" drops by two because design-stage controls no longer produce it.

## 2026-11-17 — trustworthy source records (M4)

Branch `fm/aigl-m4-sources`. The rules themselves are in `docs/SOURCE_POLICY.md` (provision checks, verification history, reference data revisions); this entry records the decisions only.

### Decisions

- **Provision-level checks** (`source_provisions`, migration `0004_source_provisions.sql`): an obligation's basis is VERIFIED only when the source and every cited provision are. **Strict rule**: a cited provision takes the lowest status among every check that covers it, broader ones included, so a narrower check cannot lift a weaker check on its parent. The displayed and reported basis is the lower of the stored status and what the source supports today; the basis select offers REQUIRES_UPDATE.
- **Instrument-qualified references**: a reference qualified by another instrument (for example "AI Act Art. 4" cited on the Regulation (EU) 2026/1744 record) is not covered by a same-numbered check on the linked source. A record's own instrument is read only from a numbered designation at the start of its title, never from a short name such as "AI Act" or "GDPR".
- **Verification history**: append-only `source_verifications`; metadata edits are recorded and never change the status.
- **Versioned reference data**: every seed source, development and comparison entry has a `rev`. Untouched records take a newer revision on start, with history; locally edited records are not overwritten and are flagged with a field diff and an accept action (`/library/updates`). An applied revision replaces the record's provision checks rather than merging them. `meta.seed_version` is now read.
- **Taxonomy**: nullable sub-jurisdiction (for example `US-CO`) with a library filter; source types `private_rulebook`, `uniform_model_law`, `consolidated_text`.
- **Matters**: library snapshots copy provision checks; drift from the study library is shown, and refreshing the matter's copy records history in the matter.
- **Deliberately left out**: no per-record verification override in the seed, no per-entry `asOf` override on comparison entries, no "keep my version" option for pending reference updates.

## 2026-11-17 — edit, soft delete and audit trail (M2)

Branch `fm/aigl-m2-audit`. Migration `0003_edit_soft_delete_audit`.

### Decisions

- **Soft delete, not hard delete**: `deleted_at` and `deleted_reason` on organisations, systems, obligations and controls. Deletion does not cascade: a deleted organisation hides its systems and a deleted system hides its records through the list and get functions, so restoring the parent brings back exactly what was there, and records deleted on their own stay deleted. The Deleted records panel lists only records deleted directly and says when one stays hidden behind a deleted parent. Components and dependencies keep their existing hard removal; the audit row keeps what was removed.
- **Audit trail**: `audit_log` (time, entity, id, action, before/after JSON, actor) written by the services in `lib/services/compliance.ts` inside the same transaction as the change (a savepoint inside the intake and plugin-import transactions). Covered: organisations, systems, components, dependencies, impact assessments, obligations, controls. Screenings are not duplicated into it: each is already an immutable row. The actor is the matter's "prepared by", else "owner"; a save that changes nothing writes nothing. Seeded records have no creation entry.
- **Edits re-validate**: an obligation edit re-applies the verification cap; a control may only be newly linked to a live obligation of its own system, and an unchanged link to an obligation deleted since is kept (the gap analysis and the report count it as unlinked).
- **Change log annex**: opt-in (`?changelog=1` on the report exports), per system or per organisation; it prints each change in full, deleted records included. The default report is unchanged.
- **Backup coverage**: `BACKUP_TABLES` in `lib/services/backup.ts`; `tests/unit/backup.test.ts` fails for any table in the schema or the migrated database that the JSON backup misses (N19).
- A plugin re-import skips records whose system was deleted or is hidden by a deleted organisation, and its message names the record to restore from Deleted records (no duplicate, no automatic restore).

## 2026-11-17 — baseline hardening (M1)

Branch `fm/aigl-m1-baseline`.

### Decisions

- **CI** (`.github/workflows/ci.yml`): Node 22 on `ubuntu-latest`, `npm ci`, type check, lint, unit, build, e2e with the runner's Google Chrome; all data under `tests/.tmp`, no artifacts. Merges wait for it.
- **Next.js 16.4.5** and `eslint-config-next` 16.4.5, pinned exactly (GHSA-mfr8-8qww-v76h covers 16.3.0–16.4.4; 16.4.5 was 14 days old). `npm audit --omit=dev` is clean.
- **Data out of the checkout**: default data directory is the per-user app-data directory (`lib/db/data-dir.ts`); `AIGL_DB_PATH`, `AIGL_MATTERS_DIR` and the new `AIGL_DATA_DIR` win. An existing `data/local/aigl.sqlite` keeps being used, with a notice, until the owner runs `npm run data:relocate` (copy, `integrity_check`, summary, `RELOCATED.txt` marker; never deletes, never overwrites). The repository database deliberately wins over an app-data database until relocation, so a database created elsewhere can never silently replace the one in use.
- **Screening wizard**: choosing another system navigates to that system's wizard; the saved system comes from the page, not the picker (fixes answers being saved against the wrong system).
- **Form actions**: every form action returns `{ ok, message }` through `ActionForm`; a closed matter answers with a message instead of an error page.
- **Build tracing**: dynamic data-path file access is marked `turbopackIgnore`; `next build` reports no warnings.
- **Tests**: `tests/unit/actions/harness.ts` calls server actions with real `FormData`; `AIGL_E2E_PORT` sets the e2e port.

## 2026-11-02 — client-readiness milestone (m2)

Driven by the gap list of a dry-run engagement on a real company (kept outside this repository). Built on branch `fm/aigl-client-ready-m2`.

### Decisions

- **One SQLite file per client matter** (`data/local/matters/<slug>/matter.sqlite`), same schema and migrations as the study database, no seed. A matter file describes itself (`matter_info`), so backup, return and deletion work per matter. The study database's JSON backup therefore no longer contains client records.
- **Workspace resolution**: pages use `?ws=`, then the active-matter cookie; server actions use only the form's `ws` field, so a stale tab cannot write into a different matter. Closed matters are read-only.
- **Library in matters**: cited study-library sources are copied into the matter file (`library-snapshot`); matter annotations stay in the matter.
- **Neutral export template**: legend "Confidential - draft for review by counsel", no firm name or letterhead (owner's choice). Word export with `docx` 9.11.0, pinned exactly to a release more than two weeks old; rendered in-process from the same document model as Markdown.
- **Screening ruleset `aia-screening-2026-11-01.2`**: N/A with reason, relevance rules, Art. 2(1) facts. **US module `us-screening-2026-11-01`**: references given from general knowledge and labelled unverified — they were not checked against primary text in this milestone.
- `organizations.is_fictional` replaced by `org_type` (migration 0001 maps non-fictional rows to `real_client`; 0002 drops the column).
- Includes the earlier fix that made adding an obligation from the system page fail (status field missing from the form).

### Tests at the end of the milestone

- typecheck, lint: clean. Unit: 69 tests (matter isolation, report completeness in Markdown and Word XML, intake, plugin round trip, screening). E2E: 6 tests including the matter create-to-report journey. Production build: passes.

## 2026-11-01 — initial build (release 0.1)

Environment: macOS (Apple M4 Pro), Node 22.23.1, npm 10.9.8, Claude Code 2.1.316. Built in an isolated git worktree on branch `fm/aigl-mvp-b1` of the existing local repository (no remote).

### Decisions

- **Stack**: Next.js 16.4.3 App Router with Turbopack, React 19.3, Tailwind 4, TypeScript strict, better-sqlite3 13 + Drizzle 0.45 (migrations via drizzle-kit), Zod 4, Vitest 5, Playwright 1.64.
- **Cache Components disabled** (the create-next-app default enabled it); pages are dynamic because they read SQLite per request.
- **No web fonts** (system font stacks) so builds need no network.
- **Content in files, mutable data in SQLite**, joined by stable ids; seed is insert-if-missing.
- **Playwright uses the installed Google Chrome** (`channel: "chrome"`) instead of downloading Playwright's browser build.
- **Server binds to 127.0.0.1**; no authentication for the single-user MVP.

### Source verification run

Fetched and checked the official texts behind every legal claim used in content (details in `docs/SOURCE_POLICY.md`). The run found that Regulation (EU) 2026/1744 (Digital Omnibus on AI, in force 27 July 2026) amended the AI Act's application dates, AI literacy duty and prohibitions; all lessons, quizzes, obligations, the wizard and the explorer use the amended position. Fetch failures were recorded as UNVERIFIED.

### Issues found and fixed during the build

- Zod 4 treats `union([..., z.undefined()]).transform()` object keys as required; switched to `.nullish()`.
- The case-study session panel lost its confirmation message on completion because revalidation unmounted the form; it now shows the last completed session from the database (caught by the e2e test).
- ESLint `react-hooks/purity` flagged `Date.now()` in a server component; moved to `recentUtcDays()` in the service layer.
- Phone-width layouts overflowed horizontally (grid items defaulting to `min-width: auto`, wide tables). Fixed with `.grid > * { min-width: 0 }` and scroll wrappers; guarded by an e2e test at 390 px.

### Tests at the end of the build

- `npm run typecheck` — no errors.
- `npm run lint` — no errors.
- `npm test` — 47 unit tests passed (two guards mutation-checked: removing the UNVERIFIED-on-create rule and the profiling carve-out each made tests fail).
- `npm run build` — succeeded.
- `npm run test:e2e` — 5 passed: first user journey (steps 1–15), persistence after a real `next start` restart, core-route sweep (30 routes + a 404), wizard save, no horizontal overflow at 390 px on six pages.
- Visual spot-check by screenshot (light, dark, phone) of dashboard, lesson, case study, matrix, obligations, explorer, library, timeline.

### Not done in this build

- Weeks 2–8 lessons (outlines only).
- Claude Artifact publication (prohibited by the build brief; documented instead).
- `law-student` plugin installation (requires the owner's approval).
- Human verification pass over build-session verifications.
