---
slug: w1-l2-failure-modes
week: 1
order: 2
title: "How AI systems fail: error, bias, shift, hallucination, security and opacity"
track: t1-foundations
competencies: [TECHNICAL_UNDERSTANDING, OPERATIONAL_COMPLIANCE, LEGAL_ANALYSIS]
estimatedMinutes: 100
prerequisites:
  - "Lesson 1 (anatomy of an AI system)."
objectives:
  - "Explain why error rates, base rates and thresholds make 'accuracy' a policy choice."
  - "Identify the main sources of bias in a credit-scoring pipeline and explain why competing fairness criteria cannot all be met."
  - "Describe distribution shift, hallucination, security attacks and opacity, and what each implies for monitoring and controls."
  - "Connect each failure mode to at least one legal provision and one governance control."
primaryReadings:
  - { sourceId: kleinberg-2016-tradeoffs, pinpoint: "Abstract; Section 1", note: "The core impossibility result for risk scores." }
  - { sourceId: chouldechova-2017-disparate-impact, pinpoint: "Abstract; Sections 1-3", note: "The same tension, worked through on a real risk instrument." }
  - { sourceId: nist-ai-rmf-1-0, pinpoint: "Part 1, Section 3 (trustworthiness characteristics)", note: "A vocabulary for failure modes." }
  - { sourceId: cjeu-c-203-22, pinpoint: "Operative part", note: "What 'meaningful information about the logic involved' requires for scoring." }
secondaryReadings:
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(6)", note: "Inserts the new AI Act Art. 4a: special-category data for bias detection and correction." }
  - { sourceId: eu-ccd2-2023-2225, pinpoint: "Art. 18(3)", note: "Special categories of data excluded from creditworthiness information." }
  - { sourceId: nist-ai-600-1, pinpoint: "Overview", note: "Risks specific to generative AI." }
provisions:
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 26(4)-(6)", why: "Deployer duties on input data, monitoring and logs." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(6)", why: "Inserts the new AI Act Art. 4a: conditions for processing special-category data to detect and correct bias." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 22", why: "Solely automated decisions with legal or similarly significant effects." }
  - { sourceId: cjeu-c-203-22, pinpoint: "Operative part 1", why: "Explaining 'the procedure and principles actually applied'." }
  - { sourceId: eu-ccd2-2023-2225, pinpoint: "Art. 18(3)", why: "Excludes GDPR Art. 9(1) data from creditworthiness information." }
socraticQuestions:
  - "Before reading: if two groups repay at different rates, should a fair credit score give them the same approval rate, the same error rates, or scores that mean the same thing for both? Pick one and say what you give up."
  - "A model never receives 'nationality' as an input. Can it still discriminate on that basis? Explain the mechanism."
  - "A post-hoc explanation tool produces five 'reason codes'. In what sense are they an explanation of the model, and in what sense are they a model of the model?"
  - "Is hallucination a bug that better engineering will remove, or a property of how generative models work? What follows for a lawyer drafting a use policy?"
  - "Which failure modes would a monthly dashboard of overall approval and default rates detect, and which would it miss?"
exercises:
  - { id: w1-l2-ex1, title: "Failure-mode register", prompt: "For QPD Engine (fictional case), build a table with one row per failure mode in this lesson: concrete example in the case, likely harm, who bears it, detection method, control, and legal hook (with pinpoint)." }
  - { id: w1-l2-ex2, title: "Threshold memo", prompt: "Quillmere proposes moving its automatic-decline threshold from 18% to 15% PD to cut losses. In 400 words, set out the questions you would ask before advising, including how the change redistributes errors across applicant groups." }
quizId: w1-l2-quiz
---

## Failure is structural, not exceptional

Every statistical system makes errors. Governance does not aim to eliminate error; it aims to know which errors occur, who bears them, whether they are acceptable, and what happens when they occur. This lesson builds a taxonomy you will reuse in impact assessments and audits.

## 1. Error, base rates and thresholds

For a classifier, the basic outcomes are true and false positives and negatives. Several metrics summarise them (accuracy, precision, recall, false-positive rate), and they move in different directions as the **threshold** moves. Two further ideas are essential:

- **Base rates.** If the outcome is rare, a model can be highly "accurate" while missing most of the cases that matter.
- **Calibration.** A score is calibrated if, among people scored at 10%, about 10% actually default. Calibration is what lets a score be read as a probability.

Because thresholds are chosen by the organisation, the error profile is a decision, and it should be documented and owned like one.

## 2. Bias and discrimination in a scoring pipeline

Bias can enter at every stage:

- **Historical bias in labels.** Training labels come from past lending decisions. People who were never approved never got the chance to repay, so the data says nothing about them (a "selection" problem).
- **Representation bias.** Thin-file applicants (young people, recent migrants) are under-represented, so the model learns less about them.
- **Measurement bias.** Features measure the target imperfectly — for example, transaction categories assigned by a third-party categoriser whose training is unknown.
- **Proxies.** A protected attribute need not be an input to influence outcomes. Postcode, device type or spending categories can correlate with ethnicity, age or health. Removing the attribute does not remove the correlation.

