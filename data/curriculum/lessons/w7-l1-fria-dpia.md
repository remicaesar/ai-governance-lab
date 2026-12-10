---
slug: w7-l1-fria-dpia
week: 7
order: 1
title: "FRIA and DPIA as one process: AI Act Art. 27 and GDPR Art. 35"
track: t5-compliance
competencies: [LEGAL_ANALYSIS, OPERATIONAL_COMPLIANCE, GOVERNANCE_DESIGN]
estimatedMinutes: 120
prerequisites:
  - "Week 2 (roles, Annex III point 5(b), Art. 6(3) and profiling)."
  - "Week 5, Lesson 3 (risk assessment method) and Week 6 (controls, monitoring and incidents)."
objectives:
  - "Determine who must carry out a fundamental rights impact assessment (AI Act Art. 27(1)) and who a data protection impact assessment (GDPR Art. 35(1), (3)), for one system with several deployers."
  - "Compare the required content of the two assessments element by element (Art. 27(1)(a)-(f) against GDPR Art. 35(7)(a)-(d)), and say what each covers that the other does not."
  - "Apply Art. 27(4) as replaced by Regulation (EU) 2026/1744 Art. 1(13): what cross-referencing a DPIA can and cannot do."
  - "Design one assessment process with two outputs: scoping, provider information (Art. 13, Art. 26(9)), consultation (GDPR Art. 35(2), (9)), sign-off, notification (Art. 27(3)), prior consultation (GDPR Art. 36(1)) and review triggers (Art. 27(2), GDPR Art. 35(11))."
  - "Transfer the method from a private lender (Quillmere) to a public body (Velderhaven)."
primaryReadings:
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 27(1)-(3); Art. 26(9); Art. 26(11); Art. 13(3)(b)", note: "Official Journal text. Art. 27(4) and (5) were replaced in 2026: read them in the amending act or the consolidated text." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(13); Art. 1(40)", note: "The replaced Art. 27(4) and (5) (cross-references to the DPIA), and the application dates in Art. 113." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 35(1)-(3), (7), (9), (11); Art. 36(1)", note: "When a DPIA is required, its minimum content, the advice of the data protection officer, the views of data subjects, review, and prior consultation." }
  - { sourceId: edpb-wp248-dpia, pinpoint: "Chapter III", note: "The criteria for processing 'likely to result in a high risk', including evaluation or scoring and automated decision-making, and the 'two criteria' rule of thumb." }
secondaryReadings:
  - { sourceId: edpb-wp251-automated-decisions, pinpoint: "Chapter IV", note: "Meaningful human involvement in decisions: relevant to Art. 27(1)(e) and to GDPR Art. 22." }
  - { sourceId: cjeu-c-634-21, pinpoint: "GDPR Art. 22(1)", note: "SCHUFA: a probability value that a third party 'draws strongly' on can be a decision under Art. 22(1)." }
  - { sourceId: cjeu-c-203-22, pinpoint: "GDPR Art. 15(1)(h)", note: "Dun & Bradstreet Austria: 'meaningful information about the logic involved' means the procedure and principles actually applied." }
  - { sourceId: iso-iec-42005-2025, pinpoint: "Metadata", note: "ISO/IEC 42005:2025, AI system impact assessment, as a comparator. Metadata only and UNVERIFIED in the library; the standard's text is not reproduced." }
