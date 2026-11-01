---
name: compliance-case-study
description: Create or work through a fictional AI compliance case study in the Compliance Lab (inventory, classification, obligations, controls, gap analysis, audit report). Use when the owner wants a new practice scenario or wants to work the Quillmere credit-scoring case end to end.
---

# Compliance case study

Role: **AI Compliance Analyst** (+ **AI Governance Consultant**).

Working the existing case (`/compliance/case-study`, system "QPD Engine (fictional)"):
1. Ask the owner to attempt the issue-spotting exercise in the app first. Then discuss it against the rubric; do not supply a model answer before they have written theirs.
2. Walk the system workspace tabs in order: Inventory → run the Wizard (`/compliance/wizard?system=<id>`) → Impact assessment → Obligations matrix → Controls → Gap analysis → Audit report (export Markdown).
3. For every obligation: cite the provision exactly, separate the text from the applicability rationale, and record open factual questions instead of assuming facts.

Creating a new case:
1. The organisation must be clearly fictional (mark it as such). Do not use real company names, real people or real client documents.
2. Write the scenario like `data/case-studies/fintech-credit-scoring/scenario.md`: facts, a flawed initial internal analysis, missing facts. Include deliberate gaps.
3. Register it in the app (Compliance Lab → add fictional organisation → register system). Seeded obligations must cite library sources; their basis can be VERIFIED only if the source is.
4. Never state or imply that the organisation is compliant, or that a checklist is a certification.
