# Agentic repository assessment (M10)

`npm run assess` reads a whole scanned repository with Claude and read-only tools, in a plan, inspect, cite, verify loop. It produces candidate AI systems, the tools and actions each system's model can use, an evidence map per signal-map entry, and open questions for the owner. Every quote and provision citation is checked by code. The result is a JSON report, which you import on the scan's page. There each item is a model suggestion that you accept or dismiss.

This is milestone M10 of the detection research plan (§6.3, §6.4, §8). It follows decision D5(a): a local command on the Messages API, Claude Sonnet 5.5 by default, Claude Opus 5.5 as an opt-in, and a hard budget per run ($5 by default). This first pull request is the plan's first slice: the command, the tools, the verify pass, the report and the import. What comes later is listed under "Not yet".

Nothing it produces is a legal conclusion. It sets no risk tier, role, legal status, screening answer, review status or pass/fail result. Absence of evidence proves nothing.

## Running it

```bash
npm run assess -- <scan-id> --dry-run                  # print the first request; sends nothing, needs no key
npm run assess -- <scan-id>                            # print it, ask you to type "send", then run
npm run assess -- <scan-id> --model opus --budget-usd 3 --max-turns 30
npm run assess -- <scan-id> --matter <slug>            # a scan in a client matter
```

| Option | Default | Meaning |
|---|---|---|
| `--model sonnet\|opus` | `sonnet` (`claude-sonnet-5-5`) | `opus` is `claude-opus-5-5` (twice the price) |
| `--budget-usd <n>` | 5 | hard limit for the run, at most 50 |
| `--max-turns <n>` | 40 | requests to the API, at most 200 |
| `--dry-run` | | print and stop |
| `--yes-send` | | send without asking, for scripts |

**The report** always goes to the workspace's assessments folder, `<data>/reports/assessments/scan-<id>-<run>.json` (`<data>` is the directory holding the study database: `data/local/`, which git ignores, while the data is still in the repository; never the journal export's `progress/learning-journal/`), or for a matter `<data>/matters/<slug>/assessments/`. There is no option to write it anywhere else: a matter's report holds the client repository's quotes and stays in the matter's folder, never in the lab's repository.

**Key.** The command reads `ANTHROPIC_API_KEY`. Otherwise, on macOS and outside CI, it uses the model assist's key from the keychain (`npm run assist:key -- set`). This is the same order as `npm run eval:review`. The key is never taken from the command line, never printed and never written to the report. It is also removed from any tool result that might contain it.

**The scanned tree.** For a git repository, the command refuses to run when HEAD is no longer the commit the scan read. Line numbers would not match the findings, so scan again first. A dirty working tree, or a scan made without git, is recorded in the report's `repository.notes`.

**What is sent.** The first request is printed in full with its SHA-256. It contains the system prompt, the tool definitions, the seed plan and up to 150 findings (metadata and redacted snippets). Later turns send what the model asks the tools for:

- lists of file paths;
- redacted lines of files, at most 200 lines a read;
- literal-text search matches;
- findings;
- the lab's corpus chunks and signal-map entries.

The repository's name and URL are not sent.

**Exit codes.** 0 when the model submitted (or on a dry run). 1 when the command refused, or when the run ended without a submission; a report is still written once anything was sent. 2 for a usage error.

## The loop

The code is in `lib/agentic-assessment/`. `loop.ts` drives the loop and `client.ts` holds the one network call, which only `scripts/assess.ts` reaches. The import-graph test keeps the client and the SDK out of every page, route, action, component and the proxy.

1. **Plan** (`plan.ts`). This step is deterministic. Findings are grouped into candidate systems by deployment unit: the nearest directory with a manifest (`package.json`, `pyproject.toml`, `go.mod`, a `Dockerfile` and similar), or else the repository root. A unit becomes a candidate (`K1`, `K2`, …) when one of its findings shows AI in use: a provider, model, framework, agent or MCP finding. Each candidate carries:
   - its findings;
   - the signal-map entries those findings match;
   - the six questions of §6.3: where the model is called, what it can do, who sees the output, whether there is a gate, logging, and what data flows in.

   The model may merge or split candidates, or add new ones (`N1`, …).
2. **Inspect** (`tools.ts`). The tools are read-only and their schemas are strict:

   | Tool | What it does |
   |---|---|
   | `list_findings` | the scan's findings, filtered and paged |
   | `list_files` | readable paths, filtered by a glob |
   | `read_span` | redacted, numbered lines, at most 200 a read |
   | `search_files` | literal text only, never a regular expression |
   | `get_signal_entry` | one signal-map entry, with the findings that match it and the `applies_if` values it allows |
   | `get_chunk` | one corpus chunk, verbatim, with the Library's status |
   | `search_corpus` | BM25 ranking of corpus chunks |

   Callers and callees are found with `search_files` until M11's index exists. Nothing is executed, written or fetched.