provisions:
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 27(1)", why: "Before deploying, public bodies and private entities providing public services (for Art. 6(2) systems other than Annex III point 2) and deployers of Annex III points 5(b) and (c) systems assess the impact on fundamental rights; the assessment consists of elements (a)-(f)." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 27(2)", why: "The duty applies to the first use; similar earlier assessments or the provider's assessments may be relied on; the deployer updates the information when an element changes." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 27(3)", why: "Once performed, the deployer notifies the results to the market surveillance authority, submitting the filled-out template." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(13)", why: "Replaces Art. 27(4) and (5): where a DPIA already meets an obligation, the deployer may cross-reference its sections or include parts of it in the FRIA; the AI Office template shall allow this." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 26(9)", why: "Deployers use the information the provider gives under Art. 13 to carry out their DPIA." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 13(3)(b)", why: "The instructions for use state the system's characteristics, capabilities and limitations, including foreseeable circumstances that may lead to risks to fundamental rights and performance for specific groups." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 26(11)", why: "Deployers of Annex III systems that make or assist decisions about natural persons inform those persons that they are subject to the system." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Annex III point 5(b)", why: "Creditworthiness and credit scoring of natural persons, except systems used to detect financial fraud: the use that brings QPD Engine and its private deployers within Art. 27(1)." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Annex III point 5(a)", why: "Eligibility for essential public assistance benefits and services: the Velderhaven Eligibility Assistant." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(40)", why: "Chapter III, Sections 1-3, including Art. 27, apply to Annex III systems from 2 December 2027." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 35(1)", why: "A DPIA is carried out before processing likely to result in a high risk to the rights and freedoms of natural persons; one assessment may cover similar operations." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 35(3)", why: "A DPIA is required in particular for systematic and extensive evaluation based on automated processing, including profiling, on which decisions with legal or similarly significant effects are based." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 35(7)", why: "Minimum content: description and purposes, necessity and proportionality, risks to data subjects' rights and freedoms, and the measures envisaged." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 35(2)", why: "The controller seeks the advice of the data protection officer, where designated." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 35(9)", why: "Where appropriate, the controller seeks the views of data subjects or their representatives." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 35(11)", why: "Where necessary, a review at least when the risk represented by the processing changes." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 36(1)", why: "Prior consultation of the supervisory authority where the DPIA indicates a high risk in the absence of mitigating measures." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 22(1)", why: "The right not to be subject to a decision based solely on automated processing with legal or similarly significant effects." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 22(3)", why: "Where the contract or consent exception applies, safeguards include at least human intervention, expressing a point of view and contesting the decision." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 27(4)", why: "Requires update on this record: replaced by Regulation (EU) 2026/1744 Art. 1(13)(a). The original said the FRIA 'shall complement' the DPIA. Cite the amending provision.", unverifiedShown: true }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 35(4)", why: "The supervisory authorities' lists of processing that requires a DPIA. Not yet verified in this library: an agent proposal awaiting sign-off; content not stated.", unverifiedShown: true }
socraticQuestions:
  - "Before reading on: Quillmere already has a DPIA for QPD Engine. List three things a fundamental rights impact assessment would ask that a well-done DPIA would not."
  - "Two retail partners make their own credit decisions with Quillmere's PD. Who has to carry out a FRIA for those decisions: Quillmere, the partners, or both? Which words of Art. 27(1) decide it?"
  - "The 2026 amendment changed Art. 27(4). Is a FRIA that says 'see DPIA sections 3 to 5' for every element now enough? What would make it enough?"
  - "Art. 27(1)(d) tells the deployer to take into account the information the provider gives under Art. 13. Quillmere is its own provider. What does that do to the quality of its FRIA?"
  - "When does an impact assessment stop being true? Name the three events at Quillmere most likely to make the FRIA out of date."
