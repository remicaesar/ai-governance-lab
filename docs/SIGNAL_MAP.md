# Obligation-to-signal map and crosswalk

The obligation-to-signal map links legal provisions to the code and configuration signals the repository scanner reports. It is the bridge between the corpus (`docs/CORPUS.md`) and the detectors (`docs/REPO_ASSESSMENT.md`). Map v1 and the crosswalk scaffold are milestone M7 of the detection research plan (§5.3, §5.4; decisions D1–D10 option (a)), drafted on 3 December 2026. Milestone M12 (4 December 2026, map version 1.1.0) moved the GDPR and CRA provisions into the cited lists once corpus v2 held them, filled the OWASP, MITRE ATLAS and NIST arrays with ids checked against the publishers' lists, and extended the crosswalk.

**Read the entries in the generated view: [`docs/SIGNAL_MAP_VIEW.md`](SIGNAL_MAP_VIEW.md).** This page explains what the map is, what it is not, and how it is kept honest.

## What it is, and what it is not

- **A draft view of lab interpretation.** Every entry is the lab's reading of the provisions for one purpose: which repository evidence is worth looking at. It is not legal advice, not a classification, and not a statement that any system complies or does not comply. It waits for the owner's review.
- **Absence proves nothing.** This is written once for the map and again in every entry (`absenceDoesNotProve`). The scanner reads names and literal text; controls can live in infrastructure, other repositories, vendor services or procedures it never sees.
- **A signal never sets a status.** A matching finding is evidence to look at. Nothing in the map changes an obligation's status, a screening answer or a finding's significance.
- **No significance and no reviewer change.** The map is input for M4 (significance v2, whose rule labels cite entry ids: `SIGNIFICANCE_RULES` in `lib/repo-scan/diff.ts`, a test holding every cited id to this map) and M8 (the grounded reviewer, which will select chunks through it). The map itself sets no level. `changesToRate` records the pull-request changes the plan names as worth rating, without a level.

## Files

| File | What |
|---|---|
| `data/signal-map/v1.json` | The map: 26 entries for the 25 rows of the plan's §5.3 table (row 21, retention, is split into an AI Act entry and a GDPR and Colorado entry). Edited by hand. |
| `data/frameworks/crosswalk.json` | The crosswalk: AI Act and CRA (corpus chunks) ↔ NIST AI RMF 1.0 ↔ ISO/IEC 42001 ↔ OWASP Top 10 (LLM 2025, agentic 2026) ↔ MITRE ATLAS 2026.11, ids only. Edited by hand. |
| `data/frameworks/framework-ids.json` | (M12) The framework id lists, as read from each publisher on 2026-12-04: OWASP LLM Top 10 2025 and 2026, OWASP Agentic Top 10 2026, MITRE ATLAS 2026.11 (16 tactics, 235 techniques, 44 mitigations), NIST AI RMF 1.0 Core (72 subcategories); ids and short titles, licence and attribution per list. |
| `lib/signal-map/frameworks.ts` | (M12) Loads and validates the id lists; `frameworkEntry(id)` finds an id's list and title. |
| `lib/signal-map/schema.ts` | Zod schemas for both files (`aigl-signal-map/1`, `aigl-crosswalk/1`). |
| `lib/signal-map/index.ts` | Loads and validates them; `signalMatches`, `entryApplies`, and the statuses (`signalMapWithStatus`, `crosswalkWithStatus`). |
| `lib/services/signal-map.ts` | The map's statuses from a study database (`signalMapWithStatusFromDb`). |
| `lib/signal-map/view.ts`, `scripts/signal-map-view.ts` | The generated view. `npm run signal-map:view` writes `docs/SIGNAL_MAP_VIEW.md`; `-- --check` compares instead. |

## An entry

