---
slug: w6-l2-data-testing-release
week: 6
order: 2
title: "Data, testing and release: governing training data, evaluation and the decision to ship"
track: t5-compliance
competencies: [OPERATIONAL_COMPLIANCE, TECHNICAL_UNDERSTANDING, GOVERNANCE_DESIGN, LEGAL_ANALYSIS]
estimatedMinutes: 130
prerequisites:
  - "Week 6, Lesson 1 (duties as controls; design and operating effectiveness)."
  - "Week 1, Lessons 1 and 2 (training, validation and test data; thresholds; bias, proxies and distribution shift)."
objectives:
  - "Specify data-governance requirements for a high-risk system's training, validation and testing data (origin and purpose, preparation, assumptions, representativeness, bias examination, gaps) and the records that prove them, under Art. 10 and the GDPR."
  - "Explain when a provider may process special categories of personal data to detect and correct bias (Art. 4a, inserted in 2026) and how that interacts with GDPR Art. 9."
  - "Design a test plan (validation, subgroup performance, calibration, robustness and drift, security, explainability) with metrics and thresholds defined before testing, as Art. 9(8) requires."
  - "Define release gates for a new version (documentation, instructions for use, conformity assessment under Art. 43, registration under Art. 49, sign-off) and decide when a retrain calls for the substantial-modification analysis."
primaryReadings:
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 3(23); Art. 9(6)-(8); Art. 10(2)-(4); Art. 13(3); Art. 15(1)-(5); Art. 43(2), (4); Art. 49(1)", note: "Official Journal text. Art. 10(1) and (6) were replaced and Art. 10(5) deleted in 2026: read them in the amending act. Annex IV (technical documentation) is verified; Week 2, Lesson 2 reads its point 2(f)-(g)." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(6); Art. 1(9)", note: "The new Art. 4a (special categories of personal data for bias detection and correction) and the changes to Art. 10." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 5; Art. 6(1), (4); Art. 9(1)-(2); Art. 25(1)-(2); Art. 32(1)", note: "Principles, lawful bases and purpose compatibility, special categories, data protection by design, security of processing." }
secondaryReadings:
  - { sourceId: gebru-2021-datasheets, pinpoint: "Abstract", note: "Datasheets for datasets: verified for its identification and abstract only." }
  - { sourceId: mitchell-2019-model-cards, pinpoint: "Abstract", note: "Model cards: verified for its identification and abstract only." }
  - { sourceId: reuel-2024-open-problems-tag, pinpoint: "Abstract", note: "Technical AI governance and its open problems: verified for its identification and abstract only." }
  - { sourceId: nist-ai-100-2-e2025, pinpoint: "Title and date", note: "NIST's taxonomy and terminology of adversarial machine-learning attacks and mitigations (March 2025). Verified for identification only; its content is not relied on here." }
  - { sourceId: owasp-llm-top10-2026, pinpoint: "Ids and titles", note: "UNVERIFIED: an agent reading of 4 December 2026 awaits the owner's sign-off. A starting point for the Help Assistant's red-team scope (Exercise 1)." }
  - { sourceId: eu-ai-act-consolidated, pinpoint: "Art. 4a(1)", note: "Documentation tool without legal effect; shows Art. 4a in place. Cite the amending act." }