exercises:
  - { id: w7-l1-ex1, title: "The element map", prompt: "Build a two-column table for QPD Engine: on the left the six elements of Art. 27(1)(a)-(f), on the right the four elements of GDPR Art. 35(7)(a)-(d). Draw a line wherever one assessment's section could be cross-referenced for the other under Art. 27(4) as replaced by 2026/1744 Art. 1(13), and write one sentence on each element that has no partner. Then mark, for each FRIA element, whether you can answer it from the Quillmere file or must ask someone, and whom." }
  - { id: w7-l1-ex2, title: "One process, two outputs", prompt: "Draft Quillmere's assessment procedure (one page): who triggers it (a new system, a retrain, a new partner, a new data source), who runs it, which provider information it starts from (Art. 13(3), Art. 26(9)), who must be consulted (the data protection officer under GDPR Art. 35(2); applicants or their representatives where appropriate under Art. 35(9)), who signs, when the market surveillance authority is notified (Art. 27(3)) and when the supervisory authority is consulted (GDPR Art. 36(1)), and the review triggers (Art. 27(2); GDPR Art. 35(11)). Mark which steps belong to the provider and which to the deployer." }
  - { id: w7-l1-ex3, title: "The audit report's impact assessment", prompt: "Complete QPD Engine's impact assessment in the Compliance Lab: answer each Art. 27(1) element from the file and record where the facts run out, and record the DPIA cross-references. This is the first part of Quillmere Exercise 5 (Cases → fintech credit scoring), the week's assignment; Lesson 7.2 gives the audit method for its second part. Generate the 'AI impact assessment (FRIA)' report and read its section on the DPIA against the original Art. 27(4) and the paragraph as replaced: what does the replacement let the deployer do that 'shall complement' did not, and which of your DPIA cross-references actually meet an Art. 27(1) element? Record what you find." }
  - { id: w7-l1-ex4, title: "Transfer: Velderhaven", prompt: "Do the Velderhaven fundamental rights impact assessment (Cases → public-sector benefits eligibility, Exercise 1, a Week 7 exercise with a marking guide). Write your covering note before you read the rubric. Then write five lines on what changed between Quillmere and Velderhaven: who is in scope of Art. 27(1) and why, which rights are engaged, and who holds the facts you are missing." }
quizId: w7-l1-quiz
---

## Two assessments, one system

Week 6 built QPD Engine's controls, tests, contracts and incident procedures. Before it goes into use after 2 December 2027, two assessments ask a different question: not "does the system work as designed?" but "what will its use do to the people it is used on?". The AI Act asks it through the fundamental rights impact assessment (FRIA) in Art. 27. The GDPR asks it, for personal data, through the data protection impact assessment (DPIA) in Art. 35. They overlap, they have different duty holders and different content, and since 2026 the AI Act lets the first borrow from the second. This lesson teaches them as one process with two outputs.

This lesson states the law as of 10 December 2026. Provisions cited with a link are **verified** in the library. Art. 27(2) and (3) and GDPR Arts. 35(2), (9), (11) and 36(1) were checked against the Official Journal by an agent on 10 December 2026 (counsel to re-check). The original Art. 27(4) and (5) are marked *requires update*, because Regulation (EU) 2026/1744 replaced them; the lesson cites the amending provision. The supervisory authorities' DPIA lists in GDPR Art. 35(4) are **not yet verified in the library**: they are named, and their content is not stated.

## 1. Who must assess

### 1.1 The FRIA: a deployer's duty, in two groups

"Prior to deploying a high-risk AI system referred to in Article 6(2), with the exception of high-risk AI systems intended to be used in the area listed in point 2 of Annex III, deployers that are bodies governed by public law, or are private entities providing public services, and deployers of high-risk AI systems referred to in points 5 (b) and (c) of Annex III, shall perform an assessment of the impact on fundamental rights that the use of such system may produce" ([[src:eu-ai-act-2024-1689|Art. 27(1)]]).

Read the sentence in two halves.

- **The public group.** Bodies governed by public law, and private entities providing public services, for any Annex III system except critical infrastructure (point 2). Velderhaven's social services department is the obvious case: its Eligibility Assistant evaluates eligibility for public assistance benefits, an Annex III point 5(a) use ([[src:eu-ai-act-2024-1689|Annex III point 5(a)]]).
- **The credit and insurance group.** Any deployer, public or private, of a point 5(b) system (creditworthiness and credit scoring, [[src:eu-ai-act-2024-1689|Annex III point 5(b)]]) or a point 5(c) system (life and health insurance pricing).

Three consequences for Quillmere follow from the text.

