---
slug: w1-l3-ethics-to-governance
week: 1
order: 3
title: "From ethics principles to accountable governance and binding law"
track: t4-governance
competencies: [GOVERNANCE_DESIGN, POLICY_ANALYSIS, LEGAL_ANALYSIS]
estimatedMinutes: 90
prerequisites:
  - "Lessons 1 and 2."
objectives:
  - "Distinguish principles, voluntary frameworks, guidance and binding law, and explain what each can and cannot do."
  - "Compare the EU's risk-tiered regulation with the UK's principles-for-regulators approach and US executive policy, as documented in primary sources."
  - "Describe the building blocks of an organisational AI governance programme and map them to the NIST AI RMF functions."
  - "Analyse the 2026 Digital Omnibus on AI as a case of post-adoption recalibration."
primaryReadings:
  - { sourceId: oecd-ai-principles, pinpoint: "Principles overview", note: "Adopted May 2019, updated May 2024." }
  - { sourceId: nist-ai-rmf-1-0, pinpoint: "Part 2 (Core)", note: "GOVERN, MAP, MEASURE, MANAGE." }
  - { sourceId: uk-ai-regulation-response-2024, pinpoint: "Introduction; principles", note: "Five cross-sectoral principles for existing regulators." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(5), 1(40)", note: "AI literacy rewritten; application dates moved." }
secondaryReadings:
  - { sourceId: unesco-ai-ethics-recommendation, pinpoint: "Overview", note: "Adopted by UNESCO Member States in November 2021." }
  - { sourceId: us-eo-14179, pinpoint: "Secs. 1-5", note: "A change of federal direction in January 2025." }
  - { sourceId: coe-framework-convention-ai, pinpoint: "Overview", note: "UNVERIFIED in this library — check status before citing." }
provisions:
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 4 (original) vs Art. 4 as replaced in 2026", why: "How an obligation was softened from 'ensure ... a sufficient level' to 'support the development of'." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 27(1)", why: "A fundamental rights impact assessment as a governance instrument written into law." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 113 (as amended)", why: "Separating entry into force from application." }
socraticQuestions:
  - "Before reading: name one thing a set of ethics principles can achieve that a statute cannot, and one thing a statute can achieve that principles cannot."
  - "If every major framework lists 'transparency' and 'fairness', why does governance practice still differ so much between organisations?"
  - "The 2026 amendment changed the AI literacy duty from ensuring 'a sufficient level' to taking measures to 'support the development of' AI literacy. Is that a weakening, a clarification, or a realistic standard? What evidence would you look for?"
  - "Who in an organisation should own AI risk: the business line that uses the system, a central risk function, or the board? What goes wrong with each answer on its own?"
  - "Is a voluntary framework more or less likely than law to be implemented well inside a firm? Under what conditions?"
exercises:
  - { id: w1-l3-ex1, title: "Instrument map", prompt: "Classify each of the following as principle, voluntary framework, guidance or binding law, with the source record: OECD AI Principles; NIST AI RMF; UK 2024 government response; Commission guidelines on prohibited practices; AI Act Art. 27; EO 14179. Explain one consequence of each classification." }
  - { id: w1-l3-ex2, title: "Governance blueprint", prompt: "Design a one-page governance structure for Quillmere (fictional): roles, committee, inventory, risk appetite statement, review gates in the lifecycle, incident escalation. Map each element to a NIST AI RMF function." }
quizId: w1-l3-quiz
---

## From "what should AI be?" to "who answers for it?"

The first wave of AI governance (roughly 2016–2021) produced principles: statements of values such as fairness, transparency, accountability and human oversight. The second wave asks institutional questions: who must do what, by when, with what evidence, and with what consequence if they do not. This lesson traces that move and introduces the organisational building blocks you will use throughout the Compliance Lab.

## 1. Principles and their limits

The OECD AI Principles were adopted in May 2019 and updated in May 2024 ([[src:oecd-ai-principles|OECD AI Principles]]). UNESCO's Member States adopted a Recommendation on the Ethics of AI in November 2021 ([[src:unesco-ai-ethics-recommendation|UNESCO Recommendation]]). Such instruments matter: they create shared vocabulary, definitions (the OECD definition of an AI system closely tracks the AI Act's) and political commitments. Their limits are equally clear:

- **Abstraction.** "Fairness" does not tell an engineer which metric to optimise (Lesson 2).
- **No allocation of responsibility.** Principles rarely say *who* must act.
- **No enforcement.** Compliance depends on internal will or external pressure.

The gap between principle and practice is the space governance fills.

## 2. Four kinds of instrument

| Instrument | Example in this library | Binding? | Typical function |
|---|---|---|---|
| Principles | OECD AI Principles | No (political commitment) | Shared values and vocabulary |
| Voluntary framework | NIST AI RMF 1.0 | No | Operational structure for risk management |
| Guidance | Commission guidelines on prohibited practices; UK government response | No (but persuasive, sometimes required to be "taken into account") | Interpretation and expectations |
| Binding law | AI Act; GDPR; CCD2 | Yes | Obligations, rights, enforcement |