provisions:
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 10(2)", why: "Data governance and management practices for training, validation and testing data, points (a) to (h): the checklist for a data control set." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 10(3)", why: "Relevant, sufficiently representative, to the best extent possible free of errors and complete; appropriate statistical properties for the groups the system is used on." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 10(4)", why: "Data sets account for the geographical, contextual, behavioural or functional setting of intended use." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(9)", why: "Replaces Art. 10(1) (the quality criteria now include Art. 4a(1)), deletes Art. 10(5) and replaces Art. 10(6)." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(6)", why: "Inserts Art. 4a: providers may exceptionally process special categories of personal data to the extent strictly necessary for bias detection and correction, under six cumulative conditions." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 9(6)", why: "High-risk systems are tested to identify the most appropriate risk management measures and to ensure they perform consistently and comply with Section 2." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 9(8)", why: "Testing 'against prior defined metrics and probabilistic thresholds', and in any event before placing on the market or putting into service." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 13(3)(b)", why: "The instructions for use state the tested accuracy, robustness and cybersecurity, known risk circumstances and, when appropriate, performance for specific groups and input-data specifications." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 15(4)", why: "Resilience to errors and faults; systems that continue to learn must address feedback loops." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 15(5)", why: "Resilience against exploitation of vulnerabilities, including data poisoning, model poisoning, adversarial examples and confidentiality attacks." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 43(2)", why: "Annex III points 2 to 8: conformity assessment based on internal control, without a notified body." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 3(23)", why: "'Substantial modification': a change not foreseen or planned in the initial conformity assessment that affects compliance with the Section 2 requirements or modifies the intended purpose for which the system was assessed." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 43(4)", why: "A substantial modification requires a new conformity assessment; changes pre-determined at the initial assessment and documented do not count for systems that continue to learn." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 49(1)", why: "Providers register themselves and Annex III systems (except point 2) in the EU database before placing on the market or putting into service." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 16", why: "The provider's release-related obligations: conformity assessment before placing on the market (f), declaration (g), CE marking (h), registration (i)." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 25(1)(b)", why: "A third party that makes a substantial modification to a high-risk system becomes its provider." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 5(1)", why: "Purpose limitation, data minimisation and accuracy apply to training data as to any other processing." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 5(2)", why: "Accountability: the controller must be able to demonstrate compliance; the data-governance records are that demonstration." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 6(4)", why: "Factors for assessing whether reusing data for a new purpose (such as model training) is compatible with the original purpose." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 9(1)", why: "Processing personal data 'revealing' special categories is prohibited unless an Art. 9(2) condition applies." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 25(1)", why: "Data protection by design, at the time of determining the means of processing and during processing." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 32(1)", why: "Security of processing, including a process for regularly testing the effectiveness of security measures (point (d))." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 10(1)", why: "Requires update on this record: replaced by Regulation (EU) 2026/1744 Art. 1(9)(a). Cite the amending provision.", unverifiedShown: true }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Annex IV", why: "The minimum content of the technical documentation, including the point 2(f) record of pre-determined changes that Art. 43(4) refers to; Week 2, Lesson 2 reads point 2(f)-(g)." }
socraticQuestions:
  - "Before reading on: Quillmere retrains QPD Engine every quarter. What must be true before the new model goes live, and who signs?"
  - "QPD Engine learns only from applicants Quillmere approved, because only they have repayment outcomes. Is its training data 'sufficiently representative' of the applicants it scores? What would you need to do to find out?"
  - "Art. 4a lets a provider process special-category data to detect bias, but only where that 'cannot be effectively fulfilled by processing other data'. How would Quillmere prove a negative?"
  - "Your test shows overall discrimination power unchanged after a retrain, but the approval rate for applicants under 25 fell by a third. Has the model got worse? Which threshold, set before the test, would have told you what to do?"
  - "A model card describes a model; a datasheet describes a dataset; the instructions for use speak to a deployer. Which of them is a legal document, and does the answer change what goes in it?"
exercises:
  - { id: w6-l2-ex1, title: "Evaluation-design lab: the quarterly retrain", prompt: "Do Quillmere Exercise 4a (Cases → fintech credit scoring), the week's evaluation-design lab. Write a test-and-acceptance plan for QPD Engine's next quarterly retrain: the data checks before training; the metrics and thresholds, defined before any test is run, for overall performance, calibration and subgroup performance (age band, sex and postcode-cluster proxies); drift thresholds against the previous version; robustness tests (missing open-banking data, a changed transaction categoriser); a red-team scope for the Quillmere Help Assistant, which explains declines from the same reason codes; who signs; and the facts that would trigger the substantial-modification analysis under Art. 43(4). Mark each threshold as law, convention or your own judgement. Assess your plan against the rubric only after writing it; there is no machine grading." }
  - { id: w6-l2-ex2, title: "Data lineage for one feature", prompt: "Pick one QPD Engine feature built from categorised bank transactions (for example 'share of monthly outflows to healthcare'). Write its lineage (about 400 words): the source, the consent or other lawful basis under GDPR Art. 6(1) on which the data were collected and for what purpose, the transaction categoriser's role, every transformation, where the feature is stored and for how long, and who can change it. Then answer: does the feature 'reveal' a special category within GDPR Art. 9(1)? If it might, what are Quillmere's options: drop it, justify it under Art. 9(2), or use it only for bias detection under Art. 4a? Say which conditions of Art. 4a(1) Quillmere could not meet today. Label your reading of 'revealing' as interpretation." }
  - { id: w6-l2-ex3, title: "Release gates and the retrain question", prompt: "Draw up the release gates (one line each: what must be true, the evidence, who signs) for a new QPD Engine version from 2 December 2027, citing Arts. 9(8), 13(3), 16(f)-(i), 43(2) and 49(1). Then take three changes and say for each whether you would run the substantial-modification analysis and why: (a) a quarterly retrain on new outcomes with the same features and hyperparameters (say whether the initial conformity assessment planned it, and what the 'continues to learn' question adds); (b) adding twenty new open-banking features; (c) moving the automatic-decline threshold from 18% to 15% PD. Apply both limbs of the Art. 3(23) definition (not foreseen or planned in the initial conformity assessment; affects compliance with Chapter III, Section 2 or modifies the intended purpose), then Art. 43(4) and Art. 25(1)(b)." }