1. **The duty is the deployer's, not the provider's.** Quillmere is QPD Engine's provider and, for its own lending, its deployer. The FRIA is owed in the second capacity.
2. **Each deployer owes its own FRIA.** The two retail partners make their own credit decisions with Quillmere's PD and recommended thresholds. On the Week 2 analysis they are deployers of a point 5(b) system, so each must assess the impact of *its* use. Quillmere's FRIA does not discharge theirs. What it can do is help: a deployer "may, in similar cases, rely on previously conducted fundamental rights impact assessments or existing impact assessments carried out by provider" ([[src:eu-ai-act-2024-1689|Art. 27(2)]]). *Interpretation:* "rely on" lets a partner build on Quillmere's work. It does not let it skip the elements that are specific to its own processes, period of use and customers.
3. **The duty applies "prior to deploying".** For an Annex III system that means before first use after Chapter III, Sections 1-3 begin to apply, which for Annex III systems is 2 December 2027 ([[src:eu-ai-omnibus-2026-1744|Art. 1(40)]]). How the transitional rules treat a system already in use before then is a separate question. Art. 111(2) was replaced in 2026, and Week 2 Lesson 1 covers it.

### 1.2 The DPIA: a controller's duty

"Where a type of processing in particular using new technologies, and taking into account the nature, scope, context and purposes of the processing, is likely to result in a high risk to the rights and freedoms of natural persons, the controller shall, prior to the processing, carry out an assessment of the impact of the envisaged processing operations on the protection of personal data" ([[src:eu-gdpr-2016-679|Art. 35(1)]]). A DPIA is required "in particular" for "a systematic and extensive evaluation of personal aspects relating to natural persons which is based on automated processing, including profiling, and on which decisions are based that produce legal effects concerning the natural person or similarly significantly affect the natural person" ([[src:eu-gdpr-2016-679|Art. 35(3)]], point (a)).

Credit scoring is the paradigm case. The Article 29 Working Party's guidelines, endorsed by the EDPB, list nine criteria for "likely to result in a high risk". The first two are evaluation or scoring and automated decision-making with legal or similar significant effect. As a rule of thumb, processing that meets two criteria requires a DPIA ([[src:edpb-wp248-dpia|Chapter III]]). National supervisory authorities also publish lists of processing that requires a DPIA (Art. 35(4)). Those lists are **not yet verified in the library**, so check the list of the authority that supervises the controller before relying on it.

The DPIA follows the *controller*, not the deployer. For QPD Engine's direct lending, Quillmere is the controller. For the partners' decisions, the allocation of controllership is a question of fact this file does not answer. Each partner is at least the controller of its own decision. Whether Quillmere is a separate or joint controller of the scoring done through its API is the kind of fact Exercise 1 asks you to identify.

### 1.3 Why the two duties will usually fall on the same desk

For a credit lender the two triggers coincide in practice. A point 5(b) system is almost always a profiling system that supports decisions with legal or similarly significant effects. The Court of Justice held in *SCHUFA* that the automated establishment of a probability value can itself be a "decision" under Art. 22(1) where a third party "draws strongly" on it to establish, implement or terminate a contractual relationship ([[src:cjeu-c-634-21|GDPR Art. 22(1)]]). That reasoning maps directly onto a partner that applies Quillmere's PD to approve or decline at checkout. *Interpretation:* it also strengthens the case that the partners' use is "decision-making" for Art. 22, and so the case for a DPIA at the partners as well as at Quillmere.

## 2. What each assessment must contain

### 2.1 The two lists side by side

The FRIA "shall" consist of six elements ([[src:eu-ai-act-2024-1689|Art. 27(1)]], points (a)-(f)). The DPIA "shall contain at least" four ([[src:eu-gdpr-2016-679|Art. 35(7)]], points (a)-(d)).