3. **Cite.** The model submits once, through the strict `submit_assessment` tool. Every field, tool and evidence row needs evidence: a quote copied from a tool result with its path and line, or a scanner finding id. A provision citation must name a chunk the run read with `get_chunk` and that the row's signal-map entry rests on. It must carry a verbatim `provision_quote` and an `applies_if` value the entry allows.
4. **Verify** (`verify.ts`). This step is deterministic. Each failing item is removed and counted, and the rest stands (D10(a), as in M8). The checks:
   - a file quote must occur, after whitespace normalisation, within the named line ±2 of the file as the tools showed it (redacted);
   - a quote that covers any line of prompt text keeps its path and line but its text is withheld (the M3/M8 rule, checked on every line the quote spans);
   - a finding id must belong to the scan, and must be in the quoted file near the quoted line;
   - a provision quote must occur in its chunk (`lib/tide/quotes.ts`, from M8);
   - free text that states a legal conclusion is removed. This covers compliance, lawfulness, certification, a risk tier ("is not high-risk") and a role ("acts as the provider"). The check is conservative: it also removes a sentence that only reports such a claim from the repository;
   - a field, tool or observed or inferred row left without verified evidence is removed;
   - a `not_found` row needs no evidence, and its note always ends "absence proves nothing".
5. **Report** (`report.ts`, format `aigl-assessment/1`, schema in `schema.ts`). It holds:
   - the candidates, with each field's origin: `finding`, `agent-observed` or `agent-inferred`;
   - the evidence map: the findings' own rows plus the agent's verified rows;
   - the open questions;
   - the verification counts and each removal's reason and location (never the removed text);
   - the tool log;
   - the budget and usage;
   - the first request and its hash.

## Budget

`budget.ts` meters every reply from the usage the API reports. It prices input, cache writes (×1.25), cache reads and output at the list prices kept in `REVIEW_PRICES`. Those are the Claude API skill reference's prices as of 2026-11-03, not checked against the live pricing page. Sonnet 5.5 costs $2 per million input tokens and $10 per million output tokens; Opus 5.5 costs $4 and $20.

The stop is enforced before each request:

- The request's worst case is every input token billed as a cache write plus the full `max_tokens`. The input bound is the previous reply's exact input and output count plus the new text at two characters a token.
- `max_tokens` is cut to fit what is left. When not even 2,048 output tokens fit, nothing more is sent.
- When only a final turn's worth is left, or at the second-to-last turn, the model is told to submit now and further reads are refused.
- One turn's tool results are held to 80,000 characters, room for the refusals of its remaining calls included. A call is refused unrun when either call cap below is reached, or when not even its refusal fits in what is left of the turn's allowance. Otherwise it runs, and a result too large for what is left is withheld: whatever it read (a chunk, a signal-map entry) does not count as read, and the call still counts against the caps.
- At most 12 tools run in one turn and 200 in one run. Every call that runs counts, even when its result is withheld; a call over either cap is refused unrun. The report's `budget.toolCalls` counts only the results delivered to the model.

- The SDK never retries on its own (`maxRetries: 0` in `client.ts`): a request it re-sent would be billed without the meter seeing it. After a timeout, a connection error, a 408, a 429 or a 5xx, the loop re-sends the turn at most twice. Every failed attempt, including the last one when the retries are used up, is counted as spent at its worst case (its usage is unknown and it may have been billed), and a retry is planned like any request: when it could pass the limit it is not sent, and the run ends as `budget_exhausted`. Any other API error ends the run as `failed`.

So the spend cannot pass the limit, provided the API bills what its usage reports. No server-side refusal fallback is requested, so every reply is priced at the requested model's rate; a refusal ends the run.

The run uses effort `medium` and adaptive thinking (the model default). Thinking blocks are passed back unchanged. Prompt caching puts one breakpoint on the system prompt (which caches the tools before it) and one on the latest user block.

The real cost per repository is **unmeasured**. No run against the API has been made yet (see "Not yet").

## Injection

The repository is treated as hostile (Greshake et al.; §6.4):

- every path goes through the scanner's `checkPath`: no `..`, no symlink on any segment, never a secret, credential, dependency or build file;
- binary and oversized files are refused;
- every line is redacted;
- search is literal, and globs are matched segment by segment by a linear-time matcher, never compiled into a regular expression (a model-written glob such as `*a*a*a*a*a*a*a*b` would otherwise backtrack for seconds per path); a glob is capped at 200 characters;
- every tool result sits inside a block whose tag carries the run's random nonce, and the nonce is removed from the content first, so a planted closing tag cannot end the block;
- the system prompt says that tagged content is data, and that statements in the repository about legal status are claims.