quizId: w6-l2-quiz
---

## The decision to ship

Every quarter Quillmere replaces the model behind QPD Engine with one trained on newer loan outcomes. Today that happens when the data scientists are satisfied and the monthly dashboard does not move. From 2 December 2027 the AI Act turns each release into a legal event. The data must meet Art. 10. The tests must have been run against thresholds set in advance. The documentation and instructions for use must describe the version that goes live. And someone must decide whether the change is large enough to need a new conformity assessment.

This lesson states the law as of 10 December 2026. Provisions cited with a link are **verified** in the library; Arts. 9-15 were checked by an agent on 10 December 2026 and signed off by the owner on 17 December 2026. The definition of "substantial modification" in Art. 3(23) was checked by an agent on 10 December 2026 (counsel to re-check). Annex IV is verified in the library, and Week 2, Lesson 2 reads its point 2(f)-(g); this lesson does not go through its points. The technical material on metrics and testing is background, labelled as such: it is good practice, not law, unless a provision is cited.

## 1. Data governance under Art. 10

### 1.1 The structure after 2026

Regulation (EU) 2026/1744 rewrote the frame of Art. 10 without touching its core. Paragraph 1 now says that high-risk systems trained with data "shall be developed on the basis of training, validation and testing data sets that meet the quality criteria referred to in paragraphs 2, 3 and 4 of this Article and in Article 4a(1) whenever such data sets are used". Paragraph 5, the old permission to process special categories for bias correction, is deleted. Paragraph 6 now applies paragraphs 2 to 4 and Art. 4a(1) "only to the testing data sets" for systems not trained with data ([[src:eu-ai-omnibus-2026-1744|Art. 1(9)]]). On the AI Act record, paragraphs 1, 5 and 6 are therefore marked requires update; paragraphs 2 to 4 are unchanged and verified.

### 1.2 What the practices must cover

Training, validation and testing data sets "shall be subject to data governance and management practices appropriate for the intended purpose" ([[src:eu-ai-act-2024-1689|Art. 10(2)]]), concerning in particular:

- (a) the relevant design choices;
- (b) "data collection processes and the origin of data, and in the case of personal data, the original purpose of the data collection";
- (c) data-preparation operations "such as annotation, labelling, cleaning, updating, enrichment and aggregation";
- (d) "the formulation of assumptions, in particular with respect to the information that the data are supposed to measure and represent";
- (e) an assessment of the availability, quantity and suitability of the data;
- (f) "examination in view of possible biases that are likely to affect the health and safety of persons, have a negative impact on fundamental rights or lead to discrimination prohibited under Union law, especially where data outputs influence inputs for future operations";
- (g) measures to detect, prevent and mitigate those biases;
- (h) the identification of data gaps or shortcomings that prevent compliance, and how they can be addressed.

The data must be "relevant, sufficiently representative, and to the best extent possible, free of errors and complete in view of the intended purpose", with "the appropriate statistical properties, including, where applicable, as regards the persons or groups of persons in relation to whom the high-risk AI system is intended to be used" ([[src:eu-ai-act-2024-1689|Art. 10(3)]]). They must also take into account the "specific geographical, contextual, behavioural or functional setting" of intended use ([[src:eu-ai-act-2024-1689|Art. 10(4)]]).