| AI Act Art. 27(1) (FRIA) | GDPR Art. 35(7) (DPIA) | Where they meet, and where they do not |
|---|---|---|
| (a) "a description of the deployer's processes in which the high-risk AI system will be used in line with its intended purpose" | (a) "a systematic description of the envisaged processing operations and the purposes of the processing, including, where applicable, the legitimate interest pursued by the controller" | Close, but not the same. The FRIA describes the *business process* the system sits in (application, underwriting, pricing, collections). The DPIA describes the *processing operations* and their purposes. |
| (b) "a description of the period of time within which, and the frequency with which, each high-risk AI system is intended to be used" | none | FRIA only. For QPD Engine: continuous use, on every application, with quarterly retrains. |
| (c) "the categories of natural persons and groups likely to be affected by its use in the specific context" | (part of (c): "the rights and freedoms of data subjects") | The FRIA asks about *groups*, including people who are not data subjects of this processing (for example, a household that depends on the applicant). |
| (d) "the specific risks of harm likely to have an impact on the categories of natural persons or groups of persons identified pursuant to point (c) of this paragraph, taking into account the information given by the provider pursuant to Article 13" | (c) "an assessment of the risks to the rights and freedoms of data subjects referred to in paragraph 1" | They overlap most here. The FRIA's risks reach every fundamental right (non-discrimination, access to services, an effective remedy), not only data protection, and must use the provider's Art. 13 information. |
| (e) "a description of the implementation of human oversight measures, according to the instructions for use" | (inside (d), as a safeguard) | The FRIA asks how the *provider's* oversight design is actually implemented by this deployer. |
| (f) "the measures to be taken in the case of the materialisation of those risks, including the arrangements for internal governance and complaint mechanisms" | (d) "the measures envisaged to address the risks, including safeguards, security measures and mechanisms to ensure the protection of personal data and to demonstrate compliance with this Regulation" | The FRIA looks *after* the harm (what you do when it happens, and how people complain). The DPIA looks *before* it (what you do so that it does not happen). |
| none | (b) "an assessment of the necessity and proportionality of the processing operations in relation to the purposes" | DPIA only. The necessity test (do you need open-banking transaction data, and all 240 features?) has no FRIA counterpart. |

Two asymmetries matter most. The FRIA has no necessity-and-proportionality element, so it does not ask whether the system should be used at all. *Interpretation:* that question still has to be asked, and in the EU it is asked through the GDPR. The DPIA, for its part, is anchored in the protection of *personal data*. A FRIA finding such as "postcode-cluster proxies reduce access to credit for a group" is a fundamental-rights finding first. It is a data-protection finding only in so far as it is framed as a risk arising from the processing.

### 2.2 What the provider must give the deployer

Both assessments depend on information the deployer cannot produce alone. The FRIA's risk element is assessed "taking into account the information given by the provider pursuant to Article 13" ([[src:eu-ai-act-2024-1689|Art. 27(1)]], point (d)). Separately, "deployers of high-risk AI systems shall use the information provided under Article 13 of this Regulation to comply with their obligation to carry out a data protection impact assessment under Article 35 of Regulation (EU) 2016/679" ([[src:eu-ai-act-2024-1689|Art. 26(9)]]). The instructions for use must state, among other things, the system's intended purpose, its accuracy, "any known or foreseeable circumstance, related to the use of the high-risk AI system in accordance with its intended purpose or under conditions of reasonably foreseeable misuse, which may lead to risks to the health and safety or fundamental rights", and, "when appropriate, its performance regarding specific persons or groups of persons on which the system is intended to be used" ([[src:eu-ai-act-2024-1689|Art. 13(3)(b)]]).

For Quillmere this closes a loop from Week 6. Its partners' assessments are only as good as Quillmere's instructions for use. Quillmere's own FRIA is only as good as its own testing by subgroup, because as its own provider it supplies the Art. 13 information to itself. A FRIA that says "no group-specific risks identified" on top of a monthly aggregate dashboard records an absence of evidence, not evidence of absence.

## 3. Art. 27(4) after 2026: cross-reference, not complement

The original Art. 27(4) said that, where an obligation in Art. 27 was already met through a DPIA, the FRIA "shall complement" that DPIA. That paragraph was replaced in 2026, and the record marks the original *requires update*. The new text reads: "If any of the obligations laid down in this Article is already met through the data protection impact assessment conducted pursuant to Article 35 of Regulation (EU) 2016/679 or Article 27 of Directive (EU) 2016/680, the deployer may, when conducting the fundamental rights impact assessment referred to in paragraph 1 of this Article, include cross-references to the relevant sections of that data protection impact assessment or include relevant parts thereof in the fundamental rights impact assessment" ([[src:eu-ai-omnibus-2026-1744|Art. 1(13)]], point (a)). Paragraph 5, also replaced, requires the AI Office's questionnaire template to allow such cross-references "where relevant" (point (b)).

