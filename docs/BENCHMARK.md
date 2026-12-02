# Detection benchmark

`npm run eval:detect` measures the deterministic repository scanner (`lib/repo-scan`) and its significance table (`SIGNIFICANCE_RULES` in `lib/repo-scan/diff.ts`) against labelled fictional repositories and pull requests. It is milestone M0 of the detection research plan (December 2026): measure first, so that every later change to a detector, the significance table, the corpus or a prompt can show what it improved and what it broke.

It reports metrics and never fails the build on them. It says nothing about whether any repository or AI system is compliant: it measures a scanner against gold labels, and the gold labels are themselves proposals until the owner adjudicates them (see "Adjudication").

What it covers today: detection (does the scanner find what it should, and only that?) and significance (does a pull request's change get the right level?). It does not yet cover the AI-BOM, candidate systems, provision citations or the Claude review; those layers get their own gold and their own command when they exist (`eval:review`, research plan M9).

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

The 40 PR cases (`p01`–`p40`) run on those repositories (and one on its own base). Between them they make every significance rule, today's and those the research plan proposes for M4, fire at least once and deliberately not fire at least once (a unit test checks both). Their titles and descriptions are in each gold.yaml.

## Running it

```bash
npm run eval:detect                              # text report, with deltas against tests/benchmarks/baseline.json
npm run eval:detect -- --case r06-credit-scoring # one or more cases (repeat --case); no baseline comparison
npm run eval:detect -- --markdown out.md            # also write the Markdown report (the CI job summary)
npm run eval:detect -- --update-baseline         # store this run as the baseline (all cases only)
```

Exit codes: 0 whenever the benchmark ran, whatever the numbers; 1 when a gold file or fixture is invalid (each problem is listed) or the run failed; 2 on a usage error or an unknown case. It opens no database and makes no network request.

**CI.** The `benchmark` job in `.github/workflows/ci.yml` runs it on every pull request and on `main`, and writes the Markdown report to the job summary. It is informational: it has `continue-on-error`, and the command exits 0 on any metrics. The harness's own tests (schema, loader, metric arithmetic, the committed cases' integrity) run in the blocking `check` job with the other unit tests. Gating on regressions is planned for M4, with thresholds the owner sets.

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

**Categories and subjects.** Gold may use the scanner's eleven categories and ten more the research plan proposes for M2 and M3: `model`, `prompt`, `evaluation`, `guardrail`, `monitoring`, `provenance`, `biometric`, `disclosure`, `infrastructure`, `documentation`. Subjects follow the scanner's own (`anthropic`, `model:<id>`, `tool:<name>`, `personal-data:<category>`, `retention`, `approval-gate:<name>` and so on). New subjects the gold proposes, for the detectors of M2 and M3 to adopt:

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

**Rules.** `rule` is a rule of today's table, `other` (low), or a rule the research plan proposes for M4: `decision-changed`, `ml-model-new`, `biometric-new`, `logging-removed`, `retention-changed`, `prompt-changed`, `disclosure-removed`, `provenance-removed`, `eval-removed`, `remote-code-model-new`, `vector-store-new`. The gold also applies the plan's context rule: a change in test, fixture or docs context is never above low.

## Metrics

Definitions are in `lib/benchmark/metrics.ts`, and each is tested on hand-computed examples (`tests/unit/benchmark-metrics.test.ts`).

**Detection** (repo cases):

- A must-find is **found** when a finding has the same subject and file and its first line is within 3 lines of the gold line. Pairs are one to one, closest first.
- Every other finding is checked against the traps (a **violation**, and a false positive) and the may-finds (**acceptable**, not counted), with the same 3-line tolerance for a label with a single line; otherwise it is **unlabelled** and counts as a false positive. When a trap and a may-find both match, the closer label decides: a line beats a whole file, and a trap wins a tie. Gold for a case is meant to be exhaustive, so an unlabelled finding means either a scanner false positive or a gap in the gold. Both need a look.
- **Precision** = true positives / (true positives + false positives); **recall** = must-finds found / must-finds; **F1**, their harmonic mean. Reported overall, per category and per detector (precision only, since gold does not name detectors). Recall per category uses the gold label's category; precision uses the category the scanner gave the finding. For example, a Hugging Face model id is `model` in the gold but `provider` in today's scanner.

**Significance** (PR cases):