Each point is a control objective. Read three of them against QPD Engine.

**Point (b), origin and original purpose.** QPD Engine trains on Quillmere's 2019-2025 loan outcomes, credit-bureau data and open-banking transactions that applicants consented to share. The original purpose of the open-banking data was to assess *that applicant's* application. Training a model for future applicants is a further purpose, and the GDPR asks whether it is compatible (section 2 below). Art. 10(2)(b) makes the provider record the answer.

**Point (d), assumptions.** The model's target is default within twelve months. That is an assumption about what the label measures: repayment behaviour of people Quillmere chose to lend to, under Quillmere's collection practices. Writing the assumption down is the only way anyone can later test it.

**Points (f) and (h), bias and gaps.** *Technical background:* a lender observes repayment outcomes only for applicants it approved. A model trained on those outcomes learns about the approved population, and its errors on the kind of applicant it used to decline are unmeasured. This is the selection-bias or "reject inference" problem of credit scoring. Whether the data are "sufficiently representative" of the people the system is used on is exactly the Art. 10(3) question, and a known data gap under Art. 10(2)(h). The control is not to make the gap disappear but to record it, estimate its effect, and design tests and monitoring around it.

### 1.3 Germany is not the Netherlands

Quillmere lends in the Netherlands, Belgium and Germany. Art. 10(4) asks whether the data reflect the setting where the system is used. If the training data are mostly Dutch, a German applicant's bureau file, banking habits and income structure may not look like the training population. Representativeness is assessed against the intended purpose and setting, not in the abstract. A data control can test it: compare feature distributions per country, and set a threshold above which the model is not used for a market until it is validated there.

### 1.4 Documenting data: datasheets

The machine-learning literature has a vocabulary for this. Gebru and co-authors propose "that every dataset be accompanied with a datasheet that documents its motivation, composition, collection process, recommended uses, and so on" ([[src:gebru-2021-datasheets|Abstract]]). A datasheet is not a legal form, and the library has verified only the paper's abstract. But it maps closely onto Art. 10(2)(b) to (e), and a provider that keeps one per training data set has most of the evidence the data controls need.

## 2. The GDPR layer for training data

Most of QPD Engine's training data is personal data, so the GDPR applies to every step, and its principles are verified here in full ([[src:eu-gdpr-2016-679|Art. 5(1)]]):

- **Purpose limitation**: data "collected for specified, explicit and legitimate purposes and not further processed in a manner that is incompatible with those purposes" (point (b)).
- **Data minimisation**: "adequate, relevant and limited to what is necessary" (point (c)). Two hundred and forty features need a reason each.
- **Accuracy**: "accurate and, where necessary, kept up to date" (point (d)). This is a data-quality duty with its own legal basis.

And the controller "shall be responsible for, and be able to demonstrate compliance with, paragraph 1" ([[src:eu-gdpr-2016-679|Art. 5(2)]]). The Art. 10 records and the GDPR accountability records should be one set, not two.

**Lawful basis and compatibility.** Processing is lawful only if one of the bases in [[src:eu-gdpr-2016-679|Art. 6(1)]] applies. For reuse of loan data to train a model, the controller must ascertain whether the new purpose is compatible with the original one, taking into account among other things "any link between the purposes", "the context in which the personal data have been collected", "the nature of the personal data, in particular whether special categories of personal data are processed", "the possible consequences of the intended further processing for data subjects" and "the existence of appropriate safeguards, which may include encryption or pseudonymisation" ([[src:eu-gdpr-2016-679|Art. 6(4)]]). *Interpretation, counsel to re-check:* a lender training a scoring model on its own lending outcomes has a strong link and context argument. A lender training it on transaction data shared for a single application, including categories like healthcare or donations, has a weaker one. The answer belongs in the data-governance record for each source.