What changed, and what did not:

- **The condition is unchanged.** Cross-referencing is allowed only where an obligation is "already met" through the DPIA. A DPIA section that does not meet the FRIA element cannot be cross-referenced for it.
- **The method is now explicit.** Instead of a FRIA that "complements" the DPIA, the deployer may point to the DPIA's sections or copy parts of it into the FRIA. *Interpretation:* the change is about form and avoiding duplicate work. It does not relax what the FRIA must contain, because paragraph 1 still lists the same six elements.
- **The burden of the match is the deployer's.** A cross-reference is a claim that a DPIA section answers an Art. 27(1) element. An auditor (Lesson 7.2) will test that claim element by element.

So the Velderhaven project board's note, "Our 2025 DPIA is the fundamental rights impact assessment", fails twice. A DPIA does not cover element (b), or (e) as applied to this deployer's oversight, or the complaint mechanisms in (f). And a DPIA of 2025 cannot have taken into account how the systems have been used since.

## 4. Running them as one process

*Good practice, not law:* the efficient design is one assessment workflow that produces two documents, each meeting its own legal minimum, with cross-references in the FRIA only where the DPIA section really does the work.

1. **Trigger and scope.** A new high-risk system or a new deployment, and every event that may change an element. The FRIA applies "to the first use", and the deployer updates it when any element "has changed or is no longer up to date" ([[src:eu-ai-act-2024-1689|Art. 27(2)]]). The DPIA is reviewed "at least when there is a change of the risk represented by processing operations" ([[src:eu-gdpr-2016-679|Art. 35(11)]]). For QPD Engine the predictable triggers are a quarterly retrain, a new partner, a new data source and a change of thresholds.
2. **Facts and provider information.** Start from the instructions for use (Art. 13(3)), the test results by subgroup and the monitoring data. For a partner, these come from Quillmere. For Quillmere, they come from its own model team.
3. **Consultation.** "The controller shall seek the advice of the data protection officer, where designated, when carrying out a data protection impact assessment" ([[src:eu-gdpr-2016-679|Art. 35(2)]]). "Where appropriate, the controller shall seek the views of data subjects or their representatives on the intended processing" ([[src:eu-gdpr-2016-679|Art. 35(9)]]). *Interpretation:* for a FRIA whose element (c) asks about affected groups, consulting consumer or debt-advice organisations is the natural way to find the groups the team did not think of. Art. 27 does not require it in terms.
4. **Analysis per group.** For each category of persons and group (element (c)), the specific risks of harm (element (d)), the oversight as actually implemented (element (e)) and the response if the risk materialises (element (f)). The DPIA adds necessity and proportionality and the personal-data risks.
5. **Decision and sign-off.** Who accepts the residual risk to applicants' rights, and on whose authority? This links back to Art. 9(5) and the accountability framework (Week 6). A FRIA is not a risk acceptance by the compliance team.
6. **Notification and consultation.** "Once the assessment referred to in paragraph 1 of this Article has been performed, the deployer shall notify the market surveillance authority of its results, submitting the filled-out template referred to in paragraph 5 of this Article as part of the notification" ([[src:eu-ai-act-2024-1689|Art. 27(3)]]). Separately, "the controller shall consult the supervisory authority prior to processing where a data protection impact assessment under Article 35 indicates that the processing would result in a high risk in the absence of measures taken by the controller to mitigate the risk" ([[src:eu-gdpr-2016-679|Art. 36(1)]]). *Interpretation:* read literally, the GDPR wording ("in the absence of measures") would catch almost every high-risk processing. It is usually read as requiring consultation where the residual risk *after* the controller's measures stays high. Record the reading you apply.
7. **Living document.** The FRIA and the DPIA are reviewed on their triggers, and the monitoring of Week 6 feeds them.

