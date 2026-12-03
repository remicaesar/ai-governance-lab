# Obligation-to-signal map and crosswalk

The obligation-to-signal map links legal provisions to the code and configuration signals the repository scanner reports. It is the bridge between the corpus (`docs/CORPUS.md`) and the detectors (`docs/REPO_ASSESSMENT.md`). Map v1 and the crosswalk scaffold are milestone M7 of the detection research plan (§5.3, §5.4; decisions D1–D10 option (a)), drafted on 3 December 2026.

**Read the entries in the generated view: [`docs/SIGNAL_MAP_VIEW.md`](SIGNAL_MAP_VIEW.md).** This page explains what the map is, what it is not, and how it is kept honest.

## What it is, and what it is not

- **A draft view of lab interpretation.** Every entry is the lab's reading of the provisions for one purpose: which repository evidence is worth looking at. It is not legal advice, not a classification, and not a statement that any system complies or does not comply. It waits for the owner's review.
- **Absence proves nothing.** This is written once for the map and again in every entry (`absenceDoesNotProve`). The scanner reads names and literal text; controls can live in infrastructure, other repositories, vendor services or procedures it never sees.
- **A signal never sets a status.** A matching finding is evidence to look at. Nothing in the map changes an obligation's status, a screening answer or a finding's significance.
- **No significance and no reviewer change.** The map is input for M4 (significance v2, whose labels will cite entry ids) and M8 (the grounded reviewer, which will select chunks through it). Neither is changed here. `changesToRate` records the pull-request changes the plan names as worth rating, without a level.

## Files

| File | What |
|---|---|
| `data/signal-map/v1.json` | The map: 26 entries for the 25 rows of the plan's §5.3 table (row 21, retention, is split into an AI Act entry and a GDPR and Colorado entry). Edited by hand. |
| `data/frameworks/crosswalk.json` | The crosswalk scaffold: AI Act ↔ NIST AI RMF 1.0 ↔ ISO/IEC 42001, ids only. Edited by hand. |
| `lib/signal-map/schema.ts` | Zod schemas for both files (`aigl-signal-map/1`, `aigl-crosswalk/1`). |
| `lib/signal-map/index.ts` | Loads and validates them; `signalMatches`, `entryApplies`, and the statuses (`signalMapWithStatus`, `crosswalkWithStatus`). |
| `lib/services/signal-map.ts` | The map's statuses from a study database (`signalMapWithStatusFromDb`). |
| `lib/signal-map/view.ts`, `scripts/signal-map-view.ts` | The generated view. `npm run signal-map:view` writes `docs/SIGNAL_MAP_VIEW.md`; `-- --check` compares instead. |

## An entry