| Field | Meaning |
|---|---|
| `id`, `title`, `planRow` | A stable id (M4's significance labels cite it) and the §5.3 row it comes from. |
| `obligation` | The obligation in one sentence (interpretation). |
| `provisions` | The provisions the entry **cites**: corpus chunk ids only (`eu-ai-act-2024-1689#Art. 12(1)`). |
| `notYetInCorpus` | Provisions the obligation rests on that the corpus does not hold yet, named on their Library record (`eu-ai-act-2024-1689`, `Art. 26(6)`). **Never cited.** An empty reference names the whole record, for a record that names no provision (NYC LL144's guidance page). An entry with no `provisions` is shown as "not citable" until the corpus adds them (M12 and later). |
| `appliesIf` | Screening facts: a tier, screening answers (all must hold, or any one with `answersMatch: "any"`) and a note on what the screening cannot tell. The AI Act tiers (`high-risk` from the high-risk indication together with the applicability indication, since the screening rates the high-risk route even for a system outside the AI Act; `gpai-model` from the answer to `g_is_gpai_model` together with the AI Act's reach (the EU-nexus indication and no Art. 2 exclusion; not the applicability indication, which also needs an AI system, and a general-purpose AI model need not be one), `any-ai-system` from the applicability indication) also take roles (any of `provider`, `deployer`, from the saved screening's role indications). The `screening-answers` tier reads the answers alone, with no role: it is for obligations outside the AI Act (the GDPR, Colorado, CCD2, ECOA and NYC LL144 entries: rows 12, 13, 19, 20 and the GDPR and Colorado half of row 21), which do not depend on the AI Act applying. |
| `signals` | Finding category and subject pattern: exact (`audit-log`), by prefix (`tracing:*`) or any subject of the category (`*`). |
| `detectorGaps`, `noCodeSignal` | What the plan names that no detector reports yet; or why there is no code signal at all (AI literacy). An entry without signals must say one or the other. |
| `presenceMeans`, `absenceDoesNotProve` | What a matching finding suggests and does not establish; what a scan without one does not prove. |
| `evidence` | What a reviewer would ask to see. |
| `changesToRate` | Pull-request changes worth rating (`removed`, `added`, `changed`, naming the entry's own signals as `category|subject`). No significance. |
| `interpretation` | The lab's reading of the cited text, starting "Interpretation:". Quotes come from the corpus text. |
| `owasp`, `atlas`, `nist` | Security and risk framework references, **ids only** (D9(a): no text), each held by a test to `data/frameworks/framework-ids.json`: OWASP `LLM01:2025` (the edition is part of the id, as OWASP writes it: the 2026 list renumbers the items, so `LLM06:2025` Excessive Agency is `LLM03:2026` and `LLM06:2026` is Unbounded Consumption; a bare `LLM06` is refused) and `ASI01`, MITRE ATLAS `AML.T0051` or `AML.M0024`, NIST AI RMF `MEASURE 2.4`. Their lists are Library records (UNVERIFIED) but they are frameworks, not law: never cited as a provision. Which ids an entry carries is lab interpretation, like the rest of the entry. |
| `draftView` | Always `true`: every entry is a draft view. |

`entryApplies(entry, screeningResult, answers)` returns a screening indication (`indicated`, `not_indicated_on_answers`, `undetermined`): the answers (every one, or any one), and for an AI Act tier also any role and the tier. A missing or unknown answer is undetermined, never a no; a question the screening does not ask on the answers given (a US question without a US nexus) cannot hold. The credit entry needs a credit decision (`s_consumer_credit` or `us_credit_decisions`): Annex III area 5 alone is not enough, since it also covers public benefits, insurance pricing and emergency-call triage. So a rule-based credit engine screened as not an AI system, with personal data and solely automated decisions, still meets the GDPR Art. 22 entry (tested).

## Which provisions the map cites

**Only corpus provisions.** Corpus v1 holds AI Act Arts. 4a, 9–15, 19, 53, 72, 73 and Annex IV; corpus v2 adds the GDPR (Arts. 4-6, 9, 13-15, 22, 25, 28, 30, 32, 35, 44-49), CRA (Arts. 3, 12, 14, 71, Annex I) and PLD (Arts. 2, 4, 7-10). Since M12, 19 of the 26 entries cite provisions. The GDPR entries now cite GDPR Art. 22(1)-(4) (automated decisions), Art. 28(1), (3), 44, 45(1), 46(1), 47(1), 48 and 49(1) (personal data to providers) and Art. 5(1)(e) and 5(2) (retention); the robustness entry cites CRA Art. 12(1) and the third-party-components entry CRA Annex I Part II(1). The other 7 (Art. 50 transparency and marking, prohibited biometric practices, Annex III credit and employment, Art. 26 deployer duties, AI literacy) still name their provisions under `notYetInCorpus` and cite nothing. Colorado SB26-189 stays under `notYetInCorpus` in three entries: its official PDFs give no verbatim machine reading (`docs/CORPUS.md`). Every provision a §5.3 row names and the corpus lacks is named under `notYetInCorpus`, including those on other instruments: CCD2 Art. 18, ECOA Sec. 1691(a) and (d)(2), Regulation B Sec. 1002.9, Colorado SB26-189, NYC LL144 (the whole record), CJEU C-634/21 (its reading of GDPR Art. 22(1)) (a test holds each entry to its row). The entries the plan ties to the security anchors (robustness, prompt injection, excessive agency, supply chain) cite the AI Act provisions the lab reads them under (Art. 15(5), Art. 14(4)(d)-(e), Annex IV point 2(a)).

**Framework ids (M12).** The plan's OWASP ids (rows 5, 22-24) are kept, now as `LLMnn:2025`. M12 added, as lab interpretation: NIST subcategories on 10 entries (for example `MEASURE 2.4` and `MANAGE 4.1` for post-market monitoring, `MAP 3.5` and `MANAGE 2.4` for override and stop, `MEASURE 2.7` for robustness, `MANAGE 3.2` for pre-trained models); ATLAS ids on 10 entries (techniques such as `AML.T0051` LLM Prompt Injection, `AML.T0043` Craft Adversarial Data, `AML.T0010` Supply Chain Compromise; mitigations such as `AML.M0024` AI Telemetry Logging and Monitoring, `AML.M0029` Human In-the-Loop for AI Agent Actions, `AML.M0023` Maintain an AI Bill of Materials); and `LLM03:2025` (third-party components) and `LLM02:2025` (personal data to providers). The view prints each id with its title.

## Statuses: read live, never stored

Neither file stores a status: the strict schemas refuse a `status` field on the file, an entry, a named provision, a node and an edge (tested). Every status is derived when the map is used, with `deriveProvisionBasis`, the rule an obligation's cited provision uses:

- pure, from the reference data (`signalMapWithStatus()`, as the corpus and TIDE's catalogue read it);
- from a study database (`signalMapWithStatusFromDb(db)`), so a sign-off recorded in the app shows at once.

On 3 December 2026 every cited corpus provision was Unverified or Requires update (the corpus v1 checks awaited the owner's sign-off). Since the agent re-check of 10 December 2026 (`docs/CORPUS.md`, "What the Library records") the cited AI Act provisions show **Verified**, except the paragraphs 2026/1744 replaced (Requires update) and Art. 4a (Unverified); Art. 53 and Annex IV followed the same day (a further agent check, counsel to re-check). Since M12 the cited GDPR Art. 22(1)-(4) show **Verified**, from the GDPR record's check of 2026-11-01 (a build-session machine check, not the owner's); the other cited GDPR and CRA provisions are Unverified agent proposals. Some `notYetInCorpus` provisions are Verified in the Library (for example AI Act Art. 26(1),(2),(6), Art. 50(1)-(2), Annex III, ECOA Sec. 1691(a), CJEU C-634/21 on GDPR Art. 22(1)); that is the Library's status for the record's own checks, shown as such, and does not make the entry citable. A whole-record pointer (NYC LL144) shows as Unverified.

The generated view shows the reference data's statuses at generation. A test regenerates it and compares, so a seed change that moves a status fails the test until `npm run signal-map:view` is run.

## The crosswalk

Structure, plus 24 worked edges (13 from M7, 11 from M12):

- **Nodes** are identifiers on Library records: AI Act corpus chunks (`eu-ai-act-2024-1689`), CRA corpus chunks (`eu-cra-2024-2847`, M12), NIST AI RMF 1.0 subcategories (`nist-ai-rmf-1-0`), ISO/IEC 42001 clauses (`iso-iec-42001-2023`), OWASP items (`owasp-llm-top10-2025`, `owasp-agentic-top10-2026`, M12) and MITRE ATLAS techniques and mitigations (`mitre-atlas-2026-11`, M12), each with the title its list gives. A test holds every OWASP, ATLAS and NIST node to `framework-ids.json` and every AI Act and CRA node to the corpus. Their status is the record's, read live: the NIST subcategories are not among that record's checks (it is verified for Part 1 §3 and the four Core functions only) and ISO/IEC 42001 is an Unverified metadata-only record, so every non-AI-Act node is Unverified.
- **Edges** are `{from, to, relation, note, draftView: true}` as the plan's §5.4 sets out, with two optional extra fields, `basis` and `check`, that every edge here records.
- **Relations** are `addresses`, `partially addresses` (doing `from` goes towards `to`) and `related`. **Never equivalence** (plan §5.4); the schema has no such relation.
- **The one statutory link.** CRA Art. 12(1) → AI Act Art. 15(5) is drawn as `partially addresses`, with the CRA's words in the note: a product within both regimes that meets the CRA's essential requirements is "deemed to comply" with the AI Act's Art. 15 cybersecurity requirements. It is a presumption for those products, covering cybersecurity only, not an equivalence (tested). Its basis is `statutory`, not lab interpretation: the link is the law's own.
- **M12 edges** (lab interpretation): OWASP `LLM01:2025` and ATLAS `AML.T0043` and `AML.T0020` to AI Act Art. 15(5); ATLAS `AML.T0051` to `LLM01:2025`; ATLAS `AML.M0029` and `LLM06:2025` to Art. 14(4)(d); ATLAS `AML.M0024` to Art. 12(1); ATLAS `AML.M0023`, `LLM03:2025` and `ASI04` to CRA Annex I Part II(1). Each quote in a note was checked against the chunk's text.
- **Basis** is one of three kinds: `published-crosswalk` (a document recorded under `publishedCrosswalks`, with a locator), `statutory` (a link the law itself makes: `chunk` names the corpus chunk and `quote` gives its words, which a test finds verbatim, whitespace-normalised, in that chunk's text) and `lab-interpretation`. The CRA Art. 12(1) edge is the only `statutory` one; the other M12 edges are lab interpretation. Seven edges between NIST and the AI Act are lab interpretation: the agent read each subcategory in the AI RMF 1.0 PDF (nvlpubs.nist.gov) and each provision in the corpus. Six edges between NIST and ISO repeat **NIST's published crosswalk** ("NIST AI RMF to ISO/IEC FDIS 42001 AI Management system Crosswalk", airc.nist.gov, read 3 December 2026, SHA-256 recorded in the file). There are no direct AI Act ↔ ISO edges, because no ISO text was read.
- **Each edge records its check** (`check.by` is the agent, "counsel to re-check"): an agent proposal, never a verification.

### Licences (D9(a))

| Framework | Handling |
|---|---|
| AI Act | Open. Nodes are corpus chunks; no text is repeated in the crosswalk. |
| NIST AI RMF | US government work (open; inferred, NIST's terms page not re-checked). Short quotes (at most 300 characters) with attribution. |
| ISO/IEC 42001 | Copyrighted: identifier and short clause title only (at most 120 characters), as NIST's crosswalk gives them. Never a quote (the schema refuses one). |
| CRA | Open, as the AI Act. Nodes are corpus chunks. |
| OWASP Top 10 (LLM 2025 and 2026, Agentic 2026) | CC BY-SA 4.0 (the site footer and the agentic PDF's licence page, read 2026-12-04): ids and titles only, with attribution; no text adapted (D9(a)). The schema refuses a quote. |
| MITRE ATLAS 2026.11 | Apache-2.0 (Copyright 2021-2026 MITRE): ids and names, with the notice; descriptions not copied. |
| NIST AI RMF (re-checked M12) | NIST's copyright page: "Works authored by NIST employees are not subject to Copyright protection within the United States; foreign rights are reserved." |

**The ISO identifiers are the FDIS's.** NIST's crosswalk maps to the ISO/IEC 42001 final draft (FDIS) and numbers its clauses `B.x.y.z`. Whether the published ISO/IEC 42001:2023 numbers them the same way was not checked (its text is paid), so nodes say `FDIS B.6.2.8`, not a published clause number.

**NIST's crosswalk is not a Library record yet.** Its provenance (URL, date read, SHA-256) is in `crosswalk.json`. M12 changes the seed (and so the checker bundle) anyway but did not add it: the document was read by the M7 agent, and a record should rest on a reading of its own. It is a small follow-up.

## Tests

`tests/unit/signal-map.test.ts`:

- **Schema:** both files parse; about 25 uniquely named entries (26); an entry with no provision at all, a change naming a signal the entry does not list, a `screening-answers` tier with roles, a framework reference that is not a bare id, an entry that is not a draft view and an equivalence edge are refused.
- **Corpus:** every cited provision is a corpus chunk; every `notYetInCorpus` provision is on an existing Library record, parses as a reference (or is empty, naming the whole record), and is not in the corpus (else it must be cited); the entries of each §5.3 row, together, name every provision and OWASP id the row gives (an explicit table of the plan's rows in the test, so dropping any one fails).
- **Detector registry:** every category is declared by a registered detector; **every signal has a fictional fixture that the real detectors scan into a matching finding** (including the scan-level approval-call and, since M11a, gate-path passes, and since M11b the data-flow and model-call logging passes; the Art. 14 and excessive-agency entries list `gated-path:*` and `ungated-path:*`, the GDPR providers entry `personal-data-to-provider:*`, the Art. 12 logging entry `model-call-logged:*` and `model-call-unlogged:*`), and every fixture is used. A signal the scanner does not produce cannot enter the map.
- **Statuses:** the schemas refuse a stored status; known provisions show the status the seed's recorded checks give (Art. 10(1), 11(1), 72(3) Requires update; Art. 12(1) Verified since 2026-12-10; Art. 50(1), Art. 26(1) and CJEU C-634/21's GDPR Art. 22(1) Verified; CRA Art. 12 and NYC LL144 Unverified); a sign-off recorded in a study database shows at once; non-AI-Act crosswalk nodes are Unverified.
- **Applies-if:** questions and answers exist in the screening; role, tier and answer evaluation (high-risk provider, deployer-only, interaction answer, GPAI answer within the AI Act's reach, through the real `screen()`: no EU nexus or an Art. 2 exclusion means not indicated); obligations outside the AI Act on their own answers (the rule-based credit engine meets GDPR Art. 22 and GDPR retention but not the AI Act retention entry; the credit entry on a credit decision only, not on an insurance-pricing or public-benefits system in Annex III area 5; the biometric entry only on a biometric answer or Annex III area 1, not on an in-scope AI credit scorer).
- **Crosswalk:** declared nodes only; the plan's relations and a draft-view flag on every edge; the seven frameworks on their Library records, OWASP, ATLAS and NIST nodes in the id lists with their titles, AI Act and CRA nodes in the corpus; the CRA's "deemed to comply" edge drawn as a partial link; licence limits; every edge either a published crosswalk with a recorded hash or lab interpretation, checked by an agent.
- **View:** the committed `docs/SIGNAL_MAP_VIEW.md` equals a fresh render, and shows every entry, the draft-view label and the absence rule.
- **Framework ids (M12):** each list's counts as read (10 items per OWASP list, ATLAS 16/235/44, NIST 72), its Library record, licence and attribution; OWASP titles short; the 2025 and 2026 LLM lists telling `LLM06` apart; every id the map uses in a list; LLM ids from the 2025 list; NIST and ATLAS arrays filled.

## Changing the map

1. Edit `data/signal-map/v1.json` or `data/frameworks/crosswalk.json`. Cite only corpus chunks; name anything else under `notYetInCorpus` on its Library record.
2. A new signal needs a fixture in `tests/unit/signal-map.test.ts` that the real detectors report.
3. Run `npm run signal-map:view`, then `npm test`.
4. When the corpus adds a provision an entry names under `notYetInCorpus`, move it to `provisions` (the test says which).
5. Bump `version` when an entry's meaning changes; M4 and M8 cite entry ids, so do not rename an id, add a new one.
