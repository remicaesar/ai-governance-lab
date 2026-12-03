# AI-BOM export (M5)

The lab exports what its deterministic scanner finds in a repository as an **AI bill of materials** in **CycloneDX 1.6 JSON**: the models, data, AI libraries and frameworks, and AI services the code was seen to use, each with the file and line it was found at. Decision D3(a) of the detection research plan: CycloneDX now, an SPDX 3.0 AI-profile export later (M14).

Built in `lib/repo-scan/aibom.ts` (pure, no database or network), served by `lib/services/aibom.ts`, and checked against the official CycloneDX 1.6 JSON schema in the tests.

## What it is, and what it is not

Every AI-BOM says this in its metadata (`aigl:statement`):

> Static evidence of presence: every component and service here was found by AI Governance Lab's deterministic scanner in the repository's files at the commit named in metadata. It is not a complete inventory of the AI system: a model chosen at run time, a service reached through another service, or data outside the repository is not here, and the absence of anything proves nothing. It is not a compliance determination or a certification.

**Why it exists** (interpretation, for the owner to confirm):

- AI Act Annex IV point 2(a) asks the technical documentation to describe "the methods and steps performed for the development of the AI system, including, where relevant, recourse to pre-trained systems or tools provided by third parties and how those were used, integrated or modified by the provider" (text from the corpus chunk `eu-ai-act-2024-1689#Annex IV point 2(a)`; the Library records Annex IV point 2 as **UNVERIFIED**, agent proposal pending the owner's sign-off). The AI-BOM is a machine-readable list of the third-party models and tools the code uses. It is input to that description, not the description itself: how each was used, integrated or modified still has to be written.
- The CRA (Regulation (EU) 2024/2847; the Library record is VERIFIED for its title, dates and Art. 71 only) contains a software bill of materials duty for manufacturers of products with digital elements, according to the detection research plan (§3.1). That provision is **not yet recorded or checked in the Library**, so no article or annex number is cited here and its scope is not stated. An ordinary SBOM tool lists packages; the AI-BOM adds models, datasets, prompts, provider APIs and MCP servers, which a package SBOM does not show. It is meant to sit beside the SBOM, not replace it.

## Where to get one

| From | What it covers | Review status |
|---|---|---|
| `npm run repo:check -- <path> --aibom <file>` | every finding of the head scan (with `--base`, still the head) | `unreviewed`: the command line has no review state |
| Repository scan page (Compliance Lab → Repositories → a scan), "AI-BOM" link | a completed scan's **confirmed findings** only | `confirmed`: each component lists the review status of the findings behind it |
| TIDE repository page | the latest completed scan of the repository's linked connection (TIDE keeps its own scans), as above | as above |
| TIDE pull-request page, "Download the unreviewed AI-BOM of this check" | only what the check reports as **added or changed** in the pull request; removed components are left out and counted; the rest of the repository is not in it (TIDE stores a check's changes, not its full scan) | **`unreviewed`**, and said so in `aigl:review-scope` ("unreviewed: TIDE check changes only"): a TIDE decision accepts a risk or asks for a fix, it does not confirm a finding |

Downloads are read only and made on request; nothing is stored. Routes: `GET /api/export/aibom/scan/<id>?ws=<workspace>` (confirmed findings only) and `GET /api/tide/repos/<id>/pulls/<number>/aibom[?run=<check>]`. Both need the login in hosted mode (neither is a public path). A scan that did not complete gives no AI-BOM (409). In a matter the file name starts with the matter slug; under heightened confidentiality the connection's label is left out of the file name.

The command-line AI-BOM's `metadata.timestamp` is `SOURCE_DATE_EPOCH` when that is set (seconds since 1970, the reproducible-builds convention), otherwise the current time. `--aibom` changes nothing else: the exit code, stdout and `--markdown` are as before.

**TIDE's checker bundle is unchanged** by this milestone: the GitHub Action's checker (`scripts/tide-check.ts`) does not import `scripts/repo-check.ts`, so the bundle built from this branch is byte-identical to the one before it (same SHA-256), and no tracked repository's workflow pin needs refreshing.

## Mapping

| Finding subject | CycloneDX entry |
|---|---|
| a provider (`anthropic`, `openai`, `google`, `mistral`, `cohere`, `aws-bedrock`, `huggingface`, `ollama`) from an SDK, environment variable or endpoint | **service** `<Vendor> model API`, `provider` = the vendor |
| `model:<id>` served by a provider API | **machine-learning-model**, `supplier` = the vendor from the id; it depends on the vendor's API service (added, marked `aigl:basis` inferred, when only the model id names the vendor) |
| `model:<org>/<name>` (Hugging Face Hub) | **machine-learning-model** with its provenance: `supplier` = the Hub publisher, `purl` `pkg:huggingface/<org>/<name>`, a `distribution` link to the Hub page (built from the id, not fetched) |
| `model-artifact` (a weights file) | **machine-learning-model** named by its path |
| `ml-training`, `ml-inference` | **machine-learning-model** "Model built or run in `<file>`" (inferred from fit or predict calls) |
| `model-card` | `modelCard` and a `model-card` external reference (the path, each segment percent-encoded so it is a valid IRI reference; the raw path is in `aigl:model-card-file`) on the Hub, file and code models in the card's directory or below it (inferred from the directory, and said so); with no such model, a model of its own "Model documented in `<file>`" |
| `trust-remote-code`, `model-load:<library>` | `aigl:trust-remote-code` / `aigl:deserialisation` on the non-API models in the same file; with none, a model of its own named after the flag |
| `datasheet` | **data** component, data type `dataset` |
| `personal-data:<category>` | **data** component, data type `other`, classification "personal data (inferred from field names)" |
| a prompt (`system-prompt`, `prompt-template`) | **data** component, data type `configuration`, one per file; `aigl:prompt` gives the line, the first 16 hex digits of its SHA-256 and its length. Never its text |
| an AI framework (`langchain`, `vercel-ai-sdk`, …) | **framework** |
| `ml:<library>`, `mcp-sdk`, a local vector store (`pgvector`, `faiss`), and evaluation, guardrail, monitoring, provenance and biometric libraries | **library** |
| `mcp-server:<name>`, a hosted vector store, a cloud guardrail, biometric or monitoring service, `iac:<service>` | **service** (`aigl:service-kind` says which) |
| guard models (Llama Guard, ShieldGemma, Prompt Guard), `biometric:emotion-recognition`, `biometric:categorisation` | **machine-learning-model** |
| `agent-loop`, `tool:<name>` | one **application** component "AI agent (tool use)", with an `aigl:tool` property per declared tool |
| oversight, decision, logging, deployment, disclosure, retention, actions and payments | **not in the AI-BOM**: they describe how the system behaves, not what it is built from. `metadata.properties` counts them (`aigl:not-in-bom`), and they stay in the scan and its report |
| any finding in a test, fixture or documentation file (M1 context), except a model card or datasheet in a documentation file | **not in the AI-BOM**, counted the same way |

**Relationships.** `metadata.component` is the repository (`bom-ref` `repository`, version = the commit SHA). It depends on every component and service; an API model depends on its provider's API. Every component and service appears in `dependencies`, with an empty list when it has no dependency of its own.

**Evidence.** A component's `evidence.occurrences` list the root-relative path and line of every finding behind it. A CycloneDX service has no evidence field, so a service lists the same as `aigl:occurrence` properties (`path:line`). **No snippet is copied**: a line can be prompt text (the M3 prompt rule), and the AI-BOM is meant to travel further than the scan.

**Properties** on each entry: `aigl:category`, `aigl:detector`, `aigl:basis` (observed or inferred), `aigl:confidence`, `aigl:review-status` and `aigl:finding-fingerprint` (detector, subject and path; the identity a rescan and TIDE use), one per distinct value. Metadata carries `aigl:statement`, `aigl:scanner-version`, `aigl:commit-sha`, `aigl:selection` (which findings, in words), `aigl:review-scope` (whether they were reviewed and how much of the repository they cover: `confirmed` from a scan page, `unreviewed` from the command line, `unreviewed: TIDE check changes only` from a pull request), `aigl:branch`, `aigl:uncommitted-changes`, `aigl:limit-hit` (a cap was hit, so the findings are incomplete) and `aigl:not-in-bom`. `metadata.tools` names `aigl-repo-scan` and its version; `metadata.lifecycles` is `pre-build` (read from source, nothing was built or run).

**Versions are not inferred.** A finding records a package's presence, not its resolved version, so components have no `version`. The CycloneDX SBOM from a package tool gives versions and hashes.

## Determinism

The same findings, repository facts and timestamp give the same bytes, whatever the order the findings come in: entries, properties, occurrences and dependencies are sorted, and nothing else reads the clock. `metadata.timestamp` is the only time in the document and is passed in (`SOURCE_DATE_EPOCH` on the command line, the request time in the app). The `serialNumber` is a UUID derived from the content and that timestamp, so two AI-BOMs made at different times have different serial numbers and two made from the same inputs are identical.

## Untrusted content

Names, paths and other repository-derived text are redacted with the scanner's redactor and stripped of control characters before they go in (`clean()` in `lib/repo-scan/check.ts`), bom-refs included; JSON encoding makes them inert. Downloads are sent as `application/vnd.cyclonedx+json; version=1.6` attachments with `nosniff` and `no-store`.

## Schema validation

`tests/fixtures/cyclonedx-1.6/` holds the official CycloneDX 1.6 JSON schema (`bom-1.6.schema.json`) and the two schemas it references, copied unchanged from the CycloneDX specification repository at tag `1.6.1`, with its Apache 2.0 licence and a README giving each file's source and SHA-256. `tests/unit/aibom-schema.ts` compiles it with Ajv (a dev dependency) and checks its four formats (`date-time`, `uri`, `iri-reference`, `idn-email`) rather than ignoring them. The tests validate the AI-BOMs of the acme fixture, a small machine-learning repository, an empty scan, a reviewed scan, a pull request, the CLI's file and both routes, and check that the validator rejects a broken document.

## Limits

- Presence, not use: a library in a manifest or an SDK import is listed even if no code path calls it.
- The model-card association is by directory, not by reading the card.
- A pull request's AI-BOM shows only what its check lists: the Action lists at most 200 low-significance changes, and a shortfall is recorded as `aigl:limit-hit`.
- Data components are what the code names (schemas, datasheets, prompts); training data outside the repository is not seen.
- Not yet: SPDX 3.0 AI and Dataset profiles (M14), signed AI-BOMs, and an AI-BOM from the GitHub Action itself.
