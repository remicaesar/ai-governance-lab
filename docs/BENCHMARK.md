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
npm run eval:detect -- --markdown out.md         # also write the Markdown report (the CI job summary)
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

**Rules.** `rule` is a rule of today's table, `other` (low), or a rule the research plan proposes for M4: `decision-changed`, `ml-model-new`, `biometric-new`, `logging-removed`, `retention-changed`, `prompt-changed`, `disclosure-removed`, `provenance-removed`, `eval-removed`, `remote-code-model-new`, `vector-store-new`. The gold also applies the plan's context rule: a change in test, fixture or docs context is never above low.

## Metrics

Definitions are in `lib/benchmark/metrics.ts`, and each is tested on hand-computed examples (`tests/unit/benchmark-metrics.test.ts`).

**Detection** (repo cases):

- A must-find is **found** when a finding has the same subject and file and its first line is within 3 lines of the gold line. Pairs are one to one, closest first.
- Every other finding is checked against the traps (a **violation**, and a false positive) and the may-finds (**acceptable**, not counted), with the same 3-line tolerance for a label with a single line; otherwise it is **unlabelled** and counts as a false positive. When a trap and a may-find both match, the closer label decides: a line beats a whole file, and a trap wins a tie. Gold for a case is meant to be exhaustive, so an unlabelled finding means either a scanner false positive or a gap in the gold. Both need a look.
- **Precision** = true positives / (true positives + false positives); **recall** = must-finds found / must-finds; **F1**, their harmonic mean. Reported overall, per category and per detector (precision only, since gold does not name detectors). Recall per category uses the gold label's category; precision uses the category the scanner gave the finding. For example, a model card is `documentation` in the gold but `model` in the scanner, and a model artefact is `model` in the gold but `provider` in the scanner (until M4).

**Significance** (PR cases):

- An expected change is **matched** by a scanner change of the same kind, subject and file (and within 3 lines when the gold gives a line). An unmatched expected change is **none**: not reported. A may-report label matches with the same locator rules as a may-find.
- A scanner change no gold change matches is **unexpected** (gold level none), unless a may-report label covers it or it is a pure line move rated low. A line move the table rates above low is noise a reviewer would see, so it counts. Today, a dependency that only shifts down a line in `package.json` is rated medium by `deploy-logging-changed`.
- **Recall of gold-high changes** (the headline: a missed high is the costly error), **false highs** (rated high, gold not high), **exact agreement** on expected changes, **weighted kappa** (Cohen's, linear weights over low < medium < high), the **confusion matrix**, **expected changes reported**, and **rule violations** (a change rated by one of its `notRules`, or by a `mustNotFire` rule of its case; a change is counted once). For agreement and kappa, none counts as low: a change nobody flags is treated like one rated low.
- **Archetypes.** The headline numbers (precision, recall, must-finds, violations, gold-high recall, agreement, rule violations) are also reported per archetype, over the repo and PR cases that carry it; a case with several archetypes counts in each. The stored results keep each case's archetypes.
- **Splits.** Every metric is also reported for `dev` and `test`. The `test` split (5 repo and 12 PR cases, about 30%) is held out: never look at it to tune a detector, a rule or a prompt.

## The baseline (stored 3 December 2026, M3)

Scanner `repo-scan-0.5.0` (M3, coverage pack B). All 323 labels are proposed by agent, pending owner adjudication; no label changed since M0, so every move below comes from the scanner. The M2 baseline (`repo-scan-0.4.0` at commit `2890e4a`) is in the "Before" column; the M0 and M1 numbers are in `docs/DEVELOPMENT_LOG.md`.

| Detection | Before (M2) | Now (M3) |
|---|---|---|
| Precision / recall / F1 | 100.0% / 81.8% / 90.0% | 100.0% / 94.1% / 97.0% |
| Must-finds found | 139 of 170 | 160 of 170 |
| Must-not-find violations | 0 | 0 |
| Unlabelled findings | 0 | 0 |

| Category | Recall before → now | Precision now |
|---|---|---|
| biometric | 0/6 → **6/6** | 6/6 |
| evaluation | 0/4 → **4/4** | 4/4 |
| prompt | 0/3 → **3/3** | 3/3 |
| guardrail, infrastructure, provenance | 0/2 → **2/2** each | 2/2 each |
| disclosure, documentation (model card) | 0/1 → **1/1** each | 1/1 (the card is reported as `model`) |
| model | 13/13 → 13/13 | 12/12 (before: reported as provider and framework) |
| decision, data | 3/9, 25/29 (unchanged) | 100% |
| every other category | unchanged | 100% |

| Significance | Before (M2) | Now (M3) |
|---|---|---|
| Recall of gold-high changes | 52.8% (19 of 36) | 52.8% (19 of 36) |
| False highs | 2 | 2 |
| Exact agreement on expected changes | 65.5% | 65.5% |
| Weighted kappa | 0.395 | 0.395 |
| Expected changes reported | 69 of 84 | 81 of 84 |
| Rule violations | 4 | 4 |

Per split: dev recall 80.2% → 94.2% (114 of 121), test recall 85.7% → 93.9% (46 of 49); precision 100% in both. **In M3 the test split was held out**: the agent read the fixtures and gold of the dev cases only (r01, r02, r05, r06, r08, r10, r13 and p04, p05, p26, p27, p30); the four test must-finds now found (r09's face library, its import and its Rekognition client, r12's Go system prompt) came from detectors written without looking at them.

What M3 fixed: every must-find in the M3 categories — the system prompts (r01, r12, and r13's Bedrock agent instruction in Terraform), the Art. 50(1) notice (r01), C2PA in the manifest and import (r02), Guardrails AI (r05), DeepFace and its emotion analysis (r08), face recognition and Rekognition (r09), promptfoo and lm-evaluation-harness configs and dependencies (r01, r10), the model card (r10) and the Bedrock and SageMaker resources (r13). In the PR cases the twelve M3 changes are now reported (p04's edited prompt as a changed finding, p05's removed disclosure, p26's and p27's new emotion recognition, p28's removed C2PA, p30's removed eval), all rated low: the significance table is unchanged until M4, which adds `prompt-changed`, `disclosure-removed`, `biometric-new`, `provenance-removed` and `eval-removed`, so the significance numbers do not move.

What remains: the line where a named threshold is set and thresholds named with words outside the decision list (r05 `AUTO_PAY_LIMIT`, r06, r07, r08 `LOW_MOOD_ALERT`: M4's `decision-changed`), retention in an identifier (r02 `DRAFT_RETENTION_DAYS`) and in Terraform (r13), two personal-data fields (r03, r09, test split); the significance rules of M4. Run `npm run eval:detect` for the full per-case and per-rule tables.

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
- The lab's own TIDE check (`.github/workflows/tide.yml`) scans this repository, fixtures included. The fixtures are full of AI signals by design. Since M1 every change under `tests/` is in test or fixture context and rated low, so benchmark pull requests no longer fail it, once the workflow pins the M1 checker (copy it again from the dashboard after the hosted copy is deployed; `docs/TIDE.md`).