**Special categories.** Processing of personal data "revealing racial or ethnic origin, political opinions, religious or philosophical beliefs, or trade union membership", of "data concerning health" and of data concerning sex life or sexual orientation "shall be prohibited", unless a condition in Art. 9(2) applies ([[src:eu-gdpr-2016-679|Art. 9(1)]]). The conditions include explicit consent and substantial public interest on the basis of Union or Member State law ([[src:eu-gdpr-2016-679|Art. 9(2)]]). Quillmere's register already lists the risk: transaction categories such as "healthcare", "donations" and trade-union dues reveal special-category data that then feeds features and the score. Quillmere's belief that "we do not use special-category data because we never ask for it" (its own initial analysis, statement 6) misreads the word "revealing". *Interpretation:* whether a category label reveals a special category depends on what it allows to be inferred about a person, not on what the form asked for.

**By design, and secure.** The controller must implement measures "designed to implement data-protection principles, such as data minimisation, in an effective manner" both when determining the means of processing and during it ([[src:eu-gdpr-2016-679|Art. 25(1)]]). Security measures must be appropriate to the risk and include "a process for regularly testing, assessing and evaluating the effectiveness of technical and organisational measures" ([[src:eu-gdpr-2016-679|Art. 32(1)]]). For a training pipeline that means access controls on raw transaction data, pseudonymised training sets, and a tested deletion route.

## 3. Bias detection with special-category data: Art. 4a

Here is the dilemma. To find out whether QPD Engine discriminates by ethnic origin, you need to know applicants' ethnic origin, which Quillmere does not hold and the GDPR prohibits processing. Regulation (EU) 2026/1744 answered it with a new Art. 4a ([[src:eu-ai-omnibus-2026-1744|Art. 1(6)]]).

"To the extent strictly necessary to ensure bias detection and correction in relation to high-risk AI systems in accordance with Article 10(2), points (f) and (g)", providers "may exceptionally process special categories of personal data, subject to appropriate safeguards". In addition to the GDPR, all of the following conditions must be met:

- (a) the bias detection and correction "cannot be effectively fulfilled by processing other data, including synthetic or anonymised data";
- (b) technical limitations on re-use, and "state-of-the-art security and privacy-preserving measures, including pseudonymisation";
- (c) strict access controls and documentation of access, with confidentiality obligations;
- (d) the data "are not transmitted, transferred or otherwise accessed by other parties";
- (e) deletion "once the bias has been corrected or the personal data has reached the end of its retention period, whichever comes first";
- (f) the records of processing activities include "the reasons why the processing of special categories of personal data was strictly necessary to detect and correct biases, and why that objective could not be achieved by processing other data".

Paragraph 2 extends a similar permission to providers and deployers of other AI systems and to deployers of high-risk systems, under the same conditions, and adds: "This paragraph does not create any obligation to conduct such bias detection and correction."

Three readings for the control designer.

1. **Art. 4a is a permission, not a duty.** The duty is Art. 10(2)(f) and (g): examine for biases and take measures. Art. 4a lets a provider use special-category data to meet that duty when nothing else works.
2. **It works "in addition to" the GDPR.** *Interpretation, counsel to re-check:* Art. 4a does not itself say which Art. 9(2) condition applies; a controller still needs one, and how Art. 4a and Art. 9(2)(g) (substantial public interest on the basis of Union law) fit together is a question the library's sources do not settle. Present it as open.
3. **Point (a) has to be evidenced.** Before processing ethnic-origin data, Quillmere must show that proxies, synthetic data or aggregate methods would not do. The record of that analysis is the control.

## 4. Testing: what, against what, and when

### 4.1 What the Act requires

"High-risk AI systems shall be tested for the purpose of identifying the most appropriate and targeted risk management measures", and testing "shall ensure that high-risk AI systems perform consistently for their intended purpose and that they are in compliance with the requirements set out in this Section" ([[src:eu-ai-act-2024-1689|Art. 9(6)]]). Testing may include real-world testing under Art. 60 ([[src:eu-ai-act-2024-1689|Art. 9(7)]]). It is performed "as appropriate, at any time throughout the development process, and, in any event, prior to their being placed on the market or put into service", and "against prior defined metrics and probabilistic thresholds that are appropriate to the intended purpose" ([[src:eu-ai-act-2024-1689|Art. 9(8)]]).

