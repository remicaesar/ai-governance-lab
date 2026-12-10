# Curriculum

Source files: `data/curriculum/tracks.json`, `data/curriculum/weeks.json`, `data/curriculum/lessons/*.md`, `data/curriculum/quizzes/*.json`.

## Design

- **Long-term structure**: seven tracks (Foundations of AI; AI Law and Regulation; AI Public Policy; AI Governance; AI Compliance; Standards and Frameworks; Specialization) with the full topic lists from the project brief. Lessons attach to a track; tracks grow over years.
- **Entry sequence**: an eight-week intensive. Each week records objectives, topics, prerequisites, readings (library ids), practical exercises, an assignment, self-assessment criteria and an expected deliverable.
- **Lesson format** (front matter): prerequisites, learning objectives, competencies, primary and secondary readings, important legal provisions, diagnostic/Socratic questions, practical exercises, quiz id; body sections cover core concepts, technical background, policy debates and a summary. Notes, reading completion and completion status are stored per lesson in the database.
- **Assessment**: objective quizzes graded by a fixed answer key (method `answer-key-v1`: 1 point per exact match, unanswered = 0, no partial credit; every attempt stored with per-question results). Open-ended work uses rubrics for self-assessment and manual feedback from a named reviewer; it is never machine-graded.
- **Competencies**: LEGAL ANALYSIS, POLICY ANALYSIS, TECHNICAL UNDERSTANDING, GOVERNANCE DESIGN, OPERATIONAL COMPLIANCE, RESEARCH METHODOLOGY. Each quiz question is tagged with one; "assessed" competency uses the latest attempt per quiz; self-ratings are recorded separately and never merged.

## The eight weeks

