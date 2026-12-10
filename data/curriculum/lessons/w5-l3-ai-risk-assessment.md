---
slug: w5-l3-ai-risk-assessment
week: 5
order: 3
title: "Assessing AI risk: likelihood and severity, stakeholders, mitigation and risk appetite, and AI Act Art. 9 as the legal requirement"
track: t4-governance
competencies: [GOVERNANCE_DESIGN, OPERATIONAL_COMPLIANCE, LEGAL_ANALYSIS, TECHNICAL_UNDERSTANDING]
estimatedMinutes: 120
prerequisites:
  - "Lessons 5.1 and 5.2 (the AI RMF's account of risk and tolerance; what standards can and cannot presume)."
  - "Week 1, Lesson 2 (error, bias, proxies and distribution shift)."
objectives:
  - "Run identify, analyse, evaluate and treat for one system, and say which step each part of AI Act Art. 9(2) requires."
  - "Use a likelihood-by-severity matrix honestly: write anchors for each level, calibrate scorers, and avoid the aggregation and arithmetic traps of ordinal scales."
  - "Keep risk to the organisation apart from risk to persons' health, safety and fundamental rights, and explain why an organisation's risk appetite does not settle whether a residual risk is legally 'acceptable'."
  - "Apply the mitigation order of Art. 9(5) and the testing rule of Art. 9(8) to QPD Engine, and build a stakeholder map that finds the people a risk register usually misses."
primaryReadings:
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 3(2); Art. 3(12)-(13); Art. 9(1)-(10)", note: "Official Journal text, verified in the library (Art. 9 by an agent check on 10 December 2026, counsel to re-check). Art. 9 is unchanged by Regulation (EU) 2026/1744." }
  - { sourceId: nist-ai-rmf-1-0, pinpoint: "Part 1 §1; Part 2 §5", note: "Risk, measurement, tolerance and prioritisation (Part 1); MAP 1.5, MAP 5.1, MEASURE 1.1 and MANAGE 1.2-1.4 (Part 2)." }
  - { sourceId: oecd-ai-classification-framework-2022, pinpoint: "Box 5", note: "Scale, scope and optionality as criteria for the level of risk." }