The system must achieve "an appropriate level of accuracy, robustness, and cybersecurity" and "perform consistently in those respects throughout their lifecycle" ([[src:eu-ai-act-2024-1689|Art. 15(1)]]). It must be "as resilient as possible regarding errors, faults or inconsistencies", and systems that continue to learn must address feedback loops ([[src:eu-ai-act-2024-1689|Art. 15(4)]]). And the technical solutions against AI-specific vulnerabilities shall include, where appropriate, measures against "data poisoning", "model poisoning", "adversarial examples or model evasion", "confidentiality attacks or model flaws" ([[src:eu-ai-act-2024-1689|Art. 15(5)]]).

Notice what the Act does not do. It does not name a metric, a fairness definition or a number. The provider chooses them, in advance, appropriate to the intended purpose, and must be able to defend the choice.

### 4.2 A test plan for a credit model

*Technical background (good practice, not law):* a test plan for QPD Engine would cover at least the following. For each, the plan states the metric, the data it is computed on, the threshold and what happens if the threshold is missed, **before** the test is run.

| Test | Typical metric | Why it matters legally |
|---|---|---|
| Discrimination power | AUC or Gini on an out-of-time test set (later than the training period) | Art. 15(1) accuracy; the level declared under Art. 15(3) |
| Calibration | Predicted versus observed default rate per PD band | The PD drives automatic decisions at 4% and 18%; a miscalibrated band moves people across a threshold |
| Subgroup performance | The same metrics, plus approval rate and false-decline rate (good payers declined), by age band, sex, country and postcode cluster | Art. 10(2)(f)-(g) bias examination; Art. 13(3)(b)(v) performance for specific groups |
| Stability and drift | Population stability index on the score and key features against the previous version and the live population | Art. 15(1) consistent performance; post-market monitoring under Art. 72 (Lesson 6.4) |
| Robustness | Performance with open-banking data missing; with a changed categoriser version; with perturbed inputs | Art. 15(4) resilience to errors and inconsistencies, including from other systems |
| Security | Attempts to manipulate inputs (for example fabricated transaction histories); for the Help Assistant, prompt injection and data leakage | Art. 15(5); GDPR Art. 32(1)(d) |
| Explainability | Stability and fidelity of the "top 5 reason codes" across retrains | Art. 13(3)(b)(iv); the explanation the Help Assistant and the decline process rely on (Art. 86(1); GDPR Art. 22) |

Thresholds can be absolute (Gini at least a stated value), relative (no subgroup more than a stated margin below the overall figure), or change-based (no more than a stated shift from the previous version). Common industry conventions exist: a population stability index below 0.1 is often read as stable and above 0.25 as a significant shift. Conventions are not law; record why you chose them.

One subgroup point needs care. **Subgroup testing needs subgroup labels.** Age and country Quillmere holds. Sex it may hold. Ethnic origin it does not, and postcode clusters are a proxy whose use for testing is itself a design decision with privacy consequences. That is where Art. 4a enters: if Quillmere concludes that only special-category data can tell it whether QPD Engine discriminates by ethnic origin, Art. 4a sets the conditions under which it may process them.

### 4.3 Red-teaming the Help Assistant

The Quillmere Help Assistant answers questions about declines using the applicant's PD band and reason codes, retrieved into a general-purpose model's context. It is a different kind of system and needs a different kind of test. A red-team exercise tries to make it disclose another applicant's data, misstate why someone was declined, promise outcomes it cannot deliver, or follow instructions planted in user input (prompt injection). NIST's adversarial machine-learning taxonomy (NIST AI 100-2e2025, March 2025, verified for identification only, [[src:nist-ai-100-2-e2025|Title and date]]) and the OWASP Top 10 for LLM Applications 2026, whose list the library holds from an agent reading that is **not yet verified in the library**, are the usual starting points for a scope. A test that finds a leak of personal data is not only an Art. 15 finding: it may be a GDPR security failure, and in production a personal data breach (Lesson 6.4).

### 4.4 The limits of testing

Reuel and co-authors describe technical AI governance as "technical analysis and tools for supporting the effective governance of AI" and catalogue its open problems ([[src:reuel-2024-open-problems-tag|Abstract]]). The library has verified only their abstract, but the point it supports is a general one: evaluations measure what they are designed to measure, on the data they are run on. A clean test plan is evidence about the tested conditions, not a guarantee about the world. That is why Art. 9(2)(c) feeds post-market data back into risk management, and why Lesson 6.4 exists.

