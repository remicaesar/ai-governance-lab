---
name: compliance-case-study
description: Create or work through a fictional AI compliance case study in the Compliance Lab (inventory, classification, obligations, controls, gap analysis, audit report). Use when the owner wants a new practice scenario or wants to work the Quillmere credit-scoring case end to end.
---

# Compliance case study

Role: **AI Compliance Analyst** (+ **AI Governance Consultant**).

Working an existing case (listed on `/compliance/cases`; the Quillmere case is `/compliance/cases/fintech-credit-scoring`, system "QPD Engine (fictional)"):
1. Ask the owner to attempt the issue-spotting exercise in the app first. Then discuss it against the rubric; do not supply a model answer before they have written theirs.
2. Walk the system workspace tabs in order: Inventory → run the Wizard (`/compliance/wizard?system=<id>`) → Impact assessment → Obligations matrix → Controls → Gap analysis → Audit report (export Markdown).
3. For every obligation: cite the provision exactly, separate the text from the applicability rationale, and record open factual questions instead of assuming facts.

Creating a new case:
1. The organisation must be clearly fictional: names of organisations and systems end in "(fictional)". Do not use real company names, real people or real client documents, and nothing derived from a real engagement.
2. Add a pack folder `data/case-studies/<id>/` with `scenario.md`, `case.json` and `exercises.json`, following an existing pack and the format in `data/README.md`: facts, a flawed initial internal analysis, missing facts, seeded records with deliberate gaps, exercises with rubrics.
3. Seeded obligations must cite library sources; their basis can be VERIFIED only where the cited provision is verified in the library. Instruments not in the library are pointers in the scenario text, marked unverified, never citations.
4. Run `npm test` (the pack tests validate it) and check the case page. Never state or imply that the organisation is compliant, or that a checklist is a certification.
