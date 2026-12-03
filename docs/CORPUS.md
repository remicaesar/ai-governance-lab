# Provision-level corpus

The corpus holds the verbatim text of selected legal provisions, cut into the units the Library verifies, so that agents (TIDE's reviewer from M8 on, the agentic assessment later) can read the law from the lab's own records instead of recalling it. Corpus v1 (milestone M6, 3 December 2026) covers the Tier 1 AI Act provisions the owner chose to verify first (decision D2(a)).

**The corpus is text, not a verdict.** It stores no verification status. Every chunk's status is the Library's, read when the corpus is used, so nothing in it can be relied on as VERIFIED until the owner has recorded that verification under `docs/SOURCE_POLICY.md`.

## What is in it

`data/corpus/eu-ai-act-2024-1689.json`: 133 chunks of Regulation (EU) 2024/1689 as amended by Regulation (EU) 2026/1744, in document order.

| Priority (D2(a)) | Provisions |
|---|---|
| 1 | Arts. 12, 14, 15, 9, 10, 11 and Annex IV |
| 2 | Arts. 13, 19, 72 and 73 |
| 3 | Art. 53 |
| 1 (after the D2(a) list) | Art. 4a, which Regulation (EU) 2026/1744 inserted in place of the deleted Art. 10(5) |

Units, as the Library verifies them:

- an article's numbered paragraphs (`Art. 12(2)`) and, one level down, their lettered points (`Art. 14(4)(e)`); a point keeps its nested sub-points (`Art. 13(3)(b)` includes (i)-(vii)), and a subparagraph after a paragraph's last point stays in the paragraph only;
- an annex's numbered points (`Annex IV point 2`) and their lettered points (`Annex IV point 2(a)`);
- the words before an annex's or article's first paragraph or point (`Annex IV`, level `introductory-words`).

Paragraphs and their points overlap on purpose: a citation can be as narrow as the duty it rests on.

Each chunk records its `chunkId` (`<source id>#<reference>`), `reference`, `parent`, `level`, `priority`, `heading` (chapter, section and article, verbatim), `text`, `sha256` (of `text`), `markers` and `amendedBy`. The file records which reading it was cut from (`textFrom`: record, CELEX number, consolidation date, endpoint, check time, document hash), the reuse attribution, and the paragraphs an amending act deleted.

### Which text, and how amendments show

- **Text from** the consolidated text `02024R1689-20260727` (Library record `eu-ai-act-consolidated`), the Publications Office's consolidation of the AI Act with Regulation (EU) 2026/1744 (M1), read from the cache of `npm run sources:refresh`.
- **Cite as** the Official Journal texts: `eu-ai-act-2024-1689` and `eu-ai-omnibus-2026-1744`. A consolidated text "is meant purely as a documentation tool and has no legal effect".
- **Statuses from** the record `eu-ai-act-2024-1689`, the record TIDE's catalogue uses.
- In the consolidated text, `▼B` and `▼M1` lines say whether the text that follows is the original act's or the amending act's. The markers are removed from the chunk text and kept as `markers`. `amendedBy` names the act a marker stands for, taken from the text's own "Amended by" table. `▼M1 —————` (text deleted) is recorded under `deletions`.
- In v1, Art. 10(1), 10(6), 11(1) and 72(3) carry M1, and so does all of Art. 4a (inserted by 2026/1744 Art. 1(6)). Art. 10(5) is deleted. Everything else is the original text.
- The agent compared each unit with the OJ text (whitespace collapsed). The 119 units 2026/1744 does not touch are identical. Each amended unit matches the amending provision of 2026/1744 word for word (Art. 1(9)(a), (9)(c), (10) and (30)). Art. 4a's 10 units are not in the OJ text of 2024/1689; they were read in the consolidated text only. The Library notes record the comparison.

## Building it

```bash
npm run corpus:build                    # cut every corpus in data/corpus/manifest.json from the source cache
npm run corpus:build -- --check         # rebuild in memory and compare with the committed files; writes nothing
npm run corpus:build -- --cache <dir>   # use another data directory's cache/ folder
```

- **Edit `data/corpus/manifest.json`, never the generated files.** The manifest lists, per corpus: the Library record, the instrument's short name, the record whose text is cut (`textFrom`), the records to cite, and the top-level provisions with their priority.
- **Each corpus is cut from the reading its committed file records** (`textFrom`), unless the repository ships a newer successful reading of its text record (`data/seed/source-checks.json`) whose document hash differs: then from that one (`corpusReading` in `lib/corpus/manifest.ts`). A newer reading of the same text, or a newest check that failed or was blocked, leaves the corpus as it is. With no committed file, the build takes the newest successful shipped reading.
- **The build refuses to cut when:**
  - the cached text for that reading (`<data>/cache/sources/<id>/text/<document hash>.txt`) is missing, or does not hash to the reading's document hash;
  - the record is not open-licence;
  - a listed provision is not in the text.
- **The build is deterministic.** It takes no clock, and the same text and manifest give the same bytes. It opens no network connection and never changes a status.
- **It keeps a snapshot of the source text for the tests.** It writes the exact cached text it cut from, gzipped, to `tests/fixtures/corpus/<text record>.txt.gz` (about 90 KB for the AI Act; open-licence text, like the corpus itself). CI has no source cache, so the content-integrity test rebuilds the corpus from this snapshot.
- **When the cache is missing,** fill it: `npm run sources:refresh -- --ids eu-ai-act-consolidated` with the data directory whose cache you will pass.

## Statuses: read live, never stored

| Where | Function | Reads |
|---|---|---|
| Pure (no database; what a bundled checker can use) | `corpusWithStatus(file)` in `lib/corpus/index.ts` | the seed record's provision checks (`lib/sources/seed-basis.ts`) |
| The app (study database or a matter) | `corpusChunksWithStatus(db, sourceId)` in `lib/services/corpus.ts` | the database's Library record and provision checks, so a sign-off recorded in the app shows at once |

Both apply `deriveProvisionBasis`, the rule an obligation's cited provision uses: the lowest status of any check that covers the reference.

### What the Library records

The Library records for the v1 provisions are agent proposals awaiting the owner's sign-off. The verifier is `Claude (agent, aigl-m6-corpus-v1), counsel to re-check`, the date is 2026-12-03, and each note starts "Agent proposal, owner to sign off". Every phrase quoted in those notes was checked verbatim against the fetched texts.

| Record | Status | Provisions |
|---|---|---|
| `eu-ai-act-2024-1689` (the OJ text) | UNVERIFIED | the paragraphs 2026/1744 did not change: Arts. 9(1)-(10), 10(2)-(4), 11(2)-(3), 12(1)-(3), 13(1)-(3), 14(1)-(5), 15(1)-(5), 19(1)-(2), 53(1)-(7), 72(1)-(2),(4), 73(1)-(11), Annex IV points 1-9 |
| `eu-ai-act-2024-1689` (the OJ text) | REQUIRES UPDATE | the paragraphs 2026/1744 replaced: Art. 10(1), 10(6), 11(1), 72(3), following the existing rule for Art. 25(2) and 43(3); and Art. 10(5), which it deleted. The Art. 10(5) check is marked `"deleted": true`, so it is kept in the Library but is not citable (below) |
| `eu-ai-act-2024-1689` (the OJ text) | UNVERIFIED | Art. 4a(1)-(2), inserted by 2026/1744 Art. 1(6) in place of Art. 10(5), read in the consolidated text; `Art. 4a` is added to the record's provisions |
| `eu-ai-act-consolidated` | UNVERIFIED | Arts. 9-15, 19, 53, 72, 73 and Annex IV, article by article, with what the amendment markers show |
| `eu-ai-omnibus-2026-1744` | UNVERIFIED | Art. 1(9), (10) and (30), the amending provisions. Also Art. 1(18) (new Art. 42(3): deemed compliance with Art. 15 cybersecurity under the CRA) and Art. 1(31)(c) (new Art. 75(1a): serious incidents reported to the AI Office), both read for their effect on Arts. 15 and 73 |

The owner verifies these later. To verify, record a verification on the provisions (Library, or a seed revision with the owner as verifier). The corpus does not change. The statuses it shows do.

## TIDE's reviewer catalogue

TIDE's catalogue (`lib/tide/provision-catalogue.ts`) is every provision the AI Act record lists or checks, except those a check marks deleted. Adding the Tier 1 provisions and Art. 4a to that record lets the review cite them:

- the catalogue grows from 65 to 147 references, from Art. 2 to Annex IV point 9;
- the new references are Unverified or Requires update;
- a deleted provision (Art. 10(5)) is never offered, so the review cannot cite repealed law; it can cite its replacement, Art. 4a (Unverified). A paragraph that was replaced but still exists (Art. 10(1), 25(2), 43(3)) stays citable as Requires update;
- statuses are still the lab's, and still read live on the pull-request page.

In M6 the reviewer prompt and the request shape were unchanged and the review received labels only. Since M8 (TIDE 6, `docs/TIDE.md`, "Grounded review") the review receives the verbatim text of the chunks the obligation-to-signal map selects for each change, may cite only those chunks, and every provision quote it returns is checked against the chunk's text; the label catalogue now serves only summaries from older checkers (`aigl-tide-intake/1`).

**Re-copy the workflow after deploying.** The catalogue is bundled into the checker, so the checker's SHA-256 changes. After deploying this version, copy the workflow again from the TIDE dashboard into each tracked repository, including this repository's `.github/workflows/tide.yml` (`docs/TIDE.md`, "Setting it up").

## Keeping it current

The corpus follows the source policy's freshness rules.

1. **New text on the official copy.** When `npm run sources:refresh` records a changed reading of the text record and `npm run sources:export-checks` ships it, the content-integrity test fails: a newer successful shipped reading has a different document hash from the corpus's. A newer reading of the same text, or a failed or blocked check, does not fail it. To fix it:
   - read the change;
   - run `npm run corpus:build` with the refreshed cache (it also replaces the snapshot in `tests/fixtures/corpus/`);
   - review the diff of the corpus file;
   - re-check the affected provisions in the Library (a changed provision is never silently re-verified).
2. **Amendments and new consolidations** reach the discovery queue through the `eu-cellar` adapter. Then:
   - point `textFrom` at the new consolidated record;
   - rebuild;
   - record the changed provisions as REQUIRES UPDATE until re-read.
3. **Chunk-level freshness is not built yet** (M13). This means marking a chunk "basis may have changed" in an agent's input when its provision changed after it was verified.

## Licensing

- Text only from open-licence records. EU legislation is reused under Commission Decision 2011/833/EU, with the attribution stored in each corpus file. That licence class is this project's reading of the Commission's reuse policy, not legal advice.
- Standards and other metadata-only records never contribute text.

## Tests

`tests/unit/corpus.test.ts`:

**Segmentation, on a fixture in the consolidated format:**
- paragraphs and points;
- nested Roman numerals;
- subparagraphs after a last point;
- section boundaries;
- markers, deleted paragraphs and headings;
- deterministic output;
- refusal of a wrong hash, a metadata-only licence or a missing provision;
- the same chunks and bytes whatever the manifest's order;
- which reading a corpus is cut from: a newer reading of the same text, or a failed or blocked newest check, keeps the recorded one; a newer reading with different text replaces it.

**The committed corpus (content integrity):**
- each chunk hashes to its text and parses as one provision;
- coverage of the Tier 1 list in D2(a) order, then Art. 4a;
- amended wording from 2026/1744;
- no newer shipped reading has a different text;
- open licence and attribution;
- the snapshot of the cached source text hashes to the reading's document hash, and rebuilding from it gives the committed file byte for byte.

**Statuses:**
- none of the Tier 1 chunks is VERIFIED, read from the seed and from a database;
- every new provision check is an agent proposal and none is VERIFIED;
- TIDE's catalogue can cite every Tier 1 provision, Art. 4a and every paragraph-level chunk, and never a provision the corpus records as deleted.