**Competing fairness criteria.** Three intuitive requirements — scores that mean the same thing for each group (calibration), and equal error rates for each group on both sides — cannot all hold at once except in highly constrained special cases ([[src:kleinberg-2016-tradeoffs|Kleinberg, Mullainathan & Raghavan 2016]]). Chouldechova shows the same tension when outcome prevalence differs across groups ([[src:chouldechova-2017-disparate-impact|Chouldechova 2017]]). The lesson for lawyers is not that fairness is impossible; it is that **choosing a fairness criterion is a normative choice**, and legal standards (indirect discrimination, proportionality) must be translated into one with reasons.

**Legal hooks.** Deployers of high-risk systems must ensure input data they control is relevant and sufficiently representative ([[src:eu-ai-act-2024-1689|AI Act Art. 26(4)]]). Since 2026, the AI Act contains a specific, conditional permission for providers of high-risk systems to process special categories of personal data where strictly necessary for bias detection and correction, subject to listed safeguards ([[src:eu-ai-omnibus-2026-1744|new Art. 4a, inserted by Reg. (EU) 2026/1744 Art. 1(6)]]). For consumer credit, the information used for the creditworthiness assessment "shall not include" GDPR special categories of data ([[src:eu-ccd2-2023-2225|CCD2 Art. 18(3)]]) — which raises a hard question when special-category information can be *inferred* from transaction data.

## 3. Robustness and distribution shift

A model learns patterns in its training period. When the world changes — interest rates, unemployment, a new applicant population from a new partner channel — the input distribution or the relationship between inputs and outcomes may **shift**, and performance can degrade silently. Robustness also covers sensitivity to small input changes and to missing or malformed data.

Controls: segment-level performance monitoring (not only overall rates), drift detection on inputs, challenger models, defined retraining triggers. The AI Act requires deployers of high-risk systems to monitor operation and to keep automatically generated logs under their control for at least six months unless other law provides otherwise ([[src:eu-ai-act-2024-1689|Art. 26(5)-(6)]]).

## 4. Hallucination in generative systems

Generative language models produce fluent text by predicting likely continuations. They can produce statements that are unsupported or false — commonly called **hallucinations** — with the same fluency as true ones. Retrieval augmentation, grounding in cited documents, constrained outputs and abstention reduce the problem; they do not eliminate it. For a customer-facing assistant explaining a credit decision (as in the fictional case), a hallucinated reason is not a cosmetic error: it may misstate the basis of a legally significant decision. NIST's Generative AI Profile catalogues risks specific to generative systems ([[src:nist-ai-600-1|NIST AI 600-1]]).

## 5. Security

AI systems inherit ordinary software security risks and add their own:

- **Data poisoning** — manipulating training data to change behaviour.
- **Adversarial inputs and evasion** — crafting inputs that cause wrong outputs (for instance, gaming features known to raise a score).
- **Prompt injection** — instructions hidden in content that a language-model system reads (a web page, a document, an email) that hijack its behaviour; especially serious for agents that can take actions.
- **Model extraction and membership inference** — reconstructing a model or learning whether a person's data was in the training set, which is also a privacy issue.

## 6. Opacity: explainability and interpretability

Complex models do not expose human-readable reasons. **Interpretable** models are designed so their logic can be read directly (short scorecards, small trees). **Post-hoc explanation** methods approximate a complex model's behaviour locally or globally — useful, but an explanation method is itself a model of the model, and its fidelity must be checked.

The law increasingly asks for explanations that are meaningful to the person affected. Under the GDPR, the CJEU has held that "meaningful information about the logic involved" requires explaining "the procedure and principles actually applied" to use the person's data to obtain a specific result, such as a credit profile ([[src:cjeu-c-203-22|C-203/22, operative part 1]]). The AI Act adds a right to "clear and meaningful explanations of the role of the AI system in the decision-making procedure and the main elements of the decision" for decisions based on Annex III high-risk systems, where not otherwise provided for under Union law ([[src:eu-ai-act-2024-1689|Art. 86(1), (3)]]). A generic "you did not meet our criteria" email is unlikely to satisfy either.

## 7. A vocabulary for trustworthiness

The NIST AI RMF lists characteristics of trustworthy AI: valid and reliable; safe; secure and resilient; accountable and transparent; explainable and interpretable; privacy-enhanced; and fair with harmful bias managed ([[src:nist-ai-rmf-1-0|NIST AI 100-1, Part 1]]). It stresses that these must be balanced in context. Use the list as a checklist of failure *dimensions*, not as a legal standard.

## Policy debates

- **Which fairness criterion should law prefer?** Anti-discrimination law speaks in terms of comparators, justification and proportionality, not metrics. Should regulators specify metrics, or leave the choice to documented, contestable decisions?
- **Using sensitive data to fight bias.** Detecting proxy discrimination often requires the very data protection law restricts. The 2026 Art. 4a permission is one answer; is it adequately safeguarded, and is it too narrow (providers of high-risk systems only, under paragraph 1)?
- **Explanation versus trade secrets.** C-203/22 addresses how trade secrets interact with explanation duties. Where should the line fall?

## Summary

Failure modes are predictable categories. For each, a governance programme needs a detection method, an owner, a control and a legal anchor. Most of the hard questions — which errors, borne by whom, explained how — are normative, and the lawyer's job is to make them explicit and documented.