secondaryReadings:
  - { sourceId: iso-iec-23894-2023, pinpoint: "Metadata", note: "Guidance on AI risk management. UNVERIFIED in this library: metadata only; study a licensed copy." }
  - { sourceId: nist-ai-600-1, pinpoint: "Sec. 3", note: "GV-1.3-002: minimum thresholds for performance or assurance criteria in go/no-go decisions." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 35(7)", note: "The DPIA's assessment of 'the risks to the rights and freedoms of data subjects'." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(40)", note: "When Art. 9 applies to an Annex III system: 2 December 2027." }
provisions:
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 3(2)", why: "'Risk' is the combination of the probability of an occurrence of harm and the severity of that harm." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 3(12)-(13)", why: "Intended purpose and reasonably foreseeable misuse: the two conditions under which Art. 9(2) requires risks to be estimated." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 9(1)-(2)", why: "A risk management system as 'a continuous iterative process planned and run throughout the entire lifecycle', with four steps." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 9(3)-(4)", why: "Which risks Art. 9 concerns (those the provider can mitigate or eliminate by design or information) and how measures interact." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 9(5)", why: "Residual risk must be 'judged to be acceptable'; the order of measures: design, then mitigation and control, then information and training." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 9(6)-(8)", why: "Testing 'against prior defined metrics and probabilistic thresholds that are appropriate to the intended purpose', before placing on the market." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 9(9)-(10)", why: "Persons under 18 and other vulnerable groups; combining Art. 9 with risk processes required by other Union law." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 72(1)-(2)", why: "Post-market monitoring feeds the risk management system (Art. 9(2)(c))." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 27(1)", why: "The deployer's FRIA asks for the categories of persons affected and 'the specific risks of harm likely to have an impact' on them." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(40)", why: "Chapter III, Sections 1-3, Art. 9 included, apply to Annex III systems from 2 December 2027." }
  - { sourceId: nist-ai-rmf-1-0, pinpoint: "Part 1 §1", why: "The Framework does not prescribe risk tolerance; measurement may 'fail to account for differences in affected groups and contexts'." }
  - { sourceId: nist-ai-rmf-1-0, pinpoint: "Part 2 §5", why: "MAP 5.1 (likelihood and magnitude of each impact), MANAGE 1.3 (mitigating, transferring, avoiding or accepting) and MANAGE 1.4 (residual risk documented)." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 35(7)", why: "The DPIA's risk assessment is a risk to the rights and freedoms of data subjects, not to the controller." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Annex IV", why: "Not yet verified in this library (agent proposal awaiting the owner's sign-off): the technical documentation, which records the risk management system. Do not state its content until you have read and recorded the text.", unverifiedShown: true }
socraticQuestions:
  - "Before reading on: Quillmere's risk register scores 'proxy discrimination' at likelihood 4, severity 4. What would you need to know to agree or disagree with each number? Who should be in the room when they are set?"
  - "Is the likelihood of wrongful decline the same number for every applicant? If not, whose likelihood belongs in the register?"
  - "Quillmere's board approves a risk appetite of 'medium' for model risk. A residual risk to thin-file applicants scores 'medium'. Is it therefore acceptable under Art. 9(5)? What else would you need?"
  - "Art. 9(5) puts design changes before information to deployers. Why that order? Give an example where informing the deployer would be cheaper and less protective."
  - "A risk is 'treated' when a control is linked to it. Is it?"
exercises:
  - { id: w5-l3-ex1, title: "A stakeholder map for QPD Engine", prompt: "Draw a stakeholder map for QPD Engine as of today. Include at least: applicants who are approved, declined automatically, priced up, or reviewed by an underwriter; thin-file applicants; the two retail partners and their checkout customers, whom Quillmere's PD scores without a Quillmere relationship; underwriters; Quillmere's model-risk, compliance and complaints staff; the transaction-categoriser and chat-model vendors; and the authorities with a stake (data protection, consumer credit, AI Act market surveillance). For each, record: how the system affects them; whether they can see, contest or opt out of it (the OECD's 'optionality'); what they know that Quillmere does not; and how Quillmere would hear from them (NIST GOVERN 5.1, MAP 5.2, MEASURE 3.3). Mark the stakeholders the current risk register does not mention." }
  - { id: w5-l3-ex2, title: "Scale anchors and the Quillmere risk register (case Exercise 3b)", prompt: "Do Exercise 3b in the Compliance Lab (Cases → Quillmere Credit, 'Exercise 3b — Stakeholder map and risk assessment for QPD Engine'). First write anchors for each of the five likelihood and five severity levels the app uses (Rare to Almost certain; Negligible to Severe), so that two scorers would agree; then score the unscored row, re-score the scored rows with reasons, and correct any status the linked control does not support. Write your answer before you read the rubric: it is the marking guide." }
  - { id: w5-l3-ex3, title: "Drafting: the risk management procedure clause", prompt: "Draft the section of Quillmere's risk management procedure for QPD Engine that implements Art. 9(2), (5) and (8) (about 600 words, numbered clauses). It must: say who owns each of the four steps in Art. 9(2) and how post-market data reach step (c); define how residual risk is judged acceptable and by whom, distinguishing risk to applicants' fundamental rights from risk to Quillmere; state the order of measures in Art. 9(5); and require that the metrics and probabilistic thresholds for each test are written down and approved before the test is run, with an example for QPD Engine (for example a maximum difference in false-decline rates between applicant segments). Mark every place where your clause goes beyond what Art. 9 requires, and every interpretation." }
quizId: w5-l3-quiz
---

## From method to legal duty

Lessons 1 and 2 dealt with frameworks and standards that describe risk management. This lesson does it, on QPD Engine, and reads the legal requirement beside the method. The AI Act requires providers of high-risk AI systems to run a risk management system (Art. 9), and the case pack's draft impact assessment has a risk register with four rows, three of them scored and all of them questionable. The week's skills meet here: NIST's vocabulary, the honest use of scores, and the provisions that decide what "acceptable" means.

Everything below is stated as of 10 December 2026. AI Act Art. 9 was read verbatim in the Official Journal and the consolidated text by an agent on 10 December 2026 and recorded as verified, counsel to re-check; Regulation (EU) 2026/1744 does not amend it. For QPD Engine, an Annex III point 5(b) system, Chapter III, Sections 1 to 3, Art. 9 included, apply from 2 December 2027 ([[src:eu-ai-omnibus-2026-1744|Art. 1(40)]]). The method below is good practice now and a legal duty then. The library holds ISO/IEC 23894 (guidance on AI risk management) as metadata only, **UNVERIFIED**; this lesson does not describe its content.

## 1. The legal frame: Art. 9 and its definitions

**Risk.** "'Risk' means the combination of the probability of an occurrence of harm and the severity of that harm" ([[src:eu-ai-act-2024-1689|Art. 3(2)]]). Two factors, both about harm. That is the frame the app's 5 × 5 matrix implements.

**The system.** "A risk management system shall be established, implemented, documented and maintained in relation to high-risk AI systems" ([[src:eu-ai-act-2024-1689|Art. 9(1)]]). It is "a continuous iterative process planned and run throughout the entire lifecycle of a high-risk AI system, requiring regular systematic review and updating", with four steps ([[src:eu-ai-act-2024-1689|Art. 9(2)]]):

> "(a) the identification and analysis of the known and the reasonably foreseeable risks that the high-risk AI system can pose to health, safety or fundamental rights when the high-risk AI system is used in accordance with its intended purpose;
> (b) the estimation and evaluation of the risks that may emerge when the high-risk AI system is used in accordance with its intended purpose, and under conditions of reasonably foreseeable misuse;
> (c) the evaluation of other risks possibly arising, based on the analysis of data gathered from the post-market monitoring system referred to in Article 72;
> (d) the adoption of appropriate and targeted risk management measures designed to address the risks identified pursuant to point (a)."

Two defined terms do the work in (a) and (b). **Intended purpose** is "the use for which an AI system is intended by the provider, including the specific context and conditions of use, as specified in the information supplied by the provider in the instructions for use, promotional or sales materials and statements, as well as in the technical documentation"; **reasonably foreseeable misuse** is "the use of an AI system in a way that is not in accordance with its intended purpose, but which may result from reasonably foreseeable human behaviour or interaction with other systems, including other AI systems" ([[src:eu-ai-act-2024-1689|Art. 3(12)-(13)]]). Note the consequence: a provider defines its own intended purpose, including through its sales materials, and is then answerable for misuse that human behaviour makes foreseeable. Quillmere recommends thresholds to its retail partners; a partner that applies them to a different product, or a population Quillmere never trained on, is a foreseeable-misuse question Quillmere must estimate.

**Scope.** "The risks referred to in this Article shall concern only those which may be reasonably mitigated or eliminated through the development or design of the high-risk AI system, or the provision of adequate technical information" ([[src:eu-ai-act-2024-1689|Art. 9(3)]]). *Interpretation:* Art. 9 is the provider's process, limited to what the provider can act on; risks that arise from how a particular deployer uses the system belong primarily in the deployer's own assessments (the FRIA in Art. 27(1), the DPIA in GDPR Art. 35). Quillmere is both provider and deployer of QPD Engine, so it owes both and must not let a risk fall between them.

**Measures interact.** Measures must "give due consideration to the effects and possible interaction resulting from the combined application of the requirements set out in this Section" ([[src:eu-ai-act-2024-1689|Art. 9(3)-(4)]]). Dropping a postcode feature to reduce proxy discrimination may reduce accuracy (Art. 15) and change what the explanation tool shows (Art. 13): treat that trade-off as part of the risk decision, not as a side effect.

**Acceptability and the order of measures.** Measures must be "such that the relevant residual risk associated with each hazard, as well as the overall residual risk of the high-risk AI systems is judged to be acceptable" ([[src:eu-ai-act-2024-1689|Art. 9(5)]]). In choosing them, the following "shall be ensured":

> "(a) elimination or reduction of risks identified and evaluated pursuant to paragraph 2 in as far as technically feasible through adequate design and development of the high-risk AI system;
> (b) where appropriate, implementation of adequate mitigation and control measures addressing risks that cannot be eliminated;
> (c) provision of information required pursuant to Article 13 and, where appropriate, training to deployers."

And "due consideration shall be given to the technical knowledge, experience, education, the training to be expected by the deployer, and the presumable context in which the system is intended to be used".

**Testing.** Systems "shall be tested for the purpose of identifying the most appropriate and targeted risk management measures", and testing "shall ensure that high-risk AI systems perform consistently for their intended purpose"; it may include testing in real-world conditions under Art. 60; and "the testing of high-risk AI systems shall be performed, as appropriate, at any time throughout the development process, and, in any event, prior to their being placed on the market or put into service. Testing shall be carried out against prior defined metrics and probabilistic thresholds that are appropriate to the intended purpose of the high-risk AI system" ([[src:eu-ai-act-2024-1689|Art. 9(6)-(8)]]).

**Vulnerable groups and other regimes.** Providers "shall give consideration to whether in view of its intended purpose the high-risk AI system is likely to have an adverse impact on persons under the age of 18 and, as appropriate, other vulnerable groups"; and providers already subject to internal risk-management requirements under other Union law may combine the Art. 9 aspects with those procedures ([[src:eu-ai-act-2024-1689|Art. 9(9)-(10)]]). For a lender, Art. 9(10) is the hook for integrating AI risk into existing model-risk management, as NIST's Part 1 also recommends.

**Feedback from the field.** The post-market monitoring system "shall actively and systematically collect, document and analyse relevant data which may be provided by deployers or which may be collected through other sources on the performance of high-risk AI systems throughout their lifetime" ([[src:eu-ai-act-2024-1689|Art. 72(1)-(2)]]). Those data feed Art. 9(2)(c). A monitoring dashboard that cannot see segments cannot feed a risk process that must find segment harms.

The record that documents all this is the technical documentation, whose content Annex IV sets out. Annex IV is **not yet verified in the library**; its content is not stated here.

## 2. Identify, analyse, evaluate, treat

The four steps of Art. 9(2) map onto the classic risk cycle that ISO 31000, quoted by NIST, calls "coordinated activities to direct and control an organization with regard to risk" ([[src:nist-ai-rmf-1-0|Part 1 §1]]), and onto the NIST Core ([[src:nist-ai-rmf-1-0|Part 2 §5]]):

| Step | Art. 9 | NIST Core | Output for QPD Engine |
|---|---|---|---|
| Identify | 9(2)(a): known and reasonably foreseeable risks to health, safety or fundamental rights in intended use | MAP 1.1 (context, laws, settings), MAP 5.1 (impacts) | A hazard list per stakeholder group, including proxies, special-category inferences, no contest route, partner use |
| Analyse | 9(2)(a)-(b): analysis; estimation in intended use and foreseeable misuse | MAP 5.1 ("likelihood and magnitude of each identified impact"), MEASURE 1.1, 2.3, 2.11 | Likelihood and severity per hazard and per affected group, with the evidence used |
| Evaluate | 9(2)(b)-(c); 9(5) acceptability | MANAGE 1.1-1.2, MAP 1.5 (tolerances) | A decision per risk: acceptable, treat, or stop |
| Treat | 9(2)(d), 9(5)(a)-(c) | MANAGE 1.3 ("mitigating, transferring, avoiding, or accepting"), 1.4 (residual risk documented) | Measures in the 9(5) order; residual risk recorded and approved |
| Repeat | 9(2) "continuous iterative"; 9(2)(c) and Art. 72 | MEASURE 3.1, MANAGE 4.1 | Triggers for re-assessment: retraining, new partner, new market, incident |

The table is the lab's alignment, which is **interpretation**: the NIST functions are not legal steps, and the legal steps do not require NIST's vocabulary.

## 3. Scales: how to make a 5 × 5 matrix honest

The Compliance Lab's risk register scores likelihood and severity from 1 to 5. Likelihood levels are labelled Rare, Unlikely, Possible, Likely and Almost certain; severity levels Negligible, Minor, Moderate, Major and Severe. The register multiplies the two and shades the matrix by band (low below 5, medium from 5, high from 10, very high from 20). That is a common design, and it fails in predictable ways. Five rules.

**Rule 1: anchor every level in words a second scorer can apply.** "Likely" means nothing until you say *per what*. For QPD Engine, anchor likelihood as an expected frequency over a stated population and period (for example, "Likely: occurs for more than 1 in 100 applicants in a segment per quarter") and severity on the harm to a person (for example, "Major: a wrongful decline or a materially higher price for credit the person needed, reversible only by complaint; Severe: exclusion from credit with lasting effect, or disclosure of special-category data"). Write the anchors before scoring. Exercise 2 asks you to.

**Rule 2: score per affected group, not per system.** NIST warns that measurement approaches can "fail to account for differences in affected groups and contexts" ([[src:nist-ai-rmf-1-0|Part 1 §1]]). A wrongful-decline rate that is rare overall can be likely for thin-file applicants. *Interpretation:* where the hazard is a disparity, the likelihood that belongs in the register is the likelihood for the group that bears it, and the register should say which group that is. Aggregate-only monitoring, which is Quillmere's, makes the group-level likelihood unknowable, and NIST is explicit that unknown is not low: "the inability to appropriately measure AI risks does not imply that an AI system necessarily poses either a high or low risk".

**Rule 3: do not over-read the product.** Likelihood and severity are ordinal scales: the gap between 2 and 3 is not the gap between 4 and 5, so a score of 12 (3 × 4) and a score of 12 (4 × 3) can describe very different risks. *Interpretation (a technical point, not law):* use the product to sort, never to net one risk against another, and never let a high-severity, low-likelihood harm to rights disappear into a "medium" band. Many organisations add a rule that any risk at severity 5 is escalated whatever its likelihood.

**Rule 4: calibrate.** Have two people score the same rows independently, compare, and record the disagreements and how they were resolved. Calibration is the cheapest test that a scale works.

**Rule 5: separate inherent from residual.** The register has fields for both. Inherent risk is scored before treatment, residual after; NIST calls residual risk "risk remaining after risk treatment" and asks that negative residual risks to "downstream acquirers of AI systems and end users" be documented (MANAGE 1.4, [[src:nist-ai-rmf-1-0|Part 2 §5]]). A register with only one score cannot show that a measure did anything.

**Severity anchors from the OECD.** Box 5 of the OECD classification framework lists three typical criteria for the level of risk: "Scale, i.e. seriousness of adverse impacts (and probability)", "Scope, i.e. breadth of application, such as the number of individuals that are or will be affected", and "Optionality, i.e. degree of choice as to whether to be subject to the effects of an AI system" ([[src:oecd-ai-classification-framework-2022|Box 5]]). Use scale for severity, scope to decide whether a risk is systemic (both partners' customers, every applicant), and optionality as an aggravating factor: an applicant who cannot avoid being scored, and has no route to contest a decline, bears more of the risk.

## 4. Risk to whom? The organisation and the person

Art. 9(2)(a) speaks of risks "to health, safety or fundamental rights". The FRIA asks for "the specific risks of harm likely to have an impact on the categories of natural persons or groups of persons" affected ([[src:eu-ai-act-2024-1689|Art. 27(1)]]), and the DPIA for "an assessment of the risks to the rights and freedoms of data subjects" ([[src:eu-gdpr-2016-679|Art. 35(7)]]). None of these is a risk to the organisation.

Most enterprise risk registers, by contrast, score risk to the organisation: fines, losses, reputation. Both are legitimate. The error is mixing them in one score. A wrongful decline costs Quillmere one lost customer and costs the applicant access to credit; a regulatory fine is severe for Quillmere and invisible to the applicant. *Interpretation:* keep two axes, or two registers linked row by row: the Art. 9, FRIA and DPIA assessments score harm to persons; the enterprise register scores consequences to Quillmere, including the legal exposure that the first register creates.

**Risk appetite is not legal acceptability.** NIST is clear that the AI RMF "does not prescribe risk tolerance", that tolerance "can be influenced by legal or regulatory requirements", and that organisations "should follow existing regulations and guidelines for risk criteria, tolerance, and response" ([[src:nist-ai-rmf-1-0|Part 1 §1]]). Art. 9(5) requires residual risk to be "judged to be acceptable" and does not hand that judgement to the board's appetite statement. *Interpretation, counsel to re-check:* "acceptable" in Art. 9(5) is a legal standard, read with the Regulation's purpose of protecting health, safety and fundamental rights, and it is the provider's judgement that a market surveillance authority can review; a residual risk of discrimination that would breach equality or consumer-credit law cannot be "acceptable" however low the board's appetite threshold is set. The board's appetite still matters: it decides how much Quillmere spends on going *beyond* the legal floor.

**Who may accept a residual risk?** NIST's GOVERN 2.3 asks that "executive leadership of the organization takes responsibility for decisions about risks associated with AI system development and deployment". For risks to applicants' rights, a sound design gives acceptance to a named executive, on a documented record, after the compliance and data-protection functions have given their view, and never to the model owner alone. That is governance design, not law; Week 6 turns it into controls.

## 5. Treatment: the order of measures, and what "transfer" does

NIST lists four responses: "mitigating, transferring, avoiding, or accepting" (MANAGE 1.3, [[src:nist-ai-rmf-1-0|Part 2 §5]]). Art. 9(5) is narrower and ordered: first eliminate or reduce by design "in as far as technically feasible", then mitigation and control for what cannot be eliminated, then information to deployers and training. Two consequences for Quillmere.

- **Transfer does not reduce risk to persons.** An indemnity from the transaction-categoriser vendor moves the *financial* consequence of a mislabelled "healthcare" transaction to the vendor. It does nothing for the applicant whose special-category data fed a score. *Interpretation:* for Art. 9 purposes a transfer is not a risk management measure at all; it belongs in the enterprise register.
- **Information is the last resort, not the first.** Telling the retail partners that "scores are less reliable for thin-file applicants" is a measure under Art. 9(5)(c). It comes after asking whether the model can be made reliable for them (design) or whether such cases can be routed to an underwriter (control). Avoidance is also open: NIST says that where risks are unacceptable "development and deployment should cease in a safe manner until risks can be sufficiently managed" ([[src:nist-ai-rmf-1-0|Part 1 §1]]).

**Testing against prior defined metrics.** Art. 9(8) requires the metrics and probabilistic thresholds to be defined *before* the test and to be appropriate to the intended purpose. NIST AI 600-1 makes the same move for generative systems: "Establish minimum thresholds for performance or assurance criteria and review as part of deployment approval ('go/'no-go') policies, procedures, and processes" (GV-1.3-002, [[src:nist-ai-600-1|Sec. 3]]). For QPD Engine, appropriate metrics would include discrimination and calibration by segment, false-decline rates by group, and stability across retrainings, each with a threshold approved in advance. *Interpretation:* a metric chosen after seeing the results, or a single overall AUC, would not meet "prior defined ... appropriate to the intended purpose" for a system whose known hazards are segment-specific. Note what the law does not do: it does not set the threshold. That is the provider's decision, which it must be able to justify.

## 6. Worked example: Quillmere's risk register

The case pack's draft register for QPD Engine has four rows. Read them with the rules above.

- **Proxy discrimination** (postcode aggregates and transaction categories acting as proxies for nationality, ethnic origin or age). Scored 4 × 4, status open, **no owner**. The score may be right; it is unexplained. Which group, which proxy, what evidence? A risk with no owner is a risk nobody is treating.
- **Inferred special-category data** (transaction categories revealing health, donations or trade-union dues). **Unscored**, status draft, no owner. This is the row Exercise 3b asks you to score. Ask the scale questions: who is affected (every applicant who shares open-banking data), how severe (special-category disclosure is at the top of most severity anchors), how likely (the categoriser labels every transaction, and Quillmere does not know how it was trained).
- **Segment degradation** (performance degrades for under-represented segments, unseen because monitoring is aggregate-only). Scored 3 × 3, owner Model Risk, status **treated**, linked to the monthly performance dashboard. The dashboard reports overall approval and default rates only. It cannot detect the hazard it is linked to, so the risk is not treated, and the "treated" status is the more serious error, because it stops anyone from looking. Under Art. 72(2) the post-market monitoring system must collect data that "allow the provider to evaluate the continuous compliance" of the system; under Art. 9(2)(c) those data must feed the risk process. Neither works if the monitoring is blind to segments.
- **No contest route** (automatic declines above 18% PD are never reviewed, and applicants cannot contest them or obtain an explanation). Scored 4 × 4, owner DPO, open. Correctly flagged; the treatment lies in design (route some declines to review), control (a contest process) and information, in that order.

What is missing is as instructive: no row for the Help Assistant's confabulated explanations (Lesson 1); none for the partners' use of the PD and recommended thresholds; none for underwriters' automation bias at a three-minute median review; none for the fraud screen's automatic declines, which use the same email. A stakeholder map (Exercise 1) finds most of them.

## Policy debates to keep in view

- **Can rights be scored?** Critics of risk-based regulation argue that fundamental rights are not quantities to be traded against probabilities: a discriminatory decision is wrong however rare. Defenders answer that every regulator allocates scarce attention, and scoring makes that allocation visible and contestable. Write the strongest version of the critic's case, then say how Art. 9's "acceptable" residual risk could accommodate it.
- **Who sets acceptability?** Art. 9(5) leaves the judgement to the provider, subject to review. Should the law set thresholds (as prudential regulation does for capital), leave them to standards, or leave them to providers? What does Art. 9(8)'s "prior defined" requirement achieve if the provider defines the metric?
- **Precaution and innovation.** NIST tells organisations to stop where risks are unacceptable; the AI Act's prohibitions do the same for listed practices. Between them lies the large space of high-risk systems that may operate if residual risk is acceptable. Is that the right default, or should some uses of credit scoring carry a burden of proof on the provider before deployment?

## Summary

The AI Act defines risk as the combination of the probability and the severity of harm (Art. 3(2)) and requires providers of high-risk systems to run a lifecycle risk management system (Art. 9(1)-(2)): identify and analyse risks to health, safety or fundamental rights in intended use, estimate and evaluate them in intended use and reasonably foreseeable misuse (Art. 3(12)-(13)), evaluate post-market data (Art. 72), and adopt measures. Measures follow an order: design first, then mitigation and control, then information and training (Art. 9(5)); residual risk must be "judged to be acceptable", which is a legal standard and not the board's appetite; testing must use prior defined metrics and probabilistic thresholds appropriate to the intended purpose (Art. 9(8)). A 5 × 5 matrix is honest only with written anchors, group-level likelihoods, calibration, inherent and residual scores, and no netting of ordinal products. Keep risk to persons apart from risk to the organisation; transfer reduces neither the harm nor the Art. 9 risk. Quillmere's register shows the failures: an unowned high risk, an unscored special-category risk, and a "treated" status that rests on a dashboard blind to the harm it is meant to detect.