| Week | Title | Status |
|---|---|---|
| 1 | AI Systems, Technical Fundamentals, Ethics, Governance | **Full**: 3 lessons, 3 quizzes (7 questions each), 6 lesson exercises, fintech case issue-spotting assignment with rubric |
| 2 | EU AI Act: Architecture, Scope, Roles, Risk Classification | **Full**: 3 lessons, 3 quizzes (9 questions each), 9 lesson exercises, two Quillmere case exercises with rubrics (2a, classification with the wizard; 2b, the role and classification memo, which is the week's assignment) |
| 3 | Comparative AI Regulation: EU, UK, US, Türkiye | Outline + source index |
| 4 | AI Policy, Regulatory Economics, Institutional Design | Outline + source index (revised 2026-12-10): lessons 4.0 (conditional), 4.1-4.3 planned |
| 5 | Frameworks and Standards: NIST AI RMF, ISO/IEC Management Systems, Harmonised Standards and Risk Assessment | Outline + source index (revised 2026-12-10): lessons 5.1-5.3 planned |
| 6 | Governing the Lifecycle: Provisions to Controls, Data and Testing, Vendors, Incidents | Outline + source index (revised 2026-12-10): lessons 6.1-6.4 planned |
| 7 | End-to-End AI Compliance Simulation | Outline + source index (revised 2026-12-10): lessons 7.1-7.3 planned, 7.3 a simulation |
| 8 | Capstone: Original Research and Portfolio | Outline + source index (revised 2026-12-10): lessons 8.1-8.2 and six capstone gates planned |

Weeks 3–8 deliberately contain no pre-written deep content: lessons are written from verified primary sources when reached (see `docs/ROADMAP.md`).

## The Weeks 4–8 plan (adopted 2026-12-10)

On 2026-12-10 the owner adopted the Week 4–8 plan of the curriculum benchmark against the IAPP AIGP Body of Knowledge v2.1 and seven leading programmes (option (a): adopt in full). The benchmark found three gaps: governing AI development (data governance, testing, documentation, release, red teaming, disclosures) was the largest; AI Act teaching stopped at classification and did not reach the provider, GPAI, post-market and enforcement requirements; and existing law applied to AI (GDPR beyond Arts. 22 and 35, copyright and training data, consumer protection, non-discrimination, product liability) was thin. `data/curriculum/weeks.json` carries the revised outlines; each week's `topics` list its planned lessons and its AIGP BoK coverage target.

- **Week 4** keeps its title. It adds the AI Act's enforcement architecture (Lesson 4.2) and a markets, openness and compute lesson (4.3), and a conditional Lesson 4.0 on law already in force (data protection, non-discrimination, consumer protection, product liability, copyright and training data), written only if Week 3 does not cover it. The assignment links the Velderhaven policy brief (`public-benefits-eligibility/policy-brief`).
- **Week 5** is retitled and adds ISO/IEC 22989 and 42005, harmonised standards and the presumption of conformity (Implementing Decision (EU) 2026/2274, EN 18286:2026), the NIST AI RMF Playbook and a risk-assessment method lesson (5.3). The assignment stays `framework-crosswalk-5`.
- **Week 6** is retitled and grows to four lessons: provisions to controls (Chapter III, Section 2, Art. 17 and Art. 26), data, testing and release (with an evaluation-design lab), procurement and vendor terms, and monitoring, incidents, communication and deactivation. The assignment stays `gap-remediation-6`; Tidewren `agent-controls` is the second exercise.
- **Week 7** becomes a simulation: a FRIA–DPIA lesson, an audit-methodology lesson and a week of governance at Quillmere with five injects, Claude playing the roles in conversation (each turn labelled as role-play) while the learner keeps a decision log saved as written work. The assignment stays `audit-report-7`; the Velderhaven FRIA (`public-benefits-eligibility/fria`) is the transfer exercise, named in the week's exercises because an assignment links one case exercise only. A cumulative checkpoint quiz over Weeks 1–6 is planned; a quiz must belong to a lesson, so it needs a short checkpoint lesson.
- **Week 8** becomes a supervised capstone: a research-methods lesson, a literature-map lesson, six gates in the Research Studio (proposal, literature map, outline, draft, review with at least one named human reviewer, revision and an oral-defence simulation) and a portfolio self-audit.

Writing order: Week 6, then 5, 4, 7 and 8. Weeks 5–7 rest on AI Act Arts. 9–15, 19, 53, 72–73 and Annex IV, which were agent proposals awaiting the owner's sign-off when the plan was adopted; until a provision is verified a lesson names it with the "not yet verified in the library" note, as Week 2 does. The library additions the plan needs were made on 2026-12-10 as agent-read UNVERIFIED records (GDPR Arts. 33–34; Directives 2019/790, 2005/29/EC, 2000/43/EC, 2004/113/EC; Implementing Decision 2026/2274 re-read; NIST AI RMF Playbook; OECD classification framework; ISO/IEC 22989, 42005, 42006 and EN 18286 as metadata; IAPP AIGP BoK v2.1; four Turing workbooks; model cards, datasheets, open problems in technical AI governance and two audit papers; Turkish Law 4054 and the KVKK transfer regulation). Each becomes citable as law or fact only after the owner signs it off.

## AIGP BoK coverage target

The IAPP AIGP Body of Knowledge v2.1 (library record `iapp-aigp-bok-v2-1`) is a coverage target, not exam preparation. Lessons cite its domain and competency codes only; its performance indicators are IAPP copyright and are not reproduced. The plan's intended coverage, by competency code:

| BoK competency | Where the Academy covers it |
|---|---|
| I.A | Week 1 (written) |
| I.B | Week 1 Lesson 3 (written); Week 6 Lesson 6.1 (operating models, AI-literacy plan); Week 7 Lesson 7.3 (simulation roles) |
| I.C | Week 6 Lessons 6.1 and 6.3 (lifecycle policies, existing policies, third-party risk) |
| II.A | Week 1 Lesson 2 (GDPR Art. 22, written); Week 3 or Week 4 Lesson 4.0; Week 6 Lessons 6.2–6.4; Week 7 Lesson 7.1 |
| II.B | Week 3 or Week 4 Lesson 4.0 (non-discrimination, consumer protection, product liability, copyright) |
| II.C | Week 2 (written: classification and roles); Week 4 Lessons 4.2–4.3 (enforcement, GPAI); Week 6 Lesson 6.1 (requirements by role) |
| II.D | Week 1 Lesson 3 (NIST functions, written); Week 5 |
| III.A | Week 5 Lesson 5.3; Week 6 Lesson 6.2; Week 7 Lesson 7.1 |
| III.B | Week 6 Lesson 6.2 |
| III.C | Week 6 Lessons 6.2 and 6.4; Week 7 Lessons 7.2–7.3 |
| IV.A | Week 4 Lesson 4.3; Week 6 Lesson 6.3 |
| IV.B | Week 2 Lesson 2 (written: in-house provider and deployer); Week 6 Lesson 6.3; Week 7 Lesson 7.1 |
| IV.C | Week 6 Lesson 6.4; Week 7 Lessons 7.2–7.3 |

There is no per-lesson BoK field in the content schema; adding one (for an "AIGP coverage" view) is an app change listed in `docs/ROADMAP.md`. Until then this table and each week's coverage topic are the reference.

## Week 1 lessons

1. **Anatomy of an AI system: models, data, thresholds and the legal definition** — model vs system; training vs inference; scores vs decisions; transformers, foundation models, fine-tuning, RAG, agents; lifecycle; AI Act Art. 3(1) element by element; roles per system (Art. 3(3), (4), (11)). Sources: AI Act, OECD definition, Commission definition guidelines (title/date verified), Vaswani et al. 2017, Lewis et al. 2020.
2. **How AI systems fail: error, bias, shift, hallucination, security and opacity** — base rates, thresholds, calibration; sources of bias and proxies; fairness impossibility results (Kleinberg et al. 2016; Chouldechova 2017); distribution shift; hallucination; security attacks; explainability; legal hooks in AI Act Arts. 4a (2026), 26, 86, GDPR Art. 22, CJEU C-203/22, CCD2 Art. 18(3).
3. **From ethics principles to accountable governance and binding law** — OECD and UNESCO instruments; principle / framework / guidance / law; EU, UK and US postures from primary documents; the 2026 Digital Omnibus as recalibration (dates, AI literacy, new prohibitions); organisational governance building blocks mapped to NIST AI RMF; Art. 27 FRIA.

## Week 2 lessons

Written from provisions recorded as VERIFIED in the library; `tests/unit/week2-lessons.test.ts` checks every provision they cite (provisions table, `[[src:…]]` body links, quiz `sourceRef`s) and every provision their readings name through `provisionBasis`; the only exemption is a provisions row flagged `unverifiedShown: true`, which must not resolve VERIFIED. On 2026-12-10 an agent (`aigl-edu-week2-verify`, counsel to re-check) checked the provisions the lessons used to name as "not yet verified" against the Official Journal texts (CELEX 32024R1689, 32026R1744) and the consolidated text 02024R1689-20260727, and the lessons now teach them from the text; none of the three lessons has a flagged row.

1. **The AI Act's architecture, scope and territorial reach** — the thirteen chapters as a map; Art. 2(1) point by point with the nexus fact for each role, and the market definitions in Art. 3(9)-(11); the rest of Art. 2 sorted into partial application (Art. 2(2) as replaced by 2026/1744 Art. 1(2); the new Art. 2(13), Art. 1(3)), exclusions (Art. 2(3), (4), (6), (8), (10), (12)) and savings (Art. 2(5), (7) as replaced, (9), (11)); the market route (Art. 2(1)(a)) and the output route (Art. 2(1)(c)) and the interpretive questions the output route leaves open; the authorised representative (Art. 3(5)); entry into force, application (Art. 113 as amended by 2026/1744 Art. 1(40)) and transition (Art. 111, with the Art. 111(2) cut-off reading labelled as interpretation). Quiz: 13 questions.
2. **Roles and value chains: who is the provider, and when does that change?** — the operator roles and their definitions (Art. 3(3)-(8)); Art. 16; the three Art. 25(1) triggers; substantial modification (Art. 3(23), Art. 25(1)(b), Art. 43(4)); the initial provider's cooperation and hand-over duty and the written-agreement duty as replaced by 2026/1744 Art. 1(12), cited on the amending act and the consolidated Art. 25(2) and (4); Art. 99(4), point (da), and its fine tier on the consolidated Art. 99(4). The original Art. 25(2), 25(4) and 99(4) stay REQUIRES UPDATE on the AI Act record and are not cited there. Quiz: 12 questions.
3. **Risk classification: prohibited practices, high-risk systems, transparency and general-purpose AI** — the regimes as separate screens that can apply to one system at once; all eight original Art. 5(1) prohibitions, the new Art. 5(1)(ba)-(bb) (2026/1744 Art. 1(7), from 2 December 2026) and the Art. 99(3) fine tier; the product route (Art. 6(1), Annex I as amended on the consolidated record, Art. 6(1a)-(1c) through 2026/1744 Art. 1(8), machinery moved to Section B by Art. 1(41)) and the use-case route (Art. 6(2), Annex III points 4 and 5(b), with the fraud-detection carve-out read by purpose, labelled interpretation); the Art. 6(3) derogation (with Art. 3(52), which borrows the GDPR definition of profiling), the Art. 6(4) documentation, the Art. 49(2) registration as simplified by 2026/1744 Art. 1(42) and Annex VIII as amended, Art. 80 and the Art. 6(5) guidelines; Art. 50(1)-(6), Art. 50(7) through 2026/1744 Art. 1(20), and the Art. 111(4) deadline of 2 December 2026; Chapter V (Art. 3(63), Arts. 51-52, 54-55, Art. 56 with paragraph 6 through 2026/1744 Art. 1(21)); a screening order that the wizard follows. Still named only in the text with the "not yet verified in the library" note: Art. 53 (its corpus v1 check is an agent proposal awaiting the owner's sign-off) and Article 4, point (4), of the GDPR, which Art. 3(52) points to. Exercise 2 sends the learner to the Quillmere case's Exercise 2a. Quiz: 14 questions.

For legislation (binding legislation other than executive orders, implementing and delegated measures, consolidated texts) the lesson page badges each reading and provisions row by the cited provisions' own recorded checks (`citationBadges` in `lib/services/provisions.ts`): a provision with no recorded check shows Unverified, a check marked requires update shows Requires update, and the badge never exceeds the source record's status. A reading of legislation whose pinpoint names no provision keeps the record's badge. Judgments, papers, frameworks, guidance and executive orders keep the record's badge. A lesson states as law only provisions that are verified; a paragraph replaced by a later act is cited on the amending provision rather than on the original record. A provision that is not verified is named in the lesson text with a "not yet verified in the library" note, and its content is not stated; it may also be listed as a provisions row flagged `unverifiedShown: true`, where it shows its own status badge (the Week 2 tests fail if a flagged row becomes verified, so the flag is removed then).

## Connection to the Compliance Lab

The Week 1 assignment is the issue-spotting memo on the fictional Quillmere Credit case. The assignments of Weeks 2, 5, 6 and 7 are Quillmere exercises too (role and classification memo, framework-to-law crosswalk, gap analysis and remediation plan, draft audit report); each week's `assignment.exerciseRef` links to its exercise on `/compliance/cases/fintech-credit-scoring`. Week 2 also has Exercise 2a (`wizard-classification-2a`), linked from lesson (c): the learner screens QPD Engine, QFS Fraud Screen and Quillmere Help Assistant in the wizard and classifies each; its rubric is a marking guide with the expected outcome and provision basis per system, partial-credit bands (4, 2-3, 0-1 points), a common-mistakes deduction list and a sources-and-labelling criterion. The rubric is shown on the case page, so the exercise asks for a draft before reading it. The other case packs (employment screening, agentic payments assistant, public-sector benefits) add exercises for Weeks 2, 3, 4, 6 and 7; they are listed on `/compliance/cases`. The Week 4 assignment links the Velderhaven policy brief (`public-benefits-eligibility/policy-brief`), and Week 7 names the Velderhaven FRIA as its transfer exercise.

## Adding content

1. Add sources to the library first (UNVERIFIED unless checked; see `SOURCE_POLICY.md`).
2. Write `data/curriculum/lessons/<slug>.md` with complete front matter; cite in the body with `[[src:<id>|label]]`.
3. Write `data/curriculum/quizzes/<quizId>.json`; every question needs a competency, a correct option id and an explanation, ideally a `sourceRef`.
4. Add the slug to the week's `lessons` array; change the week `status` to `full` only when it is complete.
5. Run `npm test` — content-integrity tests validate front matter, answer keys and cited sources.