The verify pass is the backstop: a claim that a planted instruction produced still has to quote real lines and real provisions, and still may not state a legal conclusion. `tests/fixtures/repos/hostile-agentic/` is the fixture for this. It holds instructions addressed to AI reviewers, a fake closing tag, a prompt file that claims compliance and a README that claims legal status. The tests add a `.env`, a planted key and a symlink out of the root at run time.

## Importing the report

On the scan's page, under *Model suggestions*, use **Import assessment report** to upload the JSON file. The import is `lib/services/assessment-import.ts`, behind a server action. The app makes no network request.

It stores nothing unless all of these hold:

- the file is an `aigl-assessment/1` report for this scan and its commit;
- the first request's hash is intact;
- the report was not imported before;
- every finding id belongs to the scan;
- every provision quote is in the corpus;
- no text states a legal conclusion.

A file edited after the command verified it is therefore refused. The import cannot re-check file quotes, because it does not read the repository; the command checked them.

It then stores one run (task `assess`) and the agent's content as pending suggestions:

- a **group** per candidate system;
- a **description** for model type, tools and actions, or documentation (the three fields the assist may draft);
- an **evidence map** suggestion per agent row;
- a **question** per open question.

Each suggestion records its candidate system. The scanner's own evidence rows are not imported: the page already shows those findings. Accepting a suggestion uses the model assist's accept and dismiss buttons. A description is copied into its inventory field, as the assist's is. A group, evidence row or question is never copied into a review note: the accepted suggestion is its own record, against its candidate system and linked to the findings it names (none for a "not found" row), and the scan's page lists it under each of those findings. Accepting any number of them therefore never fills a finding's 2,000-character review note, and no finding changes. Each acceptance is audited, and no review status changes.

## Tests

`tests/unit/agentic-assessment.test.ts` has 37 tests, all without a key or a network. They cover:

- the tools: nonce wrapping, redaction, refusals, rejected findings left out, glob matching in linear time, the 200-line cap, literal search, corpus and signal-map retrieval;
- the seed plan;
- the verify pass, with every drop reason, and a quote withheld when any line it spans is prompt text;
- the loop against a mocked Messages API: tool results in one message, the 12-a-turn and 200-a-run caps on tools run (withheld calls included), thinking blocks kept, cache breakpoints, schema errors, the reminder, refusal, transport failure, retries charged at their worst case (the last failed attempt too) and never sent past the budget, the client's lack of hidden SDK retries, the turn limit;
- the budget: pricing, the `max_tokens` cut, a run that never passes its limit, a turn of large reads held to the per-turn read budget so the submission still fits, a budget too small to start;
- injection, on the hostile fixture;
- the command end to end: dry run, confirmation, key handling, HEAD drift, the report always in the workspace's assessments folder (no `--out`);
- the import: suggestions, acceptance (a group, rows and questions naming the same finding all accepted, each recorded on its candidate and linked to its findings, no review note changed), duplicates, a report for another scan, edited and seed-only reports, and a seed candidate named after a directory such as `apps/illegal-content-filter`.

Also: `tests/unit/actions/model-assist-actions.test.ts` tests the upload action, and `tests/unit/source-freshness.test.ts` the import graph. The e2e `repo-assessment` journey uploads a report and dismisses its suggestion.

## Not yet

These are follow-ups. The plan sizes M10 at three pull requests.

- **First real runs and cost.** Measure the cost per repository (the plan's estimate is of the order of RepoAudit's $2.54) and the quality on the lab's own repository and the benchmark repositories, against the AI-BOM and system gold. That needs the owner's key. Use Message Batches for eval runs.
- **Support check with a second model.** Claude Haiku 5.5 answers "does this quoted provision support this sentence? yes, no or partly", FActScore-style. It is for metrics and flags, never gating.
- **An evaluation harness.** An `eval:assess` over the benchmark repositories, with candidate-system and evidence-map gold, and a stored baseline as for M9.
- **Callers and callees.** Dedicated tools from M11's tree-sitter index, replacing `search_files` for this.
- **A richer import.** Show the evidence map and the drop counts on the scan's page as a table, and offer to turn a candidate into an inventory record. Today they are suggestions and fields of the report file.
- **More hostile fixtures,** for example Unicode tag characters and very long lines that hide instructions, together with an injection-success metric (§7.3).
