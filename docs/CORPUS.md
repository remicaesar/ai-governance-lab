# Provision-level corpus

The corpus holds the verbatim text of selected legal provisions, cut into the units the Library verifies, so that agents (TIDE's reviewer from M8 on, the agentic assessment later) can read the law from the lab's own records instead of recalling it. Corpus v1 (milestone M6, 3 December 2026) covers the Tier 1 AI Act provisions the owner chose to verify first (decision D2(a)). Corpus v2 (milestone M12, 4 December 2026) adds the plan's other Tier 1 EU texts: the GDPR, the Cyber Resilience Act (CRA) and the Product Liability Directive (PLD) (section "Corpus v2" below).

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
- the words before an annex's or article's first paragraph or point (`Annex IV`, level `introductory-words`);
- (v2) an article without numbered paragraphs whose points are numbered in brackets, as a definitions article is (GDPR Art. 4, CRA Art. 3, PLD Art. 4): its points (`Art. 4(4)`, level `point`, parent the article) and their lettered points (`Art. 4(16)(a)`); an article with neither paragraphs nor points is one unit (`Art. 44`, level `introductory-words`);
- (v2) an annex divided into Parts (CRA Annex I): each Part (`Annex I Part II`, level `annex-part`, with the Part's title line in its heading path), its bracketed points (`Annex I Part II(1)`, level `annex-point`) and their lettered points (`Annex I Part I(2)(a)`). The Library's reference parser reads `Annex I Part II(1)` as one reference (an annex now contains its Parts, as `Part 1 §3` already did).

Paragraphs and their points overlap on purpose: a citation can be as narrow as the duty it rests on.

Each chunk records its `chunkId` (`<source id>#<reference>`), `reference`, `parent`, `level`, `priority`, `heading` (chapter, section and article, verbatim), `text`, `sha256` (of `text`), `refreshHash`, `markers`, `amendedBy` and (v2) `correctedBy`. `refreshHash` (added in M13) is the provision hash `npm run sources:refresh` records for the reference on the same text: the SHA-256 of `extractProvision`'s excerpt, which keeps the consolidation marker lines the chunk text drops, so it differs from `sha256` for 15 of the AI Act's 133 chunks. It is null when the excerpt cannot be located, or when it does not hold every line of the chunk's text (the excerpt of `Art. 13(3)(b)` and of `Art. 53(1)(b)` is the lead-in only, without the points under it), because an unchanged hash would then not mean an unchanged chunk. The file records which reading it was cut from (`textFrom`: record, CELEX number, consolidation date, endpoint, check time, document hash), the reuse attribution, and the paragraphs an amending act deleted.

### Which text, and how amendments show

- **Text from** the consolidated text `02024R1689-20260727` (Library record `eu-ai-act-consolidated`), the Publications Office's consolidation of the AI Act with Regulation (EU) 2026/1744 (M1), read from the cache of `npm run sources:refresh`.
- **Cite as** the Official Journal texts: `eu-ai-act-2024-1689` and `eu-ai-omnibus-2026-1744`. A consolidated text "is meant purely as a documentation tool and has no legal effect".
- **Statuses from** the record `eu-ai-act-2024-1689`, the record TIDE's catalogue uses.
- In the consolidated text, `▼B` and `▼M1` lines say whether the text that follows is the original act's or the amending act's, and (v2) `▼C1` that a corrigendum corrected it; a `►C1` line inside the text opens a corrected passage that runs to the `◄` closing it. The markers are removed from the chunk text and kept as `markers`. `amendedBy` names the act an M marker stands for, taken from the text's own "Amended by" table; `correctedBy` names the corrigendum a C marker stands for, from its "Corrected by" table. `▼M1 —————` (text deleted) is recorded under `deletions`.
- In v1, Art. 10(1), 10(6), 11(1) and 72(3) carry M1, and so does all of Art. 4a (inserted by 2026/1744 Art. 1(6)). Art. 10(5) is deleted. Everything else is the original text.
- The agent compared each unit with the OJ text (whitespace collapsed). The 119 units 2026/1744 does not touch are identical. Each amended unit matches the amending provision of 2026/1744 word for word (Art. 1(9)(a), (9)(c), (10) and (30)). Art. 4a's 10 units are not in the OJ text of 2024/1689; they were first read in the consolidated text only, and the 2026-12-17 re-check matched all 10 units word for word against the OJ text of 2026/1744 Art. 1(6). The Library notes record the comparison.

## Corpus v2: GDPR, CRA, PLD (M12)

| File | Instrument (Library record, statuses) | Cut from | Chunks | Provisions (priority 1 = cited by the obligation-to-signal map; 2 = the rest of the plan's §5.1 list) |
|---|---|---|---|---|
| `eu-gdpr-2016-679.json` | GDPR (`eu-gdpr-2016-679`) | `eu-gdpr-consolidated`, CELEX 02016R0679-20160504 | 256 | 1: Arts. 5, 22, 28, 44-49. 2: Arts. 4, 6, 9, 13-15, 25, 30, 32, 35 |
| `eu-cra-2024-2847.json` | CRA (`eu-cra-2024-2847`) | `eu-cra-consolidated`, CELEX 02024R2847-20241120 | 108 | 1: Art. 12, Annex I. 2: Arts. 3, 14, 71 |
| `eu-pld-2024-2853.json` | PLD (`eu-pld-2024-2853`) | `eu-pld-consolidated`, CELEX 02024L2853-20241118 | 72 | 2: Arts. 2, 4, 7-10 |

**Why the consolidated texts.** None of the three has an amendment that touches these provisions, but each has English corrigenda, which the Publications Office's consolidated version carries and the OJ text does not. PLD Art. 2(1) is the case in point: the corrigendum of 7 May 2026 changed "after 9 December 2026" to "after 8 December 2026", and the corpus has the corrected sentence (`markers: ["C1"]`, `correctedBy: ["Corrigendum, OJ L 90364, 7.5.2026, p. 1"]`). The three consolidated texts are new Library records (UNVERIFIED, `consolidated_text`); the OJ records stay the ones to cite and the ones statuses come from.

**What was checked (agent, 2026-12-04, counsel to re-check).**
- Cellar (SPARQL, 2026-12-04): no act amends the GDPR or the PLD; Regulation (EU) 2025/327 (EHDS) Art. 104 amends CRA Arts. 13(4) and 31(3) and inserts Art. 32(5a), from 26 March 2027, and touches none of the corpus provisions (the consolidated CRA text does not show it yet). English corrigenda: GDPR R(02) (C1: Arts. 37, 41-43, 57, 64, 65, 69, 70), CRA R(01), R(02), R(04) (C1-C3: the title, Arts. 64, 67), PLD R(01) (C1: Art. 2(1)); the other corrigenda have no English version.
- Every chunk was compared with the OJ text, whitespace collapsed. All are identical except PLD Art. 2(1) (the corrigendum) and the footnote calls in GDPR Art. 4(25) and PLD Art. 4(6) and 4(13), which the consolidated text renumbers ("( 1 )" for "(19)"): a footnote reference, not wording.
- The readings are shipped in `data/seed/source-checks.json`, and the cached texts are snapshotted in `tests/fixtures/corpus/` as for v1.

**Library.** M12 recorded agent proposals with verifier `Claude (agent, aigl-m12-corpus-v2), counsel to re-check`, dated 2026-12-04. Later Academy checks supersede some of them, including GDPR Art. 35(2), (9) and (11) in Week 7. Current checks, their exact coverage and verification evidence are owned by `data/seed/sources.json` and displayed in the Library; do not infer a chunk's current status from its corpus version. Checks are recorded at the precision that leaves earlier checks alone: a broader UNVERIFIED check would lower a VERIFIED paragraph under it. See `docs/CURRICULUM.md` for the lessons that use the later checks.

**TIDE.** The catalogue of labels (`lib/tide/provision-catalogue.ts`) stays the AI Act record's. The grounded review (M8) sends v2 chunks whenever the obligation-to-signal map selects them: GDPR Art. 22 for a decision threshold or an approval gate, GDPR Arts. 28 and 44-49 for a provider or a personal-data field, GDPR Art. 5(1)(e) for a retention setting, CRA Art. 12(1) for a guardrail or tool change and CRA Annex I Part II(1) for a third-party component (`docs/SIGNAL_MAP.md`). The GDPR entries have the `screening-answers` tier, so their chunks are offered with `unknown_needs_facts` only. **The checker bundle changes** (it bundles the corpus and the seed): after deploying, copy the workflow again into `.github/workflows/tide.yml` and each tracked repository (pin refresh).

**Not in the corpus, and why.**
- **Colorado SB26-189.** Licence: the General Assembly's site states no reuse terms, and no Colorado statement on the session laws was found; the record stays metadata-only. Text: the Signed Act and the session-law PDF (Session Laws 2026, Ch. 131) are the only official copies, and their text layers split words (the lab's PDF extractor reads "FA VO RAB LE" and "OTHER WISE"; the session law runs words together). No machine reading gives the verbatim text the corpus requires, and the corpus never holds hand-corrected text. The map keeps naming Colorado under `notYetInCorpus`. What would unblock it: an official verbatim text of the Act with stated reuse terms (for example the C.R.S. publication, if its copyright position allows). The owner accepted this departure from the M12 list at review.
- **Korea, China, California, New York.** Their records exist (`docs/SIGNAL_MAP.md` lists them; checks below), but each is metadata-only: no recipe fetches their text (law.go.kr loads it by JavaScript; leginfo and nysenate.gov challenge automated clients), and China's and the US states' licence positions are not settled. Korea's statutes are open (Korean Copyright Act Art. 7(1), read on law.go.kr).

### Tier 3 records added after their status checks (M12)

| Record | Status found (agent, 2026-12-04) | Licence |
|---|---|---|
| `kr-ai-basic-act` | Act No. 20676 in force 22 Jan 2026; current version Act No. 21311 (amended 20 Jan 2026; some amendments from 21 Jul 2026). Arts. 31, 33-35 and 43 read | Open (Copyright Act Art. 7(1)); metadata-only (manual) |
| `kr-ai-basic-act-enforcement-decree` | Presidential Decree No. 36053, in force 22 Jan 2026; amended by Nos. 36506 and 36580. Articles not read | As above |
| `cn-ai-generated-content-labelling-measures` | Guoxinban Tongzi [2025] No. 2, issued 7 Mar 2025, in force 1 Sep 2025 (Art. 14) | Site claims copyright; exclusion for official documents not checked: metadata-only |
| `us-ca-sb53-tfaia` | Stats. 2025, Ch. 138; every section "Effective January 1, 2026" and none amended since (the Legislature's bulk data, law sections updated to 3 Oct 2026) | Not checked: metadata-only |
| `us-ny-raise-act` | L. 2025, ch. 699, signed 19 Dec 2025; chapter amendment L. 2026, ch. 96 (S8828/A9449), signed 27 Mar 2026: Art. 44-B repealed and re-added; takes effect 1 Jan 2027 | Not checked: metadata-only |
| `us-ca-cppa-admt-regulations` (updated) | ADMT compliance date: 1 Jan 2027 for ADMT already in use (11 CCR § 7200(b), approved text), recorded only as an UNVERIFIED agent proposal on Sec. 7200; legal status unchanged. Now REQUIRES UPDATE: the 2026-11-17 verification did not cover this date; pending the owner's re-check | Unchanged |

Seven dated developments record these events (`data/seed/developments.json`, UNVERIFIED). They answer the plan's open questions on the SB 53 effective date, the CPPA ADMT compliance date, the NY RAISE chapter amendment and Korea's decree (§10). The plan's other open items (CoE entry into force, CEN prENs, CodeQL licensing, the OWASP framework crosswalk) were not in this milestone.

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

M6 recorded the Library entries for the v1 provisions as agent proposals awaiting the owner's sign-off. The verifier is `Claude (agent, aigl-m6-corpus-v1), counsel to re-check`, the date is 2026-12-03, and each note starts "Agent proposal, owner to sign off". Every phrase quoted in those notes was checked verbatim against the fetched texts. As M6 recorded them (the 2026-12-10 re-check below changed most of them):

| Record | Status | Provisions |
|---|---|---|
| `eu-ai-act-2024-1689` (the OJ text) | UNVERIFIED | the paragraphs 2026/1744 did not change: Arts. 9(1)-(10), 10(2)-(4), 11(2)-(3), 12(1)-(3), 13(1)-(3), 14(1)-(5), 15(1)-(5), 19(1)-(2), 53(1)-(7), 72(1)-(2),(4), 73(1)-(11), Annex IV points 1-9 |
| `eu-ai-act-2024-1689` (the OJ text) | REQUIRES UPDATE | the paragraphs 2026/1744 replaced: Art. 10(1), 10(6), 11(1), 72(3), following the existing rule for Art. 25(2) and 43(3); and Art. 10(5), which it deleted. The Art. 10(5) check is marked `"deleted": true`, so it is kept in the Library but is not citable (below) |
| `eu-ai-act-2024-1689` (the OJ text) | UNVERIFIED | Art. 4a(1)-(2), inserted by 2026/1744 Art. 1(6) in place of Art. 10(5), read in the consolidated text; `Art. 4a` is added to the record's provisions |
| `eu-ai-act-consolidated` | UNVERIFIED | Arts. 9-15, 19, 53, 72, 73 and Annex IV, article by article, with what the amendment markers show |
| `eu-ai-omnibus-2026-1744` | UNVERIFIED | Art. 1(9), (10) and (30), the amending provisions. Also Art. 1(18) (new Art. 42(3): deemed compliance with Art. 15 cybersecurity under the CRA) and Art. 1(31)(c) (new Art. 75(1a): serious incidents reported to the AI Office), both read for their effect on Arts. 15 and 73 |

To verify, record a verification on the provisions (Library, or a seed revision naming the verifier). The corpus does not change. The statuses it shows do.

**Re-check of 2026-12-10 (agent, `aigl-edu-aiact-core`, counsel to re-check).** An agent re-read these provisions in the OJ texts of 2024/1689 and 2026/1744 and the consolidated text (the readings shipped on 2026-12-06, same hashes), compared them paragraph by paragraph and checked every quoted phrase, then replaced the M6 proposals with its own checks: VERIFIED for Arts. 9(1)-(10), 10(2)-(4), 11(2)-(3), 12(1)-(3), 13(1)-(3), 14(1)-(5), 15(1)-(5), 19(1)-(2), 72(1)-(2),(4) and 73(1)-(11); REQUIRES UPDATE, as before, for Art. 10(1), 10(5) (deleted), 10(6), 11(1) and 72(3); VERIFIED on the consolidated record for the same articles as amended, and on the 2026/1744 record for Art. 1(9), (10), (18), (30) and the whole of (31). Three v1 proposals stand: Art. 4a (outside that task), Art. 53, held while Week 2 lesson (c) still names it as not yet verified in the library, and Annex IV, held while Week 2 lesson (b) says the same of it. So most v1 chunks now show **Verified**, the replaced paragraphs **Requires update**, and Art. 4a, Art. 53 and Annex IV **Unverified** (`tests/unit/aiact-core-verify.test.ts`). The same task added Arts. 17, 23, 24, 40, 41, 57-70, 74-79, 81-94 and 101 to the AI Act record (not to the corpus), which grows TIDE's catalogue; Arts. 78 and 101 are listed without a check (Unverified), held while Week 2 lesson (a) still names them as not verified in this library. A sweep of the lessons, case studies and `data/curriculum/weeks.json` found no other newly checked provision named as unverified in a lesson; the Week 4-6 reading notes in `weeks.json` were updated to the new statuses.

**Follow-up check of 2026-12-10 (agent, `aigl-edu-art53-verify`, counsel to re-check).** Once the Week 2 lessons could change with them, a further agent check re-fetched the three AI Act texts and the GDPR OJ and consolidated texts (hashes identical to the 2026-12-06 readings), compared Art. 53, Annex IV (heading, introductory words and points 1-9), Art. 78 and Art. 101 OJ-against-consolidated and confirmed that no point of 2026/1744 amends them, and replaced the last two M6 proposals: Art. 53 and Annex IV are VERIFIED on the AI Act record (the checks now also name `Art. 53` and `Annex IV` themselves, so a citation of the whole article or annex is covered) and on the consolidated record, and Arts. 78 and 101 have VERIFIED checks. GDPR Art. 4(4) was checked the same way (above). Every v1 chunk now shows **Verified** or, for the replaced paragraphs, **Requires update**, except Art. 4a, the one v1 proposal left (`tests/unit/art53-annex-iv-verify.test.ts`). The Week 2 lessons teach the newly verified provisions.

**Owner sign-off of 2026-12-17 (sign-off packs 1-3).** The owner signed off the agent checks above, accepting the independent re-check of that day (`aigl-signoff-packs`): the verifier of each is now `Emir Murat Sezer`, and each note keeps the agent's evidence after the words "Owner sign-off 2026-12-17 (accepting the independent re-check of 2026-12-17) of the agent check by …". The chunk statuses do not change. The Art. 4a proposal left this record: Art. 4a is not in the OJ text of 2024/1689, so its check moved to the 2026/1744 record (as Art. 1(6)) and the consolidated record (as Art. 4a(1)-(2)), both VERIFIED. The corpus still files Art. 4a under `eu-ai-act-2024-1689`, where no check covers it, so its chunks stay **Unverified**; `Art. 4a(1)-(2)` stays among the record's provisions so that TIDE's catalogue keeps offering it (`tests/unit/aiact-signoff-p01.test.ts`).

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
- the snapshot of the cached source text hashes to the reading's document hash, and rebuilding from it gives the committed file byte for byte (every corpus, v1 and v2).

**Corpus v2:**
- segmentation of a corrected consolidated text (fixture): "Corrected by" table, `▼C` blocks and inline `►C … ◄` passages, "Section 1" headings, bracket-numbered definitions, annex Parts;
- each instrument cut from its consolidated text and citing the OJ text; the manifest's provision lists covered; the units the map cites, with their verbatim text;
- PLD Art. 2(1) in its corrected wording, and no other v2 chunk corrected or amended; no deletions;
- a v2 chunk is VERIFIED only under a check recorded before M12; every M12 provision check is an UNVERIFIED, dated agent proposal; every record M12 created is UNVERIFIED;
- non-EU statutes stay metadata-only and out of the corpus.

**Freshness** (`tests/unit/corpus-freshness.test.ts`, M13):
- a pending basis item marks the affected provision, its points and a paragraph containing an affected point, and nothing else; a resolved item, another record, or an amending act's own numbering does not;
- a pending related item leaves the chunk current and only adds its related note;
- a newer reading marks a chunk whose provision it hashes differently or cannot locate (each with its own note), marks every unhashed chunk when the document differs, and leaves alone a reading that is older, of the same text, failed or blocked, or of another record;
- the committed watch list: official source, next date, UNVERIFIED, well-formed `affects`, each item's effect as the owner classified it, no corpus v1 chunk stale from the seed, and the related notes from the seed and from a database;
- seeding leaves the hash of every development not on the watch list unchanged;
- TIDE's request carries `freshness`, `freshness_note` and `related_developments_note`; the checker keeps an Art. 12(1)-only logging claim on the seed's freshness, removes a chunk stale through a basis item or a text change cited as the sole basis (`stale_basis_sole_basis`) and keeps one cited beside a current chunk; the comment notes a related development as context without marking the citation stale.

**Statuses:**
- each chunk's status is the Library's, read from the seed and from a database (since the 2026-12-10 checks: Verified for unchanged text, Requires update for the replaced paragraphs, Unverified for Art. 4a);
- no corpus v1 provision check is still standing: the last, Art. 4a, moved to the 2026/1744 and consolidated records on 2026-12-17, and no check on the AI Act record covers it;
- TIDE's catalogue can cite every Tier 1 provision, Art. 4a and every paragraph-level chunk, and never a provision the corpus records as deleted.
