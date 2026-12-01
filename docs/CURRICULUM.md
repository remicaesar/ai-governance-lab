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
| 2 | EU AI Act: Architecture, Scope, Roles, Risk Classification | Outline + source index, with 2 of 3 lessons written (2 quizzes, 9 questions each, 6 lesson exercises); lesson (c), risk classification, is still to come |
| 3 | Comparative AI Regulation: EU, UK, US, Türkiye | Outline + source index |
| 4 | AI Policy, Regulatory Economics, Institutional Design | Outline + source index |
| 5 | NIST AI RMF, ISO/IEC 42001, Risk Management | Outline + source index |
| 6 | Operational Compliance, Internal Policies, Evidence | Outline + source index |
| 7 | End-to-End AI Compliance Simulation | Outline + source index |
| 8 | Original Policy Research and Portfolio Project | Outline + source index |

Weeks 2–8 deliberately contain no pre-written deep content beyond the lessons listed below: lessons are written from verified primary sources when reached (see `docs/ROADMAP.md`).

## Week 1 lessons

1. **Anatomy of an AI system: models, data, thresholds and the legal definition** — model vs system; training vs inference; scores vs decisions; transformers, foundation models, fine-tuning, RAG, agents; lifecycle; AI Act Art. 3(1) element by element; roles per system (Art. 3(3), (4), (11)). Sources: AI Act, OECD definition, Commission definition guidelines (title/date verified), Vaswani et al. 2017, Lewis et al. 2020.
2. **How AI systems fail: error, bias, shift, hallucination, security and opacity** — base rates, thresholds, calibration; sources of bias and proxies; fairness impossibility results (Kleinberg et al. 2016; Chouldechova 2017); distribution shift; hallucination; security attacks; explainability; legal hooks in AI Act Arts. 4a (2026), 26, 86, GDPR Art. 22, CJEU C-203/22, CCD2 Art. 18(3).
3. **From ethics principles to accountable governance and binding law** — OECD and UNESCO instruments; principle / framework / guidance / law; EU, UK and US postures from primary documents; the 2026 Digital Omnibus as recalibration (dates, AI literacy, new prohibitions); organisational governance building blocks mapped to NIST AI RMF; Art. 27 FRIA.

## Week 2 lessons (so far)

Written from provisions recorded as VERIFIED in the library; `tests/unit/week2-lessons.test.ts` checks every provision they cite (provisions table, `[[src:…]]` body links, quiz `sourceRef`s) through `provisionBasis`.

1. **The AI Act's architecture, scope and territorial reach** — the thirteen chapters as a map; Art. 2(1) point by point with the nexus fact for each role; the market route (Art. 2(1)(a)) and the output route (Art. 2(1)(c)) and the interpretive questions the output route leaves open; entry into force, application (Art. 113 as amended by 2026/1744 Art. 1(40)) and transition (Art. 111, with the Art. 111(2) cut-off reading labelled as interpretation). Art. 2(2)-(12) and Art. 3(9)-(11) are not yet verified: the lesson lists them with their status and asks the learner to read them.
2. **Roles and value chains: who is the provider, and when does that change?** — the operator roles in Art. 2(1); provider and deployer definitions; Art. 16; the three Art. 25(1) triggers; substantial modification through Art. 25(1)(b) and Art. 43(4); the initial provider's cooperation and hand-over duty and the written-agreement duty as replaced by 2026/1744 Art. 1(12); Art. 99(4), point (da). Art. 3(5)-(8) and (23) are not yet verified and appear only with their status; Art. 25(2), 25(4) and 99(4), which are marked requires update on the AI Act record, have no row of their own and are cited only through the verified amendments (2026/1744 Art. 1(12) and 1(38)(b)).

A lesson's provisions table may list a provision that is not verified only with `unverifiedShown: true` in its front matter, and a paragraph replaced by a later act is cited on the amending provision rather than listed on the original record. Where a lesson body names a provision that is not verified without linking it (a chapter map, the provisions an application-date rule names, an Annex referred to in passing), the sentence says it is not verified in this library and does not state its content. The lesson page shows every provisions row's own status (`withProvisionBasis`), and badges each reading of legislation (source type `binding_legislation`, `implementing_delegated_measure` or `consolidated_text`, except executive orders) by the lowest status across the provisions its pinpoint names (`withReadingBasis`), so a reading that includes a replaced or unchecked paragraph of a verified statute never reads "Verified". Every other reading — papers, frameworks, guidance, standards, executive orders, or a pinpoint that names no provision ("Whole document", "Timeline") — keeps the record's status, because those sources have no provision-check workflow. The reason is shown as a tooltip.

## Connection to the Compliance Lab

The Week 1 assignment is the issue-spotting memo on the fictional Quillmere Credit case. The assignments of Weeks 2, 5, 6 and 7 are Quillmere exercises too (role and classification memo, framework-to-law crosswalk, gap analysis and remediation plan, draft audit report); each week's `assignment.exerciseRef` links to its exercise on `/compliance/cases/fintech-credit-scoring`. The other case packs (employment screening, agentic payments assistant, public-sector benefits) add exercises for Weeks 2, 3, 4, 6 and 7; they are listed on `/compliance/cases`.

## Adding content

1. Add sources to the library first (UNVERIFIED unless checked; see `SOURCE_POLICY.md`).
2. Write `data/curriculum/lessons/<slug>.md` with complete front matter; cite in the body with `[[src:<id>|label]]`.
3. Write `data/curriculum/quizzes/<quizId>.json`; every question needs a competency, a correct option id and an explanation, ideally a `sourceRef`.
4. Add the slug to the week's `lessons` array; change the week `status` to `full` only when it is complete.
5. Run `npm test` — content-integrity tests validate front matter, answer keys and cited sources.
