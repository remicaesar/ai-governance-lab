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

Each chunk records its `chunkId` (`<source id>#<reference>`), `reference`, `parent`, `level`, `priority`, `heading` (chapter, section and article, verbatim), `text`, `sha256` (of `text`), `refreshHash`, `markers` and `amendedBy`. `refreshHash` (added in M13) is the provision hash `npm run sources:refresh` records for the reference on the same text: the SHA-256 of `extractProvision`'s excerpt, which keeps the consolidation marker lines the chunk text drops, so it differs from `sha256` for 15 of the 133 chunks. It is null when the excerpt cannot be located, or when it does not hold every line of the chunk's text (the excerpt of `Art. 13(3)(b)` and of `Art. 53(1)(b)` is the lead-in only, without the points under it), because an unchanged hash would then not mean an unchanged chunk. The file records which reading it was cut from (`textFrom`: record, CELEX number, consolidation date, endpoint, check time, document hash), the reuse attribution, and the paragraphs an amending act deleted.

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
3. **Between rebuilds, each chunk carries its freshness** (M13): see "Freshness" below.

## Freshness: "basis may have changed" (M13)

Milestone M13 of the detection research plan (§5.5, §8). Each chunk has a **freshness**, `current` or `basis_may_have_changed`, with the reasons and a one-sentence note, and, separately, any pending **related developments** with their own note (`related`, `relatedNote`). Like the status it is read when the corpus is used and never stored in the corpus file. It is a caveat for whoever reads the chunk. It never changes a verification status, and it never marks anything verified.

### When a chunk's basis may have changed

A chunk belongs to its status record (`eu-ai-act-2024-1689`) and to the record its text was cut from (`eu-ai-act-consolidated`); both number provisions as the chunk does. The amending act it is also cited as does not, so it is not matched by provision. For either record:

| Reason | When |
|---|---|
| `pending_development` | a **pending development** (a watch-list item, below) whose `effect` is `basis` names, in `affects`, the whole record, or a provision that contains the chunk (`Art. 13` for `Art. 13(3)(b)`) or that the chunk contains (`Art. 14(4)(e)` for `Art. 14(4)`) |
| `provision_changed` | the newest successful reading of the text record is newer than the reading the corpus was cut from, its document hash differs, and it hashes the chunk's provision differently. The reading's hash is compared with the chunk's `refreshHash`, which the build computes exactly as the refresh does on the text the corpus was cut from, so like is compared with like (the chunk's `sha256` is not comparable: the refresh's excerpt keeps marker lines). A newer reading that hashes the provision as `refreshHash` records leaves the chunk current |
| `provision_not_located` | as above, but the newer reading could no longer locate the chunk's provision (its hash is null); the note says so and claims no different text |
| `document_changed` | as above, but the newer reading does not hash this provision, or the chunk has no `refreshHash` (the refresh's excerpt on the corpus's own text was not found or does not hold the whole chunk), so only the document can be compared |
| `changed_since_verified` | the Library's own freshness (`lib/sources/freshness.ts`) found a verified provision covering the chunk changed since it was verified (the app only: it needs the check history) |

A pending development whose `effect` is `related` matches chunks the same way but is never a reason: it is listed in the chunk's `related` with a note ("Related development pending (it does not change this provision's text): ..."), and the chunk's state stays whatever the other reasons make it. A harmonised standard, guidance, a template or form, a code of practice, implementing rules, a ratification or a compliance date does not change the provision's text, so it must not make the chunk stale or remove a claim resting on it (owner decision, below).

A watch-list item stays pending until a person records otherwise, not until its expected date passes: freshness reads no clock.