- An expected change is **matched** by a scanner change of the same kind, subject and file (and within 3 lines when the gold gives a line). An unmatched expected change is **none**: not reported. A may-report label matches with the same locator rules as a may-find.
- A scanner change no gold change matches is **unexpected** (gold level none), unless a may-report label covers it or it is a pure line move rated low. A line move the table rates above low is noise a reviewer would see, so it counts. Today, a dependency that only shifts down a line in `package.json` is rated medium by `deploy-logging-changed`.
- **Recall of gold-high changes** (the headline: a missed high is the costly error), **false highs** (rated high, gold not high), **exact agreement** on expected changes, **weighted kappa** (Cohen's, linear weights over low < medium < high), the **confusion matrix**, **expected changes reported**, and **rule violations** (a change rated by one of its `notRules`, or by a `mustNotFire` rule of its case; a change is counted once). For agreement and kappa, none counts as low: a change nobody flags is treated like one rated low.
- **Archetypes.** The headline numbers (precision, recall, must-finds, violations, gold-high recall, agreement, rule violations) are also reported per archetype, over the repo and PR cases that carry it; a case with several archetypes counts in each. The stored results keep each case's archetypes.
- **Splits.** Every metric is also reported for `dev` and `test`. The `test` split (5 repo and 12 PR cases, about 30%) is held out: never look at it to tune a detector, a rule or a prompt.

## The baseline (stored 3 December 2026)

Scanner `repo-scan-0.2.0` at commit `24010e5`, the base of this benchmark. All 323 labels are proposed by agent, pending owner adjudication.

| Detection | Value |
|---|---|
| Precision / recall / F1 | 87.7% / 67.1% / 76.0% |
| Must-finds found | 114 of 170 |
| Must-not-find violations | 16 |
| Unlabelled findings | 0 |

| Category | Recall | Precision |
|---|---|---|
| agent | 2/2 | 2/2 |
| framework | 13/13 | 13/13 |
| mcp | 7/7 | 7/7 |
| tool | 16/16 | 16/17 |
| vector_store | 3/3 | 3/3 |
| deployment | 7/7 | 7/7 |
| logging | 9/9 | 9/11 |
| oversight | 4/4 | **4/13** |
| data | 24/29 | 24/25 |
| provider | 27/37 | 27/30 |
| decision | **2/9** | 2/2 |
| model, biometric, evaluation, prompt, provenance, guardrail, infrastructure, disclosure, documentation | **0 of 34** | none reported |

| Significance | Value |
|---|---|
| Recall of gold-high changes | 38.9% (14 of 36) |
| False highs | 10 |
| Exact agreement on expected changes | 42.9% |
| Weighted kappa | 0.021 |
| Expected changes reported | 50 of 84 |
| Rule violations | 12 |

The pattern matches the research plan's gap analysis. The scanner sees the LLM, agent and tool stack well. It misses classical ML, biometrics, prompts, disclosure, provenance, evals, infrastructure as code and Go. Its name heuristics for oversight (approval gate, kill switch, audit log) fire on comments, field declarations and variable names. Its significance table rates test-only changes high, misses most proposed high-risk events, and in r15/p39 lets a false positive (an import inside a docstring) hide a real new provider. Run `npm run eval:detect` for the full per-case and per-rule tables.

## Adding or changing a case

1. Write the fixture: `repos/<id>/tree/` with a README stating the fictional system's purpose and deployment, or `prs/<id>/` with `overlay/` (and `base/` if no repo case fits). Fictional names, reserved contacts, no copied code, nothing that would be a real secret.
2. Write `gold.yaml` from what an ideal scanner should report, not from today's output. Then run `npm run eval:detect -- --case <id>` and look at every miss, violation and unlabelled finding: each is either a scanner gap (keep the label) or a gold mistake (fix the gold).
3. Make the gold exhaustive. Every finding today's scanner reports in the case must match a must-find, a may-find or a trap. A PR case must account for every change the scanner reports, except a pure line move rated low.
4. Mark the labels `proposed` with the note "proposed by agent, pending owner adjudication" when an agent drafted them. Only the owner marks a label `adjudicated`.
5. Run `npm run eval:detect -- --update-baseline` and commit the new `baseline.json` with the case. The unit tests refuse a baseline stored for other cases (`casesDigest`).
6. Do this in a pull request that changes no detector and no significance rule (see the next section).

## Measurement hygiene

- **A detector change and a gold change are never in the same pull request.** Otherwise nobody can tell whether a metric moved because the scanner improved or because the answers moved. The report says when the cases changed since the baseline.
- **Detector pull requests (M1 onwards)** run `npm run eval:detect` before and after, paste the deltas (the report's "since the baseline" section lists every must-find now found or missed and every violation added or resolved), and store the new baseline in the same pull request.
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
- The lab's own TIDE check (`.github/workflows/tide.yml`) scans this repository, fixtures included. The fixtures are full of AI signals by design, so pull requests that add or change them show high-significance changes there. Until M1 adds context to findings, those are expected and need the owner's accept-risk decision, not a fix.
