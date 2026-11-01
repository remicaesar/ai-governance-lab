---
name: comparative-regulation-research
description: Comparative research across the EU, UK, US and Türkiye (and international instruments) for one regulatory dimension. Use when the owner asks how jurisdictions compare on scope, risk classification, obligations, transparency, enforcement, rights, competition or timelines, or wants to fill a cell of the comparison matrix.
---

# Comparative regulation research

Role: **AI Public Policy Researcher**.

1. Fix the question: one dimension (see `lib/models/taxonomy.ts` COMPARISON_DIMENSIONS), the jurisdictions, and the "as of" date.
2. Read the current matrix at `/policy/matrix`. Empty cells mean "not recorded", not "no rules".
3. For each jurisdiction, find primary sources (Official Journal/EUR-Lex, Federal Register, GOV.UK, Resmî Gazete/mevzuat.gov.tr, regulators). Fetch and read them. If a fetch fails, record that and treat the point as UNVERIFIED.
4. Write one precise claim per cell and label its nature: **law in force**, **proposal**, **guidance**, or **interpretation**. Keep law and interpretation in separate cells.
5. Add sources to the library first (as UNVERIFIED unless you verified them), then add the cell via the matrix form (it is stored UNVERIFIED until the owner verifies it).
6. Close with the comparative point the evidence supports, the strongest counter-view, and gaps in source availability.