| Where | Function | Reads |
|---|---|---|
| Pure (what TIDE's checker uses) | `seedFreshness(chunkId)`, `corpusWithStatus(file)` in `lib/corpus/index.ts`; the rule is `chunkFreshness` / `corpusFreshness` in `lib/corpus/freshness.ts` | `data/seed/developments.json` and `data/seed/source-checks.json` (one reading per source, so no "changed since verified") |
| The app (study database or a matter) | `corpusChunksWithStatus(db, sourceId)` in `lib/services/corpus.ts` | the database's developments, source checks and Library freshness index |

`ChunkWithStatus` (both paths) now carries `freshness` (with its related developments) beside `status`, so any agent given chunks (M10 onwards) receives it.

### The watch list

The watch list is **regulatory developments** under the existing mechanism (no new subsystem): a development with `"pending": true` records an instrument that is expected but has not been adopted or published. Each item names its **official source** (`sourceId`, a Library record) and its **next expected date** (`eventDate`): the deadline the law sets, or the close of a consultation, when one is announced and still ahead. Otherwise it is the lab's next re-check date, three months after the item was recorded, and `instrumentStatus` says so. `affects` lists what the instrument is expected to change or settle, as `"<source id>"` or `"<source id>#<reference>"` with one canonical reference (`lib/validation/developments.ts`; the seed loader refuses an unknown record or a reference that does not parse as one provision). `effect` says what the instrument does to them: `basis` (the default) for an amendment, corrigendum or delegated act changing or supplementing the instrument itself, which marks the chunks `basis_may_have_changed`; `related` for a harmonised standard, guidance, a template or form, a code of practice, implementing rules, a ratification or a compliance date, which only attaches a related-development note. Which provisions an item affects, and its effect, are the lab's interpretation, as `draftView` is in the signal map.

Seed items are **UNVERIFIED**: each `instrumentStatus` says where the expected date was read and whether it was re-checked. Migration `0021_development_watch_list` adds the `pending` and `affects` columns to `regulatory_developments`, and `0022_development_effect` the `effect` column (default `basis`). A record not on the watch list hashes exactly as before (the effect enters the hash only when it is `related`), so no seeded development counts as edited locally. A development entered in the app is never pending. To resolve an item, ship a seed revision that sets its `pending` to false (with its `rev` increased, so databases nobody edited take it) and record what happened as a development, or update the item itself to record the event.

The first list (2026-12-04), 14 items:

| Item | Next date | Affects | Effect |
|---|---|---|---|
| Delegated acts limiting Arts. 9-15 and 17-25 for Art. 6(1) systems (Art. 2(13)) | 2027-08-02, by law | Art. 2(13) | basis |
| Post-market monitoring plan guidance and template (Art. 72(3)) | 2027-09-02, by law | Art. 72(3) | related |
| Simplified technical documentation form for SMEs and SMCs (Art. 11(1)) | re-check 2027-03-04 | Art. 11(1) | related |
| Guidelines on Art. 8(2), 9(10) and 17(3) for Annex I Section A products (Art. 96(1)(g)) | 2027-08-01, by law | Art. 8(2), 9(10), 17(3) | related |
| Final high-risk classification guidelines (Art. 6(5); legal deadline 2 Feb 2026 passed) | re-check 2027-03-04 | Art. 6 | related |
| Final serious-incident guidance (Art. 73(7); legal deadline 2 Aug 2025 passed) | re-check 2027-03-04 | Art. 73(1) | related |
| Addendum to the prohibited-practices guidelines on Art. 5(1)(ba)-(bb) | consultation closes 2027-01-08 | Art. 5(1) | related |
| prEN 18228 (risk management) cited in the OJ | re-check 2027-03-04 | Art. 9 | related |
| prEN 18229-1 (logging) cited in the OJ | re-check 2027-03-04 | Art. 12 | related |
| prEN 18282 (cybersecurity) cited in the OJ | re-check 2027-03-04 | Art. 15(5) | related |
| Review of the GPAI Code of Practice (Art. 56(8)) | re-check 2027-03-04 | Art. 53(4) | related |
| Council of Europe Framework Convention enters into force | re-check 2027-03-04 | the whole record | related |
| Colorado Attorney General rules under SB26-189 | 2027-01-01 | the whole record | related |
| Compliance date of the CPPA's ADMT requirements | re-check 2027-03-04 | the whole record | related |

The dates set by law were read in the consolidated text the corpus is cut from (its snapshot in `tests/fixtures/corpus/`). The consultation, standards, ratification and state-law facts come from agent research on 3 December 2026 and were not re-checked. In corpus v1 no chunk is `basis_may_have_changed` from the seed: the one basis item names Art. 2(13), which the corpus does not hold yet. 32 of the 133 chunks carry a related-development note: Arts. 9 and 12 with their points, and Arts. 11(1), 15(5), 53(4), 72(3) and 73(1). The other items name provisions not yet in the corpus (or other records) and take effect when those are added.

**Left for corpus v2 (M12).** The NY RAISE chapter amendment, California SB 53's effective date and Korea's Enforcement Decree belong on the list too. Their Library records do not exist yet, and M12 adds them in parallel after its status checks, so adding them here would duplicate records. Deferring them is a sequencing decision recorded by firstmate for the owner. M12 should add, once its records exist, a pending watch-list development for Korea's AI Basic Act Enforcement Decree text and one for the NY RAISE Act chapter amendment.

**Basis and related, an owner decision** (relayed by firstmate, 2026-12-04). A cited harmonised standard gives a presumption of conformity "to the extent that those standards cover those requirements" (Art. 40(1)); it does not change the provision's text. Neither do guidance, templates, codes of practice, implementing rules, ratifications or compliance dates. Marking the requirements such items cover `basis_may_have_changed` made the sole-basis rule remove every claim resting only on Arts. 9 or 12, logging among them. So only an amendment, corrigendum or delegated act changing or supplementing the instrument itself is `basis`; the rest are `related`: a note the reviewer may mention, never a reason to drop a claim. The sole-basis rule itself is unchanged.

### In TIDE's review

Each chunk in the request carries `freshness` and, when stale, `freshness_note`, and, when a related development is pending, `related_developments_note`. The system prompt says such a chunk, like one marked Requires update, must not be the sole basis of a claim (the plan's §6.2 rule); cited beside a current chunk, the claim must say so in its `why` and must not present the point as settled. What is pending comes only from the note. A related-development note may be mentioned as context and does not weaken any claim; the checker ignores it. The checker enforces the rule: when every provision a change review keeps rests on a chunk that requires update or whose basis may have changed, and at least one is the latter, they are all removed and counted as `stale_basis_sole_basis` (`parseReviewReply`; all Requires update keeps `requires_update_sole_basis`). The pull-request comment adds the lab's note, as at check time, to every cited provision whose basis may have changed, and the related-development note, marked as context, to every cited provision with one. The pull-request page shows the **live** freshness from the study library beside the live status (`libraryChunkFreshness`), with a related development as a separate, non-blocking note. The checker bundle now includes `data/seed/developments.json`, so its SHA-256 changes (`docs/TIDE.md`, "After deploying").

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

**Freshness** (`tests/unit/corpus-freshness.test.ts`, M13):
- a pending basis item marks the affected provision, its points and a paragraph containing an affected point, and nothing else; a resolved item, another record, or an amending act's own numbering does not;
- a pending related item leaves the chunk current and only adds its related note;
- a newer reading marks a chunk whose provision it hashes differently or cannot locate (each with its own note), marks every unhashed chunk when the document differs, and leaves alone a reading that is older, of the same text, failed or blocked, or of another record;
- the committed watch list: official source, next date, UNVERIFIED, well-formed `affects`, each item's effect as the owner classified it, no corpus v1 chunk stale from the seed, and the related notes from the seed and from a database;
- seeding leaves the hash of every development not on the watch list unchanged;
- TIDE's request carries `freshness`, `freshness_note` and `related_developments_note`; the checker keeps an Art. 12(1)-only logging claim on the seed's freshness, removes a chunk stale through a basis item or a text change cited as the sole basis (`stale_basis_sole_basis`) and keeps one cited beside a current chunk; the comment notes a related development as context without marking the citation stale.

**Statuses:**
- none of the Tier 1 chunks is VERIFIED, read from the seed and from a database;
- every new provision check is an agent proposal and none is VERIFIED;
- TIDE's catalogue can cite every Tier 1 provision, Art. 4a and every paragraph-level chunk, and never a provision the corpus records as deleted.