### 4.1 Notices are part of the same picture

The FRIA's element (f) asks for "complaint mechanisms", and people cannot complain about a system they do not know is used. Deployers of Annex III systems "that make decisions or assist in making decisions related to natural persons shall inform the natural persons that they are subject to the use of the high-risk AI system" ([[src:eu-ai-act-2024-1689|Art. 26(11)]]). Where a decision is based solely on automated processing and rests on the contract or consent exceptions, "the data controller shall implement suitable measures to safeguard the data subject's rights and freedoms and legitimate interests, at least the right to obtain human intervention on the part of the controller, to express his or her point of view and to contest the decision" ([[src:eu-gdpr-2016-679|Art. 22(3)]]). QPD Engine declines applicants above 18% PD automatically, and nobody reviews those declines (Week 1). That is a GDPR question today, not only an AI Act question from December 2027 ([[src:eu-gdpr-2016-679|Art. 22(1)]]). Human involvement must be meaningful, by "someone who has the authority and competence to change the decision" ([[src:edpb-wp251-automated-decisions|Chapter IV]]). The Court has also held that "meaningful information about the logic involved" means the procedure and principles actually applied to reach the result ([[src:cjeu-c-203-22|GDPR Art. 15(1)(h)]]). A FRIA whose element (f) says "applicants may contest" without saying how, to whom, and with what information, has not described a mechanism.

## 5. Standards and templates

The AI Office is to provide a questionnaire template for the FRIA (Art. 27(5), as replaced). The library holds no record of the template, so check whether it exists before you rely on one. ISO/IEC 42005:2025 (AI system impact assessment) is a voluntary standard. The library records its metadata only, and it is **UNVERIFIED**. It does not discharge Art. 27 or Art. 35 by itself, and any mapping between them is an interpretation to check against the licensed text ([[src:iso-iec-42005-2025|Metadata]]). The library does not reproduce the standard.

## Policy debates to keep in view

- **Procedure or substance?** One side: the FRIA is a procedural duty with no threshold that stops deployment, so it risks becoming a document that nobody reads. The other side, stated as its proponents would state it: a mandatory, notified, structured assessment changes behaviour inside organisations and creates evidence that authorities and courts can test later, which is how much of data-protection law has worked. Which view does Quillmere's existing DPIA support?
- **The 2026 amendment.** Simplification (one piece of work, cross-referenced) or dilution (a FRIA reduced to pointers into a privacy document)? The text kept the six elements. Where would you look for evidence of which it turns out to be?
- **Private deployers in credit.** Why did the legislator put *all* deployers of credit-scoring systems within Art. 27, when most private deployers are outside it? Present the strongest case for extending the duty to employment systems (Annex III point 4), and the strongest case against.

## Summary

Before first use, deployers that are public bodies or private entities providing public services (for Annex III systems other than point 2), and all deployers of point 5(b) and (c) systems, assess the impact on fundamental rights through six elements (Art. 27(1)). Each deployer owes its own FRIA, and may rely on similar earlier assessments or the provider's (Art. 27(2)). The results are notified to the market surveillance authority on the template (Art. 27(3)). Since 2026 a deployer may cross-reference or include the relevant sections of a DPIA, but only where the DPIA already meets the obligation (Art. 27(4)-(5) as replaced by 2026/1744 Art. 1(13)). The DPIA is the controller's duty for high-risk processing such as credit scoring (GDPR Art. 35(1), (3); WP248). It needs the DPO's advice (Art. 35(2)), where appropriate the views of data subjects (Art. 35(9)), review when the risk changes (Art. 35(11)), and prior consultation when high risk remains (Art. 36(1)). The two assessments differ: the FRIA alone covers the period and frequency of use, affected groups beyond data subjects, oversight as implemented and complaint mechanisms. The DPIA alone covers necessity and proportionality. Both rest on the provider's Art. 13 information (Arts. 26(9), 27(1)(d)). The duties apply to Annex III systems from 2 December 2027 (2026/1744 Art. 1(40)), while GDPR Arts. 22 and 35 apply now.