## 5. Release gates

A release gate is a control that stops a version from going live until stated conditions are met and someone with authority signs. For a high-risk system the conditions come partly from the Act.

1. **Intended purpose and classification.** The version's intended purpose is unchanged, or the change has been classified (Week 2).
2. **Data gate.** Art. 10 records complete for the new training data; known gaps recorded (Art. 10(2)(h)).
3. **Test gate.** All tests run against the thresholds set in advance (Art. 9(8)); every miss either fixed or accepted, with the acceptance recorded under Art. 9(5).
4. **Documentation gate.** Technical documentation updated to demonstrate compliance (Art. 11(1), second subparagraph, as replaced by [[src:eu-ai-omnibus-2026-1744|Art. 1(10)]]); instructions for use updated with the tested accuracy and any changed limitations ([[src:eu-ai-act-2024-1689|Art. 13(3)(b)]]). Annex IV sets the minimum content; Week 2, Lesson 2 reads its point 2(f)-(g).
5. **Conformity gate.** For Annex III points 2 to 8, which include QPD Engine, "providers shall follow the conformity assessment procedure based on internal control as referred to in Annex VI, which does not provide for the involvement of a notified body" ([[src:eu-ai-act-2024-1689|Art. 43(2)]]). The provider must ensure the system undergoes the conformity assessment "prior to its being placed on the market or put into service", draw up the EU declaration of conformity and affix the CE marking ([[src:eu-ai-act-2024-1689|Art. 16]], points (f) to (h)). Annex VI and Arts. 47-48 are not on the library's provisions list, so their content is not stated here.
6. **Registration.** Before placing on the market or putting into service an Annex III system other than point 2, the provider "shall register themselves and their system in the EU database referred to in Article 71" ([[src:eu-ai-act-2024-1689|Art. 49(1)]]).
7. **Operational readiness.** Logging configured to the Art. 12(2) purposes; monitoring thresholds set (Lesson 6.4); rollback plan tested; overseers briefed on what changed.
8. **Sign-off.** By the role the accountability framework names (Art. 17(1)(m)), on a record that cites gates 1 to 7.

Model cards fit gate 4. Mitchell and co-authors describe them as "short documents accompanying trained machine learning models that provide benchmarked evaluation in a variety of conditions, such as across different cultural, demographic, or phenotypic groups", disclosing "the context in which models are intended to be used, details of the performance evaluation procedures, and other relevant information" ([[src:mitchell-2019-model-cards|Abstract]]). A model card is a good internal record, and much of it feeds Art. 13(3). It is not the instructions for use, which the Act addresses to deployers. A model card from 2024 does not describe a model trained in 2026.

## 6. When a retrain is a "substantial modification"

High-risk systems "that have already been subject to a conformity assessment procedure shall undergo a new conformity assessment procedure in the event of a substantial modification, regardless of whether the modified system is intended to be further distributed or continues to be used by the current deployer" ([[src:eu-ai-act-2024-1689|Art. 43(4)]], first subparagraph). For systems "that continue to learn after being placed on the market or put into service", changes "pre-determined by the provider at the moment of the initial conformity assessment" that are part of the technical documentation "shall not constitute a substantial modification" (second subparagraph). And a deployer or other third party that makes a substantial modification to a high-risk system becomes its provider ([[src:eu-ai-act-2024-1689|Art. 25(1)(b)]]).

A **substantial modification** is "a change to an AI system after its placing on the market or putting into service which is not foreseen or planned in the initial conformity assessment carried out by the provider and as a result of which the compliance of the AI system with the requirements set out in Chapter III, Section 2 is affected or results in a modification to the intended purpose for which the AI system has been assessed" ([[src:eu-ai-act-2024-1689|Art. 3(23)]]). The definition has two limbs, and both must be met. First, the change is "not foreseen or planned in the initial conformity assessment carried out by the provider". Second, as a result of it, compliance with the Section 2 requirements (Arts. 8-15) "is affected", or the intended purpose for which the system was assessed is modified. Applied to the three changes in Exercise 3: (a) a quarterly retrain on new outcomes with the same features and hyperparameters fails the first limb if the initial conformity assessment foresaw or planned it, which the provider proves from what that assessment and the technical documentation recorded; (b) twenty new open-banking features were not planned and, through Art. 10 data governance and Art. 15 accuracy, plausibly affect Section 2 compliance; (c) moving the automatic-decline threshold changes who is declined and so bears on accuracy and the risk assessment, unless the initial assessment foresaw a threshold range. Those readings of (b) and (c) are *interpretation*. The structure gives Quillmere a design strategy, labelled as *interpretation, counsel to re-check*:

- **Pre-determine the retrain envelope.** If the initial conformity assessment plans the quarterly retrain and the technical documentation describes it (same features, same model family, the data window, the test plan and thresholds a new version must meet), a retrain that stays inside the envelope is a pre-determined change. Whether a quarterly offline retrain is a system that "continue[s] to learn after being placed on the market" within the second subparagraph is itself a question of interpretation. One reading says yes (the system's parameters change in service); another says the subparagraph is about online learning. A provider that relies on it should say so and record why. *Interpretation:* the first limb of Art. 3(23) and the Art. 43(4) carve-out point the same way, so a retrain the initial conformity assessment planned is not a substantial modification under the definition whatever the answer; the "continues to learn" question decides only whether the second subparagraph's express carve-out, tied to the technical documentation, applies as well.
- **Name the triggers that take a change outside the envelope**: new features or data sources, a new model family, a change of intended purpose, a change to the decision thresholds that alters who is automatically declined. Each trigger sends the change to a documented substantial-modification analysis that applies both limbs of Art. 3(23).
- **Decide who decides.** Art. 17(1)(a) puts "procedures for the management of modifications" into the quality management system ([[src:eu-ai-act-2024-1689|Art. 17(1)]]).

For the retail partners the same analysis protects them. A partner that retrains Quillmere's model on its own customers, or changes the thresholds Quillmere recommends, may make a substantial modification and become the provider (Week 2, Lesson 2).

## Policy debates to keep in view

- **Should the law pick the fairness metric?** The AI Act leaves the choice of metrics and thresholds to the provider (Art. 9(8)). One side: fairness definitions conflict (Week 1, Lesson 2), and only the context can choose between them. The other: leaving the choice to the regulated firm lets it pick the metric it passes. Is "prior defined" enough of a safeguard?
- **Special-category data for fairness.** Art. 4a resolves a real dilemma in favour of processing sensitive data under strict conditions. Take the strongest privacy objection (a new store of ethnic-origin data is itself a risk) and the strongest equality objection (without the data, discrimination is invisible).
- **Pre-determined change.** Letting providers pre-authorise future changes avoids a new assessment every quarter. It also lets a provider write a wide envelope once and never look again. What should an authority ask to see?

## Summary

Art. 10(2) to (4) set the data-governance practices and quality criteria for training, validation and testing data, now framed by Art. 10(1) as replaced and Art. 4a(1) ([[src:eu-ai-omnibus-2026-1744|Art. 1(9)]]). The GDPR applies to the same data: purpose limitation, minimisation and accuracy (Art. 5(1)), accountability (Art. 5(2)), compatibility of further processing (Art. 6(4)), the special-categories prohibition (Art. 9(1)-(2)), data protection by design (Art. 25(1)) and tested security (Art. 32(1)). Art. 4a, inserted by 2026/1744 Art. 1(6), permits special-category processing for bias detection and correction only where strictly necessary and under six cumulative conditions; it is a permission, not a duty. Testing is done against metrics and thresholds defined in advance (Art. 9(8)), for accuracy, robustness and cybersecurity (Art. 15). The Act names no metric, and a credit model's test plan should cover discrimination, calibration, subgroup performance, drift, robustness, security and explanation stability. A release passes gates for data, tests, documentation (Art. 11(1) as replaced; Annex IV setting the minimum content), instructions for use (Art. 13(3)), internal-control conformity assessment for Annex III points 2-8 (Art. 43(2)), registration (Art. 49(1)) and sign-off. A substantial modification needs a new conformity assessment (Art. 43(4)) and can make a deployer the provider (Art. 25(1)(b)). Pre-determined changes for systems that continue to learn do not count, and how far that covers a quarterly retrain is a question of interpretation.