Keep the classification explicit in your own work. The Policy Observatory in this application labels every comparative statement as law, proposal, guidance or interpretation for this reason.

## 3. Three regulatory postures (as documented in primary sources)

- **EU — horizontal, risk-tiered law.** The AI Act prohibits certain practices, imposes extensive obligations on high-risk systems, adds transparency duties for some systems and regulates general-purpose AI models ([[src:eu-ai-act-2024-1689|Regulation (EU) 2024/1689]]).
- **UK — principles applied by existing regulators.** The government's 2024 response confirms five cross-sectoral principles — safety, security and robustness; appropriate transparency and explainability; fairness; accountability and governance; contestability and redress — for existing regulators to interpret and apply within their remits, and a context-based approach that "avoids unnecessary blanket rules" ([[src:uk-ai-regulation-response-2024|UK government response, Feb 2024]]).
- **US — executive policy and voluntary frameworks at federal level.** Executive Order 14179 of 23 January 2025 set a policy of removing barriers to American AI leadership and ordered review of actions taken under EO 14110 ([[src:us-eo-14179|EO 14179]]); the NIST AI RMF remains a widely used voluntary framework ([[src:nist-ai-rmf-1-0|NIST AI RMF]]). States legislate separately (status of individual state laws is unverified in this library).

Türkiye is covered in Week 3; this library has not yet confirmed any enacted horizontal AI statute there, and records the relevant data protection law as unverified pending a check of the consolidated text.

## 4. Law in motion: the 2026 Digital Omnibus on AI

Regulation is not static. Regulation (EU) 2026/1744, adopted on 8 July 2026 and in force since 27 July 2026, amended the AI Act ([[src:eu-ai-omnibus-2026-1744|Reg. (EU) 2026/1744]]). Among other things it:

- **Moved application dates**: the Chapter III Sections 1–3 rules apply from 2 December 2027 for Annex III high-risk systems and 2 August 2028 for Annex I systems (Art. 113 as amended).
- **Rewrote the AI literacy duty**: providers and deployers "shall take measures to support the development of AI literacy" of their staff, without being required "to guarantee any specific level of AI literacy of any individual"; the Commission and Member States are tasked with supporting them (new Art. 4). The original text required measures to ensure, to their best extent, "a sufficient level of AI literacy".
- **Added prohibitions** on AI systems generating non-consensual intimate imagery of identifiable persons and child sexual abuse material (new Art. 5(1)(ba)–(bb)), applicable from 2 December 2026.

Two lessons for method: always read the **current** text with its amendments, and always separate **entry into force** (when a law exists) from **application** (when its obligations bite).

## 5. Governance inside the organisation

An AI governance programme converts obligations and values into routines. Its common building blocks:

1. **Accountability structure** — a named executive owner, a cross-functional committee, and clear first-line ownership by the business that uses the system.
2. **AI system inventory** — every system, its purpose, owner, role (provider/deployer) and risk tier, assessed per system.
3. **Risk appetite and policy** — what uses are acceptable, which need approval, which are prohibited.
4. **Lifecycle gates** — impact assessment before deployment; validation before release; re-assessment on substantial change.
5. **Human oversight design** — who reviews, with what information, time and authority.
6. **Monitoring and incident management** — metrics, thresholds, escalation, suspension.
7. **Documentation and evidence** — what proves each control operated.
8. **Training and literacy** — role-appropriate competence.

The NIST AI RMF organises this work into four functions: **GOVERN** (applies across all stages), and **MAP**, **MEASURE** and **MANAGE** (applied in system-specific contexts and lifecycle stages) ([[src:nist-ai-rmf-1-0|NIST AI 100-1, Part 2]]). The AI Act writes some governance instruments directly into law — for example, deployers of Annex III point 5(b) credit-scoring systems must carry out a fundamental rights impact assessment before deployment ([[src:eu-ai-act-2024-1689|Art. 27(1)]]).

## Policy debates

- **Hard law versus soft law.** Binding rules create enforceable floors but can ossify; voluntary frameworks adapt but depend on incentives. Which risks justify which instrument?
- **Recalibration after adoption.** Is the 2026 Omnibus evidence of responsive regulation, or of regulatory retreat under competitive pressure? What empirical evidence would distinguish the two?
- **Regulator capacity.** A principles-for-regulators model depends on each regulator's expertise and resources; a central model depends on one body's breadth. Which fails more gracefully?

## Summary

Principles name values; frameworks structure work; guidance interprets; law allocates duties and consequences. Effective governance needs all four and an organisation that turns them into owned, evidenced routines. Always check the current text and its application dates.