| Field | Meaning |
|---|---|
| `id`, `title`, `planRow` | A stable id (M4's labels will cite it) and the §5.3 row it comes from. |
| `obligation` | The obligation in one sentence (interpretation). |
| `provisions` | The provisions the entry **cites**: corpus chunk ids only (`eu-ai-act-2024-1689#Art. 12(1)`). |
| `notYetInCorpus` | Provisions the obligation rests on that the corpus does not hold yet, named on their Library record (`eu-ai-act-2024-1689`, `Art. 26(6)`). **Never cited.** An empty reference names the whole record, for a record that names no provision (NYC LL144's guidance page). An entry with no `provisions` is shown as "not citable" until the corpus adds them (M12 and later). |
| `appliesIf` | Screening facts: a tier, screening answers (all must hold, or any one with `answersMatch: "any"`) and a note on what the screening cannot tell. The AI Act tiers (`high-risk` from the high-risk indication together with the applicability indication, since the screening rates the high-risk route even for a system outside the AI Act; `gpai-model` from the answer to `g_is_gpai_model`, `any-ai-system` from the applicability indication) also take roles (any of `provider`, `deployer`, from the saved screening's role indications). The `screening-answers` tier reads the answers alone, with no role: it is for obligations outside the AI Act (the GDPR, Colorado, CCD2, ECOA and NYC LL144 entries: rows 12, 13, 19, 20 and the GDPR and Colorado half of row 21), which do not depend on the AI Act applying. |
| `signals` | Finding category and subject pattern: exact (`audit-log`), by prefix (`tracing:*`) or any subject of the category (`*`). |
| `detectorGaps`, `noCodeSignal` | What the plan names that no detector reports yet; or why there is no code signal at all (AI literacy). An entry without signals must say one or the other. |
| `presenceMeans`, `absenceDoesNotProve` | What a matching finding suggests and does not establish; what a scan without one does not prove. |
| `evidence` | What a reviewer would ask to see. |
| `changesToRate` | Pull-request changes worth rating (`removed`, `added`, `changed`, naming the entry's own signals as `category|subject`). No significance. |
| `interpretation` | The lab's reading of the cited text, starting "Interpretation:". Quotes come from the corpus text. |
| `owasp`, `atlas`, `nist` | Security framework references the plan ties to the entry, **ids only** (D9(a): no text): OWASP `LLM01` and `ASI01`, MITRE ATLAS `AML.T0051`, NIST AI RMF `MEASURE 2.4`. Not in the Library, so never cited. `nist` is empty in v1. |
| `draftView` | Always `true`: every entry is a draft view. |

`entryApplies(entry, screeningResult, answers)` returns a screening indication (`indicated`, `not_indicated_on_answers`, `undetermined`): the answers (every one, or any one), and for an AI Act tier also any role and the tier. A missing or unknown answer is undetermined, never a no; a question the screening does not ask on the answers given (a US question without a US nexus) cannot hold. The credit entry needs a credit decision (`s_consumer_credit` or `us_credit_decisions`): Annex III area 5 alone is not enough, since it also covers public benefits, insurance pricing and emergency-call triage. So a rule-based credit engine screened as not an AI system, with personal data and solely automated decisions, still meets the GDPR Art. 22 entry (tested).

## Which provisions the map cites

**Only corpus provisions.** Corpus v1 holds AI Act Arts. 4a, 9–15, 19, 53, 72, 73 and Annex IV. So 16 of the 26 entries cite provisions; the other 10 (Art. 50 transparency, prohibited biometric practices, Annex III classification, Art. 26 deployer duties, the GDPR entries including GDPR and Colorado retention, and AI literacy) name their provisions under `notYetInCorpus` and cite nothing. Every provision a §5.3 row names and the corpus lacks is named under `notYetInCorpus`, including those on other instruments: CRA Art. 12 and Annex I Part II(1), CCD2 Art. 18, ECOA Sec. 1691(a) and (d)(2), Regulation B Sec. 1002.9, Colorado SB26-189, NYC LL144 (the whole record), CJEU C-634/21 (its reading of GDPR Art. 22(1)) and GDPR Arts. 28, 44–49 (a test holds each entry to its row). The plan's security anchors (OWASP Top 10 for LLMs and agents, MITRE ATLAS) are not in the Library: their ids are in each entry's `owasp` and `atlas` arrays, and the entries the plan ties to them (robustness, prompt injection, excessive agency, supply chain) cite the AI Act provisions the lab reads them under (Art. 15(5), Art. 14(4)(d)-(e), Annex IV point 2(a)). The plan gives no ATLAS id for the supply-chain row, so none is recorded there.

## Statuses: read live, never stored

Neither file stores a status: the strict schemas refuse a `status` field on the file, an entry, a named provision, a node and an edge (tested). Every status is derived when the map is used, with `deriveProvisionBasis`, the rule an obligation's cited provision uses:

- pure, from the reference data (`signalMapWithStatus()`, as the corpus and TIDE's catalogue read it);
- from a study database (`signalMapWithStatusFromDb(db)`), so a sign-off recorded in the app shows at once.

On 3 December 2026 every cited corpus provision is Unverified or Requires update (the corpus v1 checks await the owner's sign-off). Some `notYetInCorpus` provisions are Verified in the Library (for example AI Act Art. 26(1),(2),(6), Art. 50(1)-(2), Annex III, ECOA Sec. 1691(a), CJEU C-634/21 on GDPR Art. 22(1)); that is the Library's status for the record's own checks, shown as such, and does not make the entry citable. A provision the record has no check for (CRA Art. 12, GDPR Art. 22 as a whole) and a whole-record pointer (NYC LL144) show as Unverified.

The generated view shows the reference data's statuses at generation. A test regenerates it and compares, so a seed change that moves a status fails the test until `npm run signal-map:view` is run.

## The crosswalk scaffold

Structure, plus 13 worked edges:

- **Nodes** are identifiers on Library records: AI Act corpus chunks (`eu-ai-act-2024-1689`), NIST AI RMF 1.0 subcategories (`nist-ai-rmf-1-0`) and ISO/IEC 42001 clauses (`iso-iec-42001-2023`). Their status is the record's, read live: the NIST subcategories are not among that record's checks (it is verified for Part 1 §3 and the four Core functions only) and ISO/IEC 42001 is an Unverified metadata-only record, so every non-AI-Act node is Unverified.
- **Edges** are `{from, to, relation, note, draftView: true}` as the plan's §5.4 sets out, with two optional extra fields, `basis` and `check`, that every edge here records.
- **Relations** are `addresses`, `partially addresses` (doing `from` goes towards `to`) and `related`. **Never equivalence** (plan §5.4); the schema has no such relation.
- **Basis.** Seven edges between NIST and the AI Act are lab interpretation: the agent read each subcategory in the AI RMF 1.0 PDF (nvlpubs.nist.gov) and each provision in the corpus. Six edges between NIST and ISO repeat **NIST's published crosswalk** ("NIST AI RMF to ISO/IEC FDIS 42001 AI Management system Crosswalk", airc.nist.gov, read 3 December 2026, SHA-256 recorded in the file). There are no direct AI Act ↔ ISO edges, because no ISO text was read.
- **Each edge records its check** (`check.by` is the agent, "counsel to re-check"): an agent proposal, never a verification.

### Licences (D9(a))

| Framework | Handling |
|---|---|
| AI Act | Open. Nodes are corpus chunks; no text is repeated in the crosswalk. |
| NIST AI RMF | US government work (open; inferred, NIST's terms page not re-checked). Short quotes (at most 300 characters) with attribution. |
| ISO/IEC 42001 | Copyrighted: identifier and short clause title only (at most 120 characters), as NIST's crosswalk gives them. Never a quote (the schema refuses one). |

**The ISO identifiers are the FDIS's.** NIST's crosswalk maps to the ISO/IEC 42001 final draft (FDIS) and numbers its clauses `B.x.y.z`. Whether the published ISO/IEC 42001:2023 numbers them the same way was not checked (its text is paid), so nodes say `FDIS B.6.2.8`, not a published clause number.

**NIST's crosswalk is not a Library record yet.** Its provenance (URL, date read, SHA-256) is in `crosswalk.json`. Adding it to `data/seed/sources.json` would change the TIDE checker bundle (`lib/tide/provision-catalogue.ts` bundles the seed through `lib/sources/seed-basis.ts`), so every tracked repository's workflow pin would have to be refreshed; that is left for a change that touches the seed anyway (M12).

## Known limits

- **The biometric entry is indicated too widely.** `aia-biometric-emotion` (plan row 11) uses the `any-ai-system` tier with no screening answers, so `entryApplies` indicates it for any AI system where the AI Act applies and a role is indicated, even when the screening answers no to `p_emotion_work_edu`, `p_biometric_categorisation` and `t_emotion_biometric` and `hr_annex_iii_area` is not 1. The entry cites no provisions (all are under `notYetInCorpus`), so the reviewer cannot cite from it. Gating it on those answers (any of them yes, or `hr_annex_iii_area` = 1) is left for a later change after the owner's review.

## Tests

`tests/unit/signal-map.test.ts`:

- **Schema:** both files parse; about 25 uniquely named entries (26); an entry with no provision at all, a change naming a signal the entry does not list, a `screening-answers` tier with roles, a framework reference that is not a bare id, an entry that is not a draft view and an equivalence edge are refused.
- **Corpus:** every cited provision is a corpus chunk; every `notYetInCorpus` provision is on an existing Library record, parses as a reference (or is empty, naming the whole record), and is not in the corpus (else it must be cited); the entries of each §5.3 row, together, name every provision and OWASP id the row gives (an explicit table of the plan's rows in the test, so dropping any one fails).
- **Detector registry:** every category is declared by a registered detector; **every signal has a fictional fixture that the real detectors scan into a matching finding** (including the scan-level approval-call pass), and every fixture is used. A signal the scanner does not produce cannot enter the map.
- **Statuses:** the schemas refuse a stored status; known provisions show the status the seed's recorded checks give (Art. 10(1), 11(1), 72(3) Requires update; Art. 12(1) Unverified; Art. 50(1), Art. 26(1) and CJEU C-634/21's GDPR Art. 22(1) Verified; CRA Art. 12 and NYC LL144 Unverified); a sign-off recorded in a study database shows at once; non-AI-Act crosswalk nodes are Unverified.
- **Applies-if:** questions and answers exist in the screening; role, tier and answer evaluation (high-risk provider, deployer-only, interaction answer, GPAI answer); obligations outside the AI Act on their own answers (the rule-based credit engine meets GDPR Art. 22 and GDPR retention but not the AI Act retention entry; the credit entry on a credit decision only, not on an insurance-pricing or public-benefits system in Annex III area 5).
- **Crosswalk:** declared nodes only; the plan's relations and a draft-view flag on every edge; the three frameworks on their Library records; licence limits; every edge either a published crosswalk with a recorded hash or lab interpretation, checked by an agent.
- **View:** the committed `docs/SIGNAL_MAP_VIEW.md` equals a fresh render, and shows every entry, the draft-view label and the absence rule.

## Changing the map

1. Edit `data/signal-map/v1.json` or `data/frameworks/crosswalk.json`. Cite only corpus chunks; name anything else under `notYetInCorpus` on its Library record.
2. A new signal needs a fixture in `tests/unit/signal-map.test.ts` that the real detectors report.
3. Run `npm run signal-map:view`, then `npm test`.
4. When the corpus adds a provision an entry names under `notYetInCorpus`, move it to `provisions` (the test says which).
5. Bump `version` when an entry's meaning changes; M4 and M8 cite entry ids, so do not rename an id, add a new one.
