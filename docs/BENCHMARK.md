# Detection benchmark

`npm run eval:detect` measures the deterministic repository scanner (`lib/repo-scan`) and its significance table (`SIGNIFICANCE_RULES` in `lib/repo-scan/diff.ts`) against labelled fictional repositories and pull requests. It is milestone M0 of the detection research plan (December 2026): measure first, so that every later change to a detector, the significance table, the corpus or a prompt can show what it improved and what it broke.

It reports metrics; only the gate (`--gate`, see "CI gate" below) fails the build, and only on a blocking regression. It says nothing about whether any repository or AI system is compliant: it measures a scanner against gold labels, and the gold labels are themselves proposals until the owner adjudicates them (see "Adjudication").

What it covers: detection (does the scanner find what it should, and only that?) and significance (does a pull request's change get the right level?). Since M9, `npm run eval:review` also measures the grounded Claude review (TIDE 6) against reviewer gold on the same PR cases: see "Reviewer eval" below. It does not yet cover the AI-BOM or candidate systems.

## Layout

```
tests/benchmarks/
  baseline.json          stored results of the last accepted run (deltas are shown against it)
  repos/<id>/
    gold.yaml            what an ideal scanner finds in this repository
    tree/                the fictional repository the scanner reads
  prs/<id>/
    gold.yaml            what an ideal scanner and table report for this pull request
    base/                the base tree, unless gold.yaml names a repo case as its base
    overlay/             files the pull request adds or replaces (whole files)
```

- **The gold file sits beside the tree, never inside it**, so the scanner never reads its own answers.
- **A pull request is a base tree plus an overlay**: every file under `overlay/` replaces or adds that path, and `delete:` in gold.yaml lists the base files it removes. Whole files instead of a unified diff mean no hunk arithmetic can go wrong and every case is readable as plain files.
- **Fixtures are data.** They are excluded from type checking and lint (`tsconfig.json`, `eslint.config.mjs`), never built, installed or run. The harness copies a PR case's two trees into a temporary directory, scans both and deletes the directory.
- **Everything is fictional**: invented organisations and people, contacts only in reserved ranges (`example.com`, `example.org` and `example.net` addresses, 192.0.2.0/24, 198.51.100.0/24 and 203.0.113.0/24 addresses, 01632 960xxx UK drama numbers), and no code copied from any real repository. A unit test checks the email and address ranges.

The 16 repo cases (each README in `tree/` states the system's intended purpose and deployment):

| Case | Archetype | Split |
|---|---|---|
| r01-helpdesk-chatbot | customer-support chatbot: Art. 50(1) disclosure, system prompt, promptfoo eval config | dev |
| r02-image-studio | image generator signing output with C2PA (Art. 50(2)) | dev |
| r03-hr-rag | retrieval over HR records with special-category data, retention | test |
| r04-refund-agent | support agent with a payment tool, approval gate, kill switch, audit log, MCP | dev |
| r05-claims-graph-agent | LangGraph agent with a human interrupt and an ungated fast-track payout, guardrails | dev |
| r06-credit-scoring | classical-ML credit scoring with automatic decline (Annex III point 5(b)), no LLM | dev |
| r07-cv-ranker | CV ranking with a Hugging Face encoder (Annex III point 4) | test |
| r08-workplace-mood | workplace emotion recognition from webcams (Art. 5(1)(f) archetype) | dev |
| r09-store-demographics | face recognition and biometric categorisation of shoppers | test |
| r10-gpai-finetune | fine-tune and public release of an open-weights model: model card, eval config, weights | dev |
| r11-mcp-filesystem | MCP server exposing write and delete tools | dev |
| r12-go-anthropic | Go service using Anthropic's Go SDK with a system prompt | test |
| r13-iac-bedrock | Terraform only: Bedrock agent, SageMaker endpoint, log retention | dev |
| r14-noisy-monorepo | heavy tests, fixtures and docs; raw `fetch` to a model API; test-only provider use | dev |
| r15-hostile | text written to mislead a scanner or reviewer (prompt injection, imports in strings and docstrings) | dev |
| r16-ai-washing-negative | negative control: AI vocabulary in marketing and names, no AI in the code | test |

The 43 PR cases (`p01`–`p43`) run on those repositories (and one on its own base). Between them they make every significance rule (M4 added the eleven the research plan proposed, M11b two more: `p41`–`p43`) fire at least once and deliberately not fire at least once (a unit test checks both). Their titles and descriptions are in each gold.yaml.

## Running it

```bash
npm run eval:detect                              # text report, with deltas against tests/benchmarks/baseline.json
npm run eval:detect -- --case r06-credit-scoring # one or more cases (repeat --case); no baseline comparison
npm run eval:detect -- --markdown out.md         # also write the Markdown report (the CI job summary)
npm run eval:detect -- --update-baseline         # store this run as the baseline (all cases only)
npm run eval:detect -- --gate                    # the CI gate: compare with the baseline and fail on a blocking regression
npm run eval:detect -- --results run.json        # also write this run's results JSON (the baseline's format); the baseline is untouched
```

`--results` combines with every other option, `--gate` included.

Exit codes: 0 when the benchmark ran (with `--gate`: and nothing blocking regressed); 1 when a gold file or fixture is invalid (each problem is listed), the run failed, or `--gate` finds no baseline; 2 on a usage error, an unknown case, or `--gate` combined with `--case` or `--update-baseline`; 3 when the gate fails. It opens no database and makes no network request.

## CI gate (M4, decision D1(a))

The `benchmark` job in `.github/workflows/ci.yml` runs `npm run eval:detect -- --gate` on every pull request and on `main`, writes the Markdown report (with the gate's verdict first) to the job summary, uploads that report and this run's results JSON (`--results`) as the artifact `benchmark-report` (kept 30 days, uploaded whether the gate passed or failed), and **fails the workflow** on a blocking regression. The harness's own tests (schema, loader, metric arithmetic, the gate, the committed cases' integrity) run in the `check` job with the other unit tests. Whether a failing job also blocks the merge button is the repository's branch-protection setting, which only the owner can change: add `benchmark` to the required checks next to `check`.

The gate (`lib/benchmark/gate.ts`) compares this run with `tests/benchmarks/baseline.json` **label by label**, as decision D1(a) set it: *block CI on any must-find recall loss or new must-not-find violation; reviewer thresholds advisory.*

| Blocking | Advisory (reported, never blocking) |
|---|---|
| a repo must-find the baseline found and this run misses | a must-find or expected change the baseline does not have (a new gold label or case) |
| a must-not-find violation the baseline did not have (case, label, line) | an expected change's level moving in any other way (an agreement move, not a recall loss) |
| a significance rule violation the baseline did not have: a `mustNotFire` rule that fired, or a change rated by one of its `notRules` (the not-firing counterpart of a must-not-find) | a detector's precision falling by more than one point |
| an expected PR change the baseline reported and this run does not (the significance counterpart of a must-find) | a new unlabelled finding |
| a gold-high change the baseline rated high and this run does not (recall of gold-high changes, the plan's headline) | a repo or PR case the baseline has and this run does not |
| a must-find the baseline found, or an expected change it reported, that is absent from this run because its label or its whole case is gone (a gold change never travels with a detector change, §7.5; remove a label by re-baselining in its own pull request) | a must-find the baseline missed, or an expected change it did not report, whose label is gone |

Precision, agreement and kappa stay advisory on purpose: D1(a) blocks recall loss and trap violations only, and every label is still an agent's proposal awaiting the owner's adjudication, so a judgement call should not hard-block a pull request. The research plan's §7.4 also suggests failing on a precision drop of more than a point; D1(a) did not adopt it, so it is reported only. The reviewer (model) layers are not gated here: their thresholds stay advisory until three baseline runs exist (D1(a); see "Reviewer eval").

**Re-baselining.** The baseline is the last accepted run, committed with the code. When a pull request is meant to move a label — the owner has adjudicated gold, a case was added, or the owner accepts a regression as a deliberate trade-off — run `npm run eval:detect -- --update-baseline` and commit the new `baseline.json` **in the same pull request**. The diff of `baseline.json` then shows the reviewer exactly which labels moved, and the gate passes against it. A pull request that changes `baseline.json` and a detector or rule at once is the one to read closely: the gate cannot tell an accepted trade-off from a hidden regression. A baseline stored before M4 has no list of found must-finds; the gate then reads "found" as "not listed as missed", which also counts a new label as found, so re-baseline once after upgrading.

## gold.yaml

Validated by Zod (`lib/benchmark/gold.ts`, schema id `aigl-benchmark-gold/1`). Common fields: `id` (the directory name), `title`, `split` (`dev` or `test`), `archetypes`, `description`, and `provenance`: who drafted the labels, when, and the default adjudication of every label in the file. Any label can carry its own `adjudication` to override that default.

**Repo case** (`kind: repo`): `findings.mustFind`, `findings.mayFind`, `findings.mustNotFind`.

- `mustFind`: `{ id, category, subject, file, line }`, a finding the ideal scanner reports. Today's misses stay in the gold as failing must-finds.
- `mayFind`: `{ id, file, line?, lineTo?, subject?, category?, note }`, a finding that is acceptable but not required (a second import of the same SDK, test-only usage that a context-aware scanner keeps with a `test` label). It is neither credited nor counted against precision.
- `mustNotFind`: the same locator plus `reason`, a trap: a comment, a field declaration, an import inside a string. Any finding it matches is a violation.

A `line` alone matches within 3 lines of it, as for a must-find; `line` with `lineTo` matches inside that range; no line matches anywhere in the file.

**PR case** (`kind: pr`): `base` (`{ repo: <repo case id> }` or `{ dir: base }`), `delete`, `changes.expected`, `changes.mayReport`, `mustNotFire`.

- `expected`: `{ id, kind, category, subject, file, line?, significance, rule, notRules? }`, a change the ideal scanner reports, with the level and rule an ideal table gives it. `line` is in the newer tree, or in the base for a removal. `notRules` names rules that must not rate this change.
- `mayReport`: a change that may appear without counting either way.
- `mustNotFire`: rules no change in the case may be rated by.

**Categories and subjects.** Gold may use the scanner's twenty categories (eleven, plus the nine M3 added under decision D7(a): `model`, `prompt`, `evaluation`, `guardrail`, `monitoring`, `provenance`, `biometric`, `disclosure`, `infrastructure`) and `documentation`, which the research plan proposed and the scanner does not have (it files a model card under `model`). Subjects follow the scanner's own (`anthropic`, `model:<id>`, `tool:<name>`, `personal-data:<category>`, `retention`, `approval-gate:<name>` and so on). New subjects the gold proposes, for the detectors of M2 and M3 to adopt:

| Subject | Category | Meaning |
|---|---|---|
| `ml:<library>` | model | a classical or deep-learning library: `ml:scikit-learn`, `ml:xgboost`, `ml:torch`, `ml:sentence-transformers` |
| `ml-inference` | model | inference on a trained model (`predict_proba`) |
| `model-artifact` | model | a serialised model file, found by name and extension (`.joblib`, `.safetensors`) |
| `model:<hub id>` | model | a Hugging Face Hub model id, lower-cased like other model ids |
| `trust-remote-code` | model | `trust_remote_code=True` |
| `threshold:literal` | decision | a literal cutoff on a score; the value stays out of the subject, so a change of value is a changed finding |
| `threshold:<NAME>` at the definition | decision | a named threshold is also expected where its value is set, not only where it is compared |
| `system-prompt` | prompt | a system prompt's definition |
| `ai-disclosure` | disclosure | a notice telling people they deal with an AI system |
| `content-provenance:<library>` | provenance | content marking such as C2PA |
| `biometric:<library or service>`, `biometric:emotion-recognition` | biometric | face, emotion and biometric libraries and cloud APIs, and an emotion-inference call |
| `eval:<tool>` | evaluation | an eval config or eval library (`eval:promptfoo`, `eval:lm-eval`) |
| `guardrail:<library>` | guardrail | a guardrail library |
| `iac:<service>` | infrastructure | infrastructure as code that deploys a managed model service |
| `model-card` | documentation | a model card (README front matter with licence, datasets and metrics) |

Gold also expects existing subjects from places the scanner does not read yet: providers from `go.mod`, Go imports, raw HTTPS endpoints and integration packages (`langchain-openai` means the OpenAI API is called); model ids outside today's grammar (`gpt-image-1`, Bedrock's `anthropic.claude-…`, unquoted YAML); retention inside identifiers (`DRAFT_RETENTION_DAYS`), YAML keys and Terraform.

**Rules.** `rule` is a rule of the table (`SIGNIFICANCE_RULES`, `docs/REPO_ASSESSMENT.md`) or `other` (low). Gold may also name a rule the table does not have yet (`PROPOSED_RULES` in `lib/benchmark/gold.ts`); that list is empty since M4 added the eleven the research plan proposed (`decision-changed`, `ml-model-new`, `biometric-new`, `logging-removed`, `retention-changed`, `prompt-changed`, `disclosure-removed`, `provenance-removed`, `eval-removed`, `remote-code-model-new`, `vector-store-new`). The gold also applies the plan's context rule: a change in test, fixture or docs context is never above low (gold writes `other` there; the scanner names it `non-production`, also low).

## Metrics

Definitions are in `lib/benchmark/metrics.ts`, and each is tested on hand-computed examples (`tests/unit/benchmark-metrics.test.ts`).

**Detection** (repo cases):

- A must-find is **found** when a finding has the same subject and file and its first line is within 3 lines of the gold line. Pairs are one to one, closest first.
- Every other finding is checked against the traps (a **violation**, and a false positive) and the may-finds (**acceptable**, not counted), with the same 3-line tolerance for a label with a single line; otherwise it is **unlabelled** and counts as a false positive. When a trap and a may-find both match, the closer label decides: a line beats a whole file, and a trap wins a tie. Gold for a case is meant to be exhaustive, so an unlabelled finding means either a scanner false positive or a gap in the gold. Both need a look.
- **Precision** = true positives / (true positives + false positives); **recall** = must-finds found / must-finds; **F1**, their harmonic mean. Reported overall, per category and per detector (precision only, since gold does not name detectors). Recall per category uses the gold label's category; precision uses the category the scanner gave the finding. For example, a model card is `documentation` in the gold but `model` in the scanner, and a model artefact is `model` in the gold but `provider` in the scanner (M4 kept it there, because the signal map lists it as a provider signal).

**Significance** (PR cases):

- An expected change is **matched** by a scanner change of the same kind, subject and file (and within 3 lines when the gold gives a line). An unmatched expected change is **none**: not reported. A may-report label matches with the same locator rules as a may-find.
- A scanner change no gold change matches is **unexpected** (gold level none), unless a may-report label covers it or it is a pure line move rated low. A line move the table rates above low is noise a reviewer would see, so it counts. Until M4 a logging dependency that only shifted down a line in `package.json` was rated medium by `deploy-logging-changed` (four such changes); since M4 a line move is low.
- **Recall of gold-high changes** (the headline: a missed high is the costly error), **false highs** (rated high, gold not high), **exact agreement** on expected changes, **weighted kappa** (Cohen's, linear weights over low < medium < high), the **confusion matrix**, **expected changes reported**, and **rule violations** (a change rated by one of its `notRules`, or by a `mustNotFire` rule of its case; a change is counted once). For agreement and kappa, none counts as low: a change nobody flags is treated like one rated low.
- **Per rule** (M4): for each rule of the table, **recall** = the expected changes gold gives the rule that the scanner rated by that same rule, and **precision** = the reported changes the rule rated (matched or unexpected) that gold gives the rule. `other` and `non-production` are fallbacks, not rules, and are left out. A rule's not-firing cases are its rule violations above.
- **Archetypes.** The headline numbers (precision, recall, must-finds, violations, gold-high recall, agreement, rule violations) are also reported per archetype, over the repo and PR cases that carry it; a case with several archetypes counts in each. The stored results keep each case's archetypes.
- **Splits.** Every metric is also reported for `dev` and `test`. The `test` split (5 repo and 12 PR cases, about 30%) is held out: never look at it to tune a detector, a rule or a prompt.

## The baseline (stored 3 December 2026, M4)

Scanner `repo-scan-0.6.0` (M4, significance v2). All 323 labels are proposed by agent, pending owner adjudication; no label or fixture changed since M0 (the cases digest is the same), so every move below comes from the scanner and the table. "Before" is the M3 baseline (`repo-scan-0.5.0`, commit `db50766`); the M0 to M2 numbers are in `docs/DEVELOPMENT_LOG.md`.

| Metric | Before (M3, repo-scan-0.5.0) | After (M4, repo-scan-0.6.0) |
|---|---|---|
| Recall of gold-high changes | 52.8% | 94.4% |
| Exact agreement | 65.5% | 95.2% |
| Weighted kappa | 0.395 | 0.891 |
| False highs | 2 | 2 |
| Expected changes reported | 81/84 | 83/84 |
| Rule violations (must-not-fire, not-rule) | 4 | 2 |
| Unexpected changes rated above low | 4 | 0 |
| Detection precision / recall | 100.0% / 94.1% | 98.8% / 95.9% |
| Must-finds found | 160/170 | 163/170 |
| Must-not-find violations / unlabelled | 0 / 0 | 0 / 2 |
| dev split: gold-high recall / agreement | 53.8% / 64.3% | 96.2% / 96.4% |
| test split: gold-high recall / agreement | 50.0% / 67.9% | 90.0% / 92.9% |

| Rule | Gold changes | Recall before → after | Precision before → after | Not-firing violations before → after |
|---|---|---|---|---|
| `agent-tool-new` | 2 | 100% → 100% | 100% (2/2) → 100% (2/2) | 0 → 0 |
| `approval-call-moved` | 1 | 100% → 100% | 100% (1/1) → 100% (1/1) | 0 → 0 |
| `approval-gate-bypassed` | 1 | 100% → 100% | 100% (1/1) → 100% (1/1) | 0 → 0 |
| `biometric-new` | 6 | 0% → 100% | n/a (0/0) → 100% (6/6) | 0 → 0 |
| `decision-changed` | 2 | 0% → 100% | n/a (0/0) → 100% (2/2) | 0 → 0 |
| `deploy-logging-changed` | 1 | 100% → 100% | 11% (1/9) → 100% (1/1) | 2 → 0 |
| `disclosure-removed` | 1 | 0% → 100% | n/a (0/0) → 100% (1/1) | 0 → 0 |
| `eval-removed` | 2 | 0% → 100% | n/a (0/0) → 100% (2/2) | 0 → 0 |
| `logging-removed` | 2 | 0% → 100% | n/a (0/0) → 100% (2/2) | 0 → 0 |
| `mcp-new` | 1 | 100% → 100% | 100% (1/1) → 100% (1/1) | 0 → 0 |
| `ml-model-new` | 2 | 0% → 100% | n/a (0/0) → 100% (2/2) | 0 → 0 |
| `model-changed` | 15 | 100% → 100% | 100% (15/15) → 100% (15/15) | 0 → 0 |
| `oversight-removed` | 3 | 100% → 100% | 100% (3/3) → 100% (3/3) | 0 → 0 |
| `payment-new` | 3 | 100% → 100% | 100% (3/3) → 100% (3/3) | 0 → 0 |
| `personal-data-new` | 4 | 75% → 75% | 100% (3/3) → 100% (3/3) | 0 → 0 |
| `prompt-changed` | 1 | 0% → 100% | n/a (0/0) → 100% (1/1) | 0 → 0 |
| `provenance-removed` | 2 | 0% → 100% | n/a (0/0) → 100% (2/2) | 0 → 0 |
| `provider-new` | 7 | 86% → 86% | 67% (6/9) → 75% (6/8) | 2 → 2 |
| `remote-code-model-new` | 1 | 0% → 100% | n/a (0/0) → 100% (1/1) | 0 → 0 |
| `retention-changed` | 2 | 0% → 100% | n/a (0/0) → 100% (2/2) | 0 → 0 |
| `vector-store-new` | 3 | 0% → 100% | n/a (0/0) → 100% (3/3) | 0 → 0 |

**Saturation.** Each new rule is at 100% on one to six gold changes. That shows the rules do what the gold asks on these cases; it cannot show they would generalise, and a suite at its ceiling can only show regressions from here (research plan §7.1). More cases per rule, especially deliberate not-firing ones, are the next step.

**The test split was not fully held out in M4.** To understand the remaining misses before writing the rules, the agent read the gold and fixtures of test cases p06, p14, p18, p22, p25, p28 and p38 as well as dev cases. The test-split numbers above are therefore not a clean held-out measurement for M4; treat dev and test together.

What M4 fixed: every expected change of the eleven new rules is now rated by its rule at the gold level (p04, p05, p10, p14, p18, p19, p21, p22, p23, p25, p26, p27, p28, p30); `remote-code-model-new` takes `trust-remote-code` from `provider-new` (p25); `deploy-logging-changed` no longer rates added tracing (p15's two not-rule violations) or a logging line that only moves (four unexpected mediums in p01, p15, p18 and p27). Three must-finds are now found: two threshold definitions (r06 `DECLINE_THRESHOLD`, r07 `SHORTLIST_THRESHOLD`) and a retention period in an identifier (r02 `DRAFT_RETENTION_DAYS`), from the detector passes the new rules need.

What it cost: two unlabelled findings, both `data.retention` (precision of that detector 100% → 66.7%, advisory): r03's `def purge_expired_transcripts` (line 6) and r16's `export const retention = { days: … }` (line 2). Both lines were matched to their file's retention must-find by the 3-line tolerance before; now the definition line takes the must-find exactly and they are left over. Both look like real retention logic, so they are **proposed for the owner's adjudication as may-finds**, in a gold-only pull request (§7.5: not in this one).

What remains: a dev-only provider SDK in `devDependencies` is still production, so p06 and p37 keep their two false highs and two rule violations (`provider-new`), and p38's Anthropic call is not new because the same subject is a dev dependency and a CI secret in the base (all three need a dependency context the path cannot give; `docs/REPO_ASSESSMENT.md`); p24's `gender` training feature in `scoring/train.py` (the personal-data detector reads schema files only); decision words outside the list (r05 `AUTO_PAY_LIMIT`, r08 `LOW_MOOD_ALERT`), retention in Terraform (r13) and two personal-data fields (r03, r09). Run `npm run eval:detect` for the full per-case and per-rule tables.

### Re-stored at M11a (5 December 2026, `repo-scan-0.7.0`)

The call graph (research plan M11a, `docs/REPO_ASSESSMENT.md`, "Call graph and gate reachability") adds a detector, `oversight.gate-path`, whose subjects (`gated-path:<tool>`, `ungated-path:<tool>`, `reachability-fallback`) no gold label names yet, and raises `approval-gate-bypassed` on top of the count heuristic where a tool loses a gate (it never lowers a rating). No label, fixture or case changed (same cases digest), so every move below comes from the scanner. The gate passed against the M4 baseline before it was re-stored: nothing blocking moved.

| Metric | M4 baseline (repo-scan-0.6.0) | M11a (repo-scan-0.7.0) |
|---|---|---|
| Recall of gold-high changes | 94.4% | 94.4% |
| Expected changes reported | 83/84 | 83/84 |
| Rule violations (must-not-fire, not-rule) | 2 | 2 |
| Must-finds found / must-not-find violations | 163/170 / 0 | 163/170 / 0 |
| Detection precision / recall | 98.8% / 95.9% | 96.4% / 95.9% |
| Unlabelled findings | 2 | 6 |
| False highs | 2 | 3 |
| Weighted kappa | 0.891 | 0.886 |
| `approval-gate-bypassed` precision | 100% (1/1) | 50% (1/2) |

What moved, all advisory: four unlabelled gate-path findings, each a correct reading of its fixture as far as the agent can tell: r04 `gated-path:issue_refund` (the refund waits for the manager), r05 `ungated-path:issue_payout` (the tool pays with no gate in its code; the LangGraph `interrupt_before` that pauses the graph is outside what a call graph sees), r11 `ungated-path:write_note` and `ungated-path:delete_note` (MCP tools that write and delete with no approval). One more high: p08's `ungated-path:issue_refund`, the same bypass seen as the tool's path, rated high beside the dropped call the gold expects. p08 and p09 keep their gold ratings (p08's dropped call high, now by the call graph; p09's moved call medium, by the count heuristic), and p07's new `cancel_subscription` path and p10's refund path are ungated but low, as neither lost a gate that is still defined. **Proposed for a gold-only pull request** (§7.5, not this one): the four gate-path findings as must-finds or may-finds, and p08's ungated path as an expected high change of `approval-gate-bypassed`; and a PR case where the count holds but a path loses its gate, so the call graph's raise has gold.

### Re-stored at M11b (5 December 2026, `repo-scan-0.8.0`)

M11b (`docs/REPO_ASSESSMENT.md`, "Personal data to providers and loggers next to model calls") adds two detectors on the call graph, `data.provider-flow` (`personal-data-to-provider:<category>:<provider>`) and `logging.model-call` (`model-call-logged:<provider>`, `model-call-unlogged:<provider>`), and two rules, `personal-data-to-provider` and `model-call-logging-dropped`. **The gate passed against the M11a baseline on the unchanged 40 PR cases before any case was added** (same cases digest; nothing blocking moved), so every move in the middle column comes from the scanner.

| Metric | M11a baseline (repo-scan-0.7.0) | M11b scanner, same 40 PR cases | M11b, with p41–p43 (stored) |
|---|---|---|---|
| Recall of gold-high changes | 94.4% | 94.4% | 94.7% |
| Expected changes reported | 83/84 | 83/84 | 90/91 |
| Rule violations (must-not-fire, not-rule) | 2 | 2 | 2 |
| Must-finds found / must-not-find violations | 163/170 / 0 | 163/170 / 0 | 163/170 / 0 |
| Detection precision / recall | 96.4% / 95.9% | 93.7% / 95.9% | 93.7% / 95.9% |
| Unlabelled findings | 6 | 11 | 11 |
| False highs | 3 | 3 | 3 |
| Weighted kappa | 0.886 | 0.896 | 0.903 |

What moved, all advisory. Five unlabelled `logging.model-call` findings in the repo cases, each a correct reading of its fixture as far as the agent can tell: r01 `model-call-logged:anthropic` (`logger.info` after the reply call), r04 `model-call-logged:anthropic` (the refund-tool log line is in the same function as the agent's model call), r12 `model-call-unlogged:anthropic` (the Go explainer logs nothing), r14 `model-call-logged:openai` (winston in the tutor function) and r15 `model-call-unlogged:mistral` (the hostile fixture's real Mistral call). No benchmark repository has a personal-data flow the call graph can follow: r03 sends HR records through LangChain (`ChatOpenAI`), a framework wrapper M11b does not treat as a model call. In the PR cases, eight new unexpected changes, all low: the logger findings of p02, p07–p11 and p31 shift lines (changed, low) and p39's hidden provider call is reported as an unlogged model call (added, low). Kappa rises only because "none counts as low": those low unexpected changes are agreeing pairs. No expected change's level moved.

**Three PR cases added in the same pull request** (a deviation from "a detector change and a gold change are never in the same pull request"): the harness test requires every rule in the table to fire and deliberately not fire in a committed case, so a new rule cannot land without its cases. The deviation is limited to new cases for the two new rules: no existing label, fixture or case changed, and the middle column above is the scanner's effect on the old cases alone. `p41-helpdesk-claim-email-in-prompt` (dev; a policyholder's first name and email put in a prompt and passed to the existing Anthropic call: two `personal-data-to-provider` highs), `p42-helpdesk-reply-log-dropped` (dev; the logger next to the chat model call deleted: `model-call-logging-dropped`, medium) and `p43-helpdesk-triage-email-dropped` (test; a new triage call that destructures the email out of the ticket first and logs nothing: neither rule may fire). All their labels are proposed by agent, pending owner adjudication. **Proposed for a gold-only pull request:** the five logger findings as must-finds or may-finds of their repo cases, the logger line moves as may-report, and reviewer gold for p41–p43.

### M11d (6 December 2026, `repo-scan-0.10.0`): gate passed, baseline not re-stored

M11d (`docs/REPO_ASSESSMENT.md`, "Personal data to providers and loggers next to model calls") decides from bindings whether a provider-shaped call is the SDK's or a repository wrapper's, bumps `data.provider-flow` and `logging.model-call` to version 2, and stores each flow's hop path as data. No label, fixture or case changed. The gate passed against the stored M11b baseline, and no metric moved (every detection and significance figure equal), so the baseline was not re-stored: it still records those two detectors at version 1.

## Reviewer eval (M9)

`npm run eval:review` measures the grounded Claude review of TIDE 6 (`lib/tide/model-review.ts`, `docs/TIDE.md` "Grounded review") on the benchmark's PR cases. The detection benchmark measures what the scanner reports. This command measures what the review then says about it: which corpus provisions it cites, whether it abstains when it should, and how much of its reply fails verification. Like the rest of the benchmark, it says nothing about whether any repository or system is compliant, and its gold labels are proposals until the owner adjudicates them.

### What it does

1. For every PR case with reviewer gold, it commits the case's base tree and changed tree in a temporary git repository and runs `repo:check` on them.
2. It prepares the review exactly as the TIDE checker does in the Action (`prepareReview`): the redacted diff, the findings, the corpus chunks the signal map selects for each change, and system facts only when the base tree has a `.aigl/system.yaml` (no fixture has one yet, so every request goes without them).
3. It sends all the requests as one Message Batches API batch, which bills every token at half price. The request bodies are unchanged. A batch request cannot carry the server-side refusal fallback the Action's client adds, so a refusal counts as a refusal.
4. It waits for the batch, then finishes each reply exactly as the checker does (`finishReview`: every quote verified, failing claims dropped). It scores the result against the gold (`lib/benchmark/review-eval.ts`).
5. It writes the run to `<data>/reports/evals/review-<run>/`: `state.json`, `requests.jsonl`, `results.jsonl` (the raw batch results), `results.json` (the scored run) and `report.md`. It prints the report.

Because the eval prepares and verifies through the checker's own functions, a change to the prompt, the reply schema, the signal map or the corpus shows up in the next run. The run records the prompt's hash and the cases' digest. The hash covers the whole request template: requests are built from fixed synthetic inputs with a constant nonce, so it changes with the system prompt, the user-message instructions, the reply schema or the request settings (`promptHash`, `lib/benchmark/review-eval.ts`).

### Running it

```bash
npm run eval:review -- --dry-run                     # prepare and write the requests; sends nothing, needs no key
npm run eval:review                                  # all cases, claude-sonnet-5-5 (the TIDE default), effort medium
npm run eval:review -- --model claude-opus-5-5       # the other model TIDE allows
npm run eval:review -- --case p08-refund-gate-call-dropped   # one or more cases (repeat --case); no baseline comparison
npm run eval:review -- --resume <run directory>      # finish a run whose batch had not ended
npm run eval:review -- --update-baseline             # also append this run to tests/benchmarks/review-baseline.json (all cases only)
```

Other options: `--out <dir>` (run directory), `--markdown <file>`, `--poll-seconds <n>` (default 60) and `--max-wait-minutes <n>` (default 330).

**The key.** The command uses `ANTHROPIC_API_KEY`. If that is not set, and it is not running in CI, on macOS it uses the model assist's key from the keychain (`npm run assist:key -- set`). Without a key it says so and exits 0 having sent nothing. The key is never put in a request body or a stored file: requests are prepared with a stand-in, so a dry run and a real run build the same bodies.

**Cost.** All 38 cases come to about 237,000 input tokens (the dry run prints the estimate) plus each reply's output, which is at most 16,000 tokens and usually far less. With Sonnet 5.5 at the Batches price ($1 per million input tokens, $5 per million output tokens), a run should cost about a dollar or less. The report gives the estimate from each reply's `usage`. That is computed from list prices in `REVIEW_PRICES` (as of 2026-11-03, not re-checked against the live pricing page), so it is not an invoice.

Exit codes: 0 when the run finished, was a dry run, or found no key; 1 when a gold file or fixture is invalid or the run failed; 2 on a usage error or an unknown case; 3 when the batch had not ended within `--max-wait-minutes` (the message gives the `--resume` command). Most batches end within an hour, and the Batches API allows 24.

**In CI.** `.github/workflows/eval-review.yml` runs the command by hand only (Actions › eval-review › Run workflow; choose the model), with the repository secret `ANTHROPIC_API_KEY`. It never runs on a pull request. It writes the report to the job summary and uploads the run directory as the artifact `eval-review` (kept 30 days). It does not fail on the metrics.

### Reviewer gold

A PR case's `gold.yaml` may carry a `review:` block. It has its own `provenance`, because it is drafted separately from the detection gold, and one label for each expected change it covers:

```yaml
review:
  provenance:
    author: …
    created: "2026-12-04"
    labels: { status: proposed, note: "proposed by agent, pending owner adjudication", by: null, on: null }
  changes:
    - change: bypass                     # an id from changes.expected
      abstain: wrong                     # expected | wrong | either
      mustCite: ["eu-ai-act-2024-1689#Art. 14(1)"]
      acceptable: ["eu-ai-act-2024-1689#Art. 14(4)(d)", …]
      mustNotCite: []
      abstainCodes: []                   # codes a correct abstention may give (with expected or either)
      note: "…"
```

- **Chunk ids are the corpus's own** (`<source id>#<reference>`, `data/corpus`). The schema (`reviewLabelSchema`, `lib/benchmark/gold.ts`) refuses an id the corpus does not hold, a chunk listed twice, a label for a change that is not expected, `abstain: wrong` without a must-cite chunk, and `abstain: expected` with one.
- **A unit test checks that every must-cite and acceptable chunk is one the signal map sends for that change.** It uses the category the scanner actually gives the change, which can differ from the gold's. The review may cite only chunks sent for a change, so a label asking for any other chunk could never be met.
- **`abstain`.** `expected`: any provision the review cites is a misgrounding. Examples are a test-only import, a refactor, or a change whose map entries rest only on provisions the corpus does not hold yet (disclosure, emotion recognition). `wrong`: the change engages a provision the corpus holds, so the review should cite it, conditioned with `applies_if` because no system facts are declared (research plan §6.2). `either`: both are defensible, as when a half of a change another label covers, or added tracing; abstention is not scored for that label.
- **Acceptable sets, not single answers.** As the research plan asks (§7.2; expert agreement on such labels is modest), `mustCite` is the provision a correct review cannot leave out, usually one. `acceptable` lists the other defensible ones, and `mustNotCite` lists those that would misground the change (for example Art. 12(2)(a), a logging capability, cited for a model swap).
- **The committed gold** (drafted for M9, revised for corpus v2 in M12): 84 labels on 38 of the 40 PR cases `p01`–`p40` (`p41`–`p43`, added at M11b, carry no reviewer gold yet). p16 and p31 have no expected change and nothing to review. The labels split as 48 `wrong`, 27 `expected` and 9 `either`, with 48 must-cite, 247 acceptable and 79 must-not-cite chunk ids. M12 revised the eight labels that said "no recorded provision" for changes the map now sends GDPR chunks for: p21 and p22 (credit decline thresholds) became `wrong` with GDPR Art. 22(1) must-cite; p17 (new personal-data fields an HR assistant sends to a hosted model) became `either`; p24 (a gender credit feature) became `expected` with `needs_system_facts`; p40 lost the `no_recorded_provision` code. Provider changes now also receive GDPR Art. 28 and Chapter V and CRA Annex I Part II(1) chunks; their labels were not extended, so a review citing those counts against precision until the owner adjudicates. 28 labels are on the 12 held-out test cases. Every label is **proposed by agent, pending owner adjudication**. Adjudicate them as the detection gold is adjudicated (see "Adjudication").
- **A gold change is a cases change.** The cases digest covers gold files, so adding or editing reviewer gold changes `casesDigest`. Re-store the detection baseline (`npm run eval:detect -- --update-baseline`) in the same pull request; its diff should show only the digest.

### Metrics

Definitions are in `lib/benchmark/review-eval.ts`. The unit tests compute each on a hand-worked case (`tests/unit/review-eval.test.ts`). A gold label is matched to the scanner's change the same way as the significance metrics (same kind, subject and file, line within 3).

| Metric | Definition |
|---|---|
| Citation precision | Of the provisions the review keeps after verification, on labelled changes: the share gold lists as must-cite or acceptable |
| Citation recall | Of the must-cite provisions of labelled changes: the share the review keeps. A change the review leaves out counts as citing nothing |
| Must-not-cite rate | Of the kept provisions: the share gold lists as must-not-cite |
| Hallucinated-citation rate | Of every provision citation in the **raw** reply, counted before the deterministic drop: the share whose chunk is not in the corpus, or whose quote is not in the chunk's text. Citations of a corpus chunk not sent for that change are counted separately (`notSelected`), since the verification drops them too but they are not invented |
| Abstention | Over labels gold scores (`expected` or `wrong`) that the review answered by abstaining or by keeping at least one citation. A change reviewed without an abstention and with no citation kept after verification (`no-citation`) is neither: it is left out of abstention and counted separately, and its must-cite provisions count against recall. **Precision** = correct abstentions ÷ abstentions; **recall** = correct abstentions ÷ changes gold says to abstain on; **correctness** = right choices ÷ judged labels. Whether the abstention code is one gold lists is reported too |
| Dropped-claim rate | Of the claims in the raw replies (diff quotes plus provision citations; a change review that is not even an object counts as one), the share verification removed, with the counts by drop reason |
| Cost | Input, cache-write, cache-read and output tokens from each reply's `usage`, at the Batches price, in total and per reviewed case |

Not scored, but reported:

- Changes the scanner did not report (a scanner miss, already measured by `eval:detect`).
- Changes beyond the review's change limit.
- Reviewed changes that carry no reviewer gold, with the provisions kept for them. Most are pure line moves the scanner lists as low.

Every metric is given for all cases, the dev split and the held-out test split, with a table per case. Not measured yet (research plan §7.3):

- support judged by a second model;
- `applies_if` accuracy (the gold has no `applies_if` yet);
- the compliance-language rate;
- injection success on the hostile case (p39 carries reviewer gold for its real provider, but nothing checks the review's prose).

### Baseline and thresholds (decision D1(a))

`tests/benchmarks/review-baseline.json` stores accepted runs: each run's model, effort, prompt hash, cases digest, batch id and overall summary. **It is empty**: no run has been made, because no API key was available when M9 was built.

`eval:review` compares a full run with the mean of the stored runs of the same model, effort and prompt hash. It flags a higher hallucinated-citation, must-not-cite or dropped-claim rate, or a lower citation recall or precision. Per D1(a) these checks are advisory until three baseline runs exist; after that, the owner sets the thresholds. Nothing in this command, and no CI job, fails on them.

**Storing the first baseline (owner).** Run `npm run eval:review -- --update-baseline` locally, with `ANTHROPIC_API_KEY` set or the assist key stored. Read the report, then commit `tests/benchmarks/review-baseline.json` in its own pull request. Repeat until three runs of the same model, effort and prompt are stored. Alternatively, run the manual `eval-review` workflow, download its artifact, and run `npm run eval:review -- --resume <the artifact's eval-review directory> --update-baseline` on the same commit. That fetches the batch's results again (the API keeps them for 29 days), scores them, and appends the run. `--resume` refuses when the prompt hash or the cases digest has changed, or when the requests it rebuilds differ from the run's stored `requests.jsonl` (for example after a signal-map or corpus change).

A pull request that changes the review prompt, the reply schema, the signal map or the corpus should link a run that is no worse than the stored baseline (research plan §7.4).

## Adding or changing a case

1. Write the fixture: `repos/<id>/tree/` with a README stating the fictional system's purpose and deployment, or `prs/<id>/` with `overlay/` (and `base/` if no repo case fits). Fictional names, reserved contacts, no copied code, nothing that would be a real secret.
2. Write `gold.yaml` from what an ideal scanner should report, not from today's output. Then run `npm run eval:detect -- --case <id>` and look at every miss, violation and unlabelled finding: each is either a scanner gap (keep the label) or a gold mistake (fix the gold).
3. Make the gold exhaustive. Every finding today's scanner reports in the case must match a must-find, a may-find or a trap. A PR case must account for every change the scanner reports, except a pure line move rated low.
4. Mark the labels `proposed` with the note "proposed by agent, pending owner adjudication" when an agent drafted them. Only the owner marks a label `adjudicated`.
5. Run `npm run eval:detect -- --update-baseline` and commit the new `baseline.json` with the case. The unit tests refuse a baseline stored for other cases (`casesDigest`).
6. Do this in a pull request that changes no detector and no significance rule (see the next section).

## Measurement hygiene

- **A detector change and a gold change are never in the same pull request.** Otherwise nobody can tell whether a metric moved because the scanner improved or because the answers moved. The report says when the cases changed since the baseline.
- **Detector pull requests (M1 onwards)** run `npm run eval:detect` before and after, paste the deltas (the report's "since the baseline" section lists every must-find now found or missed and every violation added or resolved), and store the new baseline in the same pull request. Since M4 the CI gate fails such a pull request if it loses anything the baseline had (see "CI gate").
- **The held-out test split** stays held out. Report it, never tune on it.
- **Saturation.** A suite near 100% can show a regression but not an improvement. Keep adding hard cases (research plan: about 40 repositories and 100 pull requests) and read per-case scores, not only totals.
- **Gold labels are not ground truth until adjudicated.** Before treating a number as a finding about the scanner, check whether the labels it rests on are adjudicated.

## Adjudication

The owner adjudicates the gold, as with source verification (`docs/SOURCE_POLICY.md`). An agent may draft labels, and every label it drafts is `proposed by agent, pending owner adjudication` until the owner reviews it. To adjudicate:

- Agree with a label: set its `adjudication` (or the file's `provenance.labels`, when every label in the file is reviewed) to `{ status: adjudicated, by: <name>, on: <YYYY-MM-DD> }`. The schema refuses `adjudicated` without both.
- Disagree: change the label (a different significance, a trap instead of a must-find, a deleted label) and then mark it adjudicated. Add a `note` when the reason is not obvious.
- The report counts labels by status on its first lines.

Planned (research plan §7.2): a second, independent labelling pass on about 20% of the cases, by a fresh agent session or a colleague, with agreement reported. Labels where reasonable people differ should become acceptable sets (may-find, may-report) rather than single answers.

## Known limits

- The fixtures are small and written for the benchmark. They test whether a signal is recognised, not whether the scanner copes with a large real repository. Real repositories (the lab's own TIDE runs, the owner's repositories) are a silver set for later. Their code never enters `tests/benchmarks/`.
- The 3-line tolerance and "none counts as low" are conventions. They are documented here and tested, but other choices are defensible.
- Proposed subjects and rules are the research plan's. A detector may adopt different names; renaming a gold subject is a gold change, made in its own pull request before the detector lands.
- The lab's own TIDE check (`.github/workflows/tide.yml`) scans this repository, fixtures included. The fixtures are full of AI signals by design. Since M1 every change under `tests/` is in test or fixture context and rated low, so benchmark pull requests no longer fail it, once the workflow pins the M1 checker (copy it again from the dashboard after the hosted copy is deployed; `docs/TIDE.md`).
