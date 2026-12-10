---
slug: w6-l1-provisions-to-controls
week: 6
order: 1
title: "From provision to control: the provider's requirements, the quality management system and the deployer's duties as obligations, controls and evidence"
track: t5-compliance
competencies: [OPERATIONAL_COMPLIANCE, GOVERNANCE_DESIGN, LEGAL_ANALYSIS]
estimatedMinutes: 120
prerequisites:
  - "Week 2, Lessons 2 and 3 (provider and deployer; Annex III point 5(b); the application dates)."
  - "Week 1, Lesson 3 (governance building blocks and the NIST AI RMF functions)."
objectives:
  - "Decompose a provision into duty holder, trigger, standard and evidence, and say which element a control has to prove."
  - "Write a testable control (objective, owner, frequency, test method, evidence) and distinguish design effectiveness from operating effectiveness."
  - "Map the provider's requirements in Chapter III, Section 2 (Arts. 9-15) and obligations in Section 3 (Arts. 16-21, with the quality management system in Art. 17) to controls, and the deployer's duties in Art. 26 to controls of their own."
  - "Compare how a 140-person lender, a 300-person outsourcer, a 45-person start-up and a municipality would organise the same duties, and write a role-based AI-literacy plan under Art. 4 as replaced in 2026."
primaryReadings:
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 9(1)-(10); Art. 12(1)-(3); Art. 13(1)-(3); Art. 14(1)-(5); Art. 15(1)-(5); Art. 16; Art. 17(1), (3)-(4); Art. 18; Art. 19(1)-(2); Art. 26(1)-(12)", note: "Official Journal text. Chapter III, Sections 2 and 3, read as a set of duties to turn into controls. Annex IV (technical documentation) is not yet verified in the library: read it for orientation only." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(5); Art. 1(10); Art. 1(11); Art. 1(40)", note: "The new Art. 4 (AI literacy), the replaced second subparagraph of Art. 11(1), the replaced Art. 17(2) (proportionality for SMEs and SMCs) and the application dates in Art. 113." }
secondaryReadings:
  - { sourceId: nist-ai-rmf-1-0, pinpoint: "Part 2", note: "A voluntary framework: GOVERN applies across the lifecycle. Useful vocabulary for an operating model; not law." }
  - { sourceId: iso-iec-42001-2023, pinpoint: "Metadata only", note: "AI management system standard, a paid document. The library records metadata only, and its content is not reproduced or relied on here. Week 5 deals with standards and the presumption of conformity." }
  - { sourceId: eu-ai-act-consolidated, pinpoint: "Art. 113", note: "Documentation tool without legal effect; shows Art. 113 as amended in one place." }
provisions:
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 9(2)", why: "The risk management system is 'a continuous iterative process' with four steps, (a) to (d): the template for a risk-management control set." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 9(5)", why: "Residual risk must be 'judged to be acceptable'; elimination by design first, then mitigation and control, then information and training: a hierarchy a control register can follow." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 9(8)", why: "Testing 'against prior defined metrics and probabilistic thresholds': a requirement whose evidence is a document dated before the test." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 12(1)", why: "The system must 'technically allow for the automatic recording of events (logs)': a design requirement on the provider." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 13(3)", why: "The minimum content of the instructions for use: the hinge between the provider's duties and the deployer's." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 14(4)", why: "What the persons assigned to oversight must be enabled to do, including to stay aware of automation bias (point (b)) and to override (point (d))." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 15(3)", why: "Accuracy levels and metrics must be declared in the instructions for use: a statement that monitoring can later be tested against." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 16", why: "The provider's obligations, points (a) to (l): the index of the provider's control set." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 17(1)", why: "The quality management system: written policies, procedures and instructions covering at least points (a) to (m), ending with an accountability framework." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 17(4)", why: "For financial institutions the QMS obligation, except points (g), (h) and (i), is deemed fulfilled by compliance with internal-governance rules under Union financial services law." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 18(1)", why: "Documentation is kept for ten years after placing on the market or putting into service." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 19(1)", why: "The provider keeps logs under its control for at least six months, unless other Union or national law provides otherwise." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 26(1)", why: "Deployers use the system in accordance with the instructions for use, through 'appropriate technical and organisational measures'." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 26(2)", why: "Oversight is assigned to natural persons with 'the necessary competence, training and authority, as well as the necessary support'." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 26(3)", why: "Paragraphs 1 and 2 leave the deployer free to organise its own resources to implement the oversight measures the provider indicates." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 26(6)", why: "Deployers keep the logs under their control for at least six months; financial institutions keep them within their financial-services documentation." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 26(7)", why: "Employers inform workers' representatives and affected workers before using a high-risk AI system at the workplace." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 26(11)", why: "Deployers of Annex III systems that make or assist decisions about natural persons inform those persons that they are subject to the system." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(5)", why: "Replaces Art. 4: providers and deployers 'shall take measures to support the development of AI literacy'; no guarantee of a specific level is required." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(10)", why: "Replaces the second subparagraph of Art. 11(1): what the technical documentation must demonstrate, Annex IV as the minimum, and a simplified form for SMEs and SMCs." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(11)", why: "Replaces Art. 17(2): the QMS is proportionate to the size of the provider's organisation, without lowering the required rigour." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(40)", why: "Chapter III, Sections 1-3 apply from 2 December 2027 for Annex III systems and 2 August 2028 for Annex I systems." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 11(1)", why: "Requires update on this record: Regulation (EU) 2026/1744 Art. 1(10) replaced its second subparagraph. Cite the current second subparagraph on the amending act; read the first subparagraph in the consolidated text before relying on it.", unverifiedShown: true }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 17(2)", why: "Requires update on this record: replaced by Regulation (EU) 2026/1744 Art. 1(11). Cite the amending provision.", unverifiedShown: true }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Annex IV", why: "The minimum content of the technical documentation. Not yet verified in this library: an agent reading of 3 December 2026 awaits the owner's sign-off. Named for orientation; its content is not stated here.", unverifiedShown: true }
socraticQuestions:
  - "Before reading on: Quillmere's register lists a 'monthly model performance dashboard' as its control for monitoring. What would you need to see to say that this control works, and what exactly would it be working towards?"
  - "Art. 9(8) requires testing against 'prior defined' metrics and thresholds. Why would a legislator care about the order of events? What evidence could prove the order to an authority two years later?"
  - "A control can be well designed and never run, or run every month and prove nothing. Give one example of each from the Quillmere file."
  - "Art. 17(4) deems a financial institution's quality management system obligation fulfilled through its financial-services governance, except for risk management, post-market monitoring and incident reporting. Why those three exceptions? And does the deeming help Quillmere, whose licence status the file leaves unclear?"
  - "Who in a 140-person lender should own the risk management system: the data scientists who build the model, the model-risk team that validates it, or compliance? What goes wrong with each answer?"
exercises:
  - { id: w6-l1-ex1, title: "Complete the Quillmere controls register", prompt: "Open the Compliance Lab, Quillmere Credit, QPD Engine. For every obligation in the matrix, make sure at least one control exists with an objective, an owner, a frequency, a testing method and the evidence that would prove it operates. Start with the four controls already there: decide for each whether it is well designed, whether it operates, and what evidence would show both. Add the provider controls this lesson derives from Arts. 9, 12, 13, 14, 15, 17, 18 and 19 (Quillmere is QPD Engine's provider), dating each against 2 December 2027. This is the first half of the week's assignment, Exercise 4 (gap analysis and remediation plan); write the memo after Lesson 6.4." }
  - { id: w6-l1-ex2, title: "A lifecycle-gates policy section, and the policies that need AI amendments", prompt: "Draft one section (500-700 words) of an internal AI policy for Quillmere headed 'Lifecycle gates'. Name each gate from intended-purpose approval to retirement, what must be true to pass it, who signs, and the record each gate leaves. Cite the provision behind each gate where there is one (Art. 9(2), 9(8), 13(3), 14(4), 17(1), 18(1), 26(1)-(2)) and mark gates that rest only on good practice. Then list the existing Quillmere policies that need AI amendments (at least privacy, information security, data governance and intellectual property), with one sentence each on what must change and why. Mark every statement about the content of Annex IV as resting on a provision not yet verified in the library." }
  - { id: w6-l1-ex3, title: "A role-based AI-literacy plan", prompt: "Write an AI-literacy plan (about 600 words) for three Quillmere audiences: the six underwriters, the data-science and engineering team, and the board. For each, state what they must be able to do with QPD Engine (not what they must know in the abstract), how you would deliver it, and how you would know it worked. Ground the plan in Art. 4 as replaced by Regulation (EU) 2026/1744 Art. 1(5), and say what the replaced wording does and does not require. Then connect the underwriters' part to Art. 26(2) and Art. 14(4)(b): what does 'competence, training and authority' mean for a reviewer whose median review takes three minutes? Replace the register's 'attendance tracking' test with one that tests the plan's outcome." }
quizId: w6-l1-quiz
---

## Why this week starts with controls

Week 2 answered two questions about QPD Engine: what it is (a high-risk AI system under Art. 6(2) and Annex III point 5(b)) and who holds which role (Quillmere as its provider, the retail partners as deployers). This week answers the question a regulator, an auditor or a board will ask next: **how would you show that the duties are met?** The answer is never a policy alone. It is a set of controls, each of which can be tested, each of which leaves evidence.

This lesson states the law as of 10 December 2026. Every provision cited with a link is **verified** in the library. Several of the provider provisions that matter here (Arts. 9-15, 17-21) were checked against the Official Journal by agents in December 2026 under the owner's rule for agent checks, and they carry the verifier label "counsel to re-check". Provisions that are not verified are named with a **not yet verified in the library** note, and their content is not stated.

Timing matters for every due date you set. Chapter III, Sections 1 to 3 of the AI Act, which contain the classification rules and the requirements and obligations this lesson turns into controls (Arts. 6-27), apply from **2 December 2027** to systems that are high-risk under Art. 6(2) and Annex III, and from 2 August 2028 to systems high-risk under Art. 6(1) and Annex I ([[src:eu-ai-omnibus-2026-1744|Art. 1(40)]]). QPD Engine is in the first group. A remediation plan written today has a year to run, and it should be dated against that deadline, not against the general date of application.

## 1. The anatomy of a duty

Before a duty can be controlled, it has to be taken apart. Four questions do most of the work:

1. **Duty holder.** Who owes it? The provider, the deployer, an importer, a distributor? Under the AI Act the answer is per system and per role (Week 2, Lesson 2).
2. **Trigger.** When does it bite? A high-risk classification, a moment in the lifecycle (before placing on the market, at the workplace, after a serious incident), or a fact about the duty holder (an employer, a public authority, a financial institution).
3. **Standard.** What must be achieved, and how precisely? Some duties are outcomes ("an appropriate level of accuracy"), some are processes ("a continuous iterative process"), some are documents ("instructions for use"), some are numbers ("at least six months").
4. **Evidence.** What would show, to someone who was not there, that the standard was met when it had to be?

Take three duties from the provisions you will turn into controls.

| Provision | Duty holder | Trigger | Standard | Evidence that would prove it |
|---|---|---|---|---|
| Art. 9(8) | Provider | Development, and in any event before placing on the market or putting into service | Testing "against prior defined metrics and probabilistic thresholds that are appropriate to the intended purpose" | A dated test plan stating the metrics and thresholds; test results dated after the plan; the approval to release referring to both |
| Art. 19(1) | Provider, for logs "under their control" | The system generates logs (Art. 12(1)) | Kept "for a period appropriate to the intended purpose", "of at least six months", unless other Union or national law provides otherwise | Retention configuration; a sample showing logs older than six months still exist; the legal analysis behind any shorter or longer period |
| Art. 26(2) | Deployer | Use of a high-risk AI system | Oversight assigned to natural persons with "the necessary competence, training and authority, as well as the necessary support" | A named assignment; training records tied to the system; a documented authority to override; the support actually available (time, information, escalation) |

The table already shows two things a control register must not do. It must not record the trigger as if it were the standard ("we use QPD Engine, so we have oversight"). And it must not record a document as evidence of an outcome it does not show: an attendance list proves people sat in a room, not that they have "competence".

The quotations come from [[src:eu-ai-act-2024-1689|Art. 9(8)]], [[src:eu-ai-act-2024-1689|Art. 19(1)]] and [[src:eu-ai-act-2024-1689|Art. 26(2)]].

## 2. From duty to control

A **control** is a repeatable activity, with an owner, that is designed to make an obligation's standard true and to leave evidence that it did. Compliance practice uses a handful of attributes; the Compliance Lab's controls register asks for the same ones.

- **Objective**: which obligation, and which element of it (trigger, standard), the control addresses.
- **Owner**: a role, not a team, with the authority to make the control run.
- **Frequency or trigger**: every release, monthly, on each override, on each complaint.
- **Test method**: how a second person would check that it ran and worked (inspection of records, re-performance, sampling, observation).
- **Evidence**: the record the control produces each time it runs.

Two kinds of effectiveness need to be kept apart. **Design effectiveness** asks whether the control, if it ran as described, would meet the standard. **Operating effectiveness** asks whether it actually ran, as described, over the period in question. A control can fail either test independently. Quillmere's file has an example of each:

- The *monthly model performance dashboard* runs every month and is signed off. It operates. But it reports overall approval and default rates only, so it cannot detect degradation for a segment the training data under-represents. As a control for subgroup performance it is **badly designed**, however reliably it runs. The risk register calls the segment-degradation risk "treated" by this dashboard, and it is not.
- *Underwriter override logging* is recorded as implemented. Overrides are logged but never analysed, and the control has no test method and no evidence attached. Whether it is well designed depends on its objective. As a record of interventions it may be adequate. As a control against automation bias it does nothing until someone reads the log.

A rule worth adopting from the start: **a control with no evidence is a finding, but only one finding.** Do not record "no evidence" and "not operating" as two gaps for the same control. The gap analysis needs evidence before it can say a control operates.

*Interpretation:* nothing in the AI Act uses the words "control", "design effectiveness" or "operating effectiveness". They are audit vocabulary. The Act asks for systems, measures and documentation, and in Art. 17 for written policies, procedures and instructions. The vocabulary earns its place because it forces each duty to end in something testable.

## 3. The provider's requirements as a control set

QPD Engine is developed in-house and put into service by Quillmere for its own lending and for its partners. Quillmere is therefore its provider (Art. 3(3), Week 2), and the provider's list in [[src:eu-ai-act-2024-1689|Art. 16]] is the index of its control set. The provider must, among other things, "ensure that their high-risk AI systems are compliant with the requirements set out in Section 2" (point (a)), "have a quality management system in place which complies with Article 17" (point (c)), keep the documentation and logs (points (d) and (e)), put the system through the conformity assessment "prior to its being placed on the market or put into service" (point (f)), register it (point (i)) and take corrective action under Art. 20 (point (j)). Points (g) and (h) refer to the EU declaration of conformity and the CE marking under Arts. 47 and 48, which are not on the library's provisions list; take them from Art. 16 only.

What follows takes the Section 2 requirements one at a time and asks what a control would have to prove. Lessons 6.2 and 6.4 return to data, testing and monitoring in depth.

### 3.1 Risk management (Art. 9)

"A risk management system shall be established, implemented, documented and maintained in relation to high-risk AI systems" ([[src:eu-ai-act-2024-1689|Art. 9(1)]]). It is "a continuous iterative process planned and run throughout the entire lifecycle", "requiring regular systematic review and updating", with four steps: identifying and analysing the known and reasonably foreseeable risks to "health, safety or fundamental rights"; estimating and evaluating risks under intended use and "reasonably foreseeable misuse"; evaluating other risks from post-market monitoring data (Art. 72); and adopting "appropriate and targeted risk management measures" ([[src:eu-ai-act-2024-1689|Art. 9(2)]]).

Three features of Art. 9 shape the controls.

- **The risks are limited to what design can reach.** They concern "only those which may be reasonably mitigated or eliminated through the development or design of the high-risk AI system, or the provision of adequate technical information" ([[src:eu-ai-act-2024-1689|Art. 9(3)]]). A provider's risk register is not the deployer's: a risk that only the lender's lending policy can reach belongs in another register.
- **There is a hierarchy.** Residual risk must be "judged to be acceptable", and the measures must ensure, in order, elimination or reduction "through adequate design and development", then "adequate mitigation and control measures" for what cannot be eliminated, then information under Art. 13 and, where appropriate, training for deployers ([[src:eu-ai-act-2024-1689|Art. 9(5)]]). A register that treats every risk with "inform the deployer" has skipped two steps.
- **Testing is part of the system**, and it is done against "prior defined metrics and probabilistic thresholds" ([[src:eu-ai-act-2024-1689|Art. 9(8)]]). Lesson 6.2 builds the test plan.

The provider must also consider whether the system "is likely to have an adverse impact on persons under the age of 18 and, as appropriate, other vulnerable groups" ([[src:eu-ai-act-2024-1689|Art. 9(9)]]). For a lender to young adults with thin credit files, that clause is not decoration.

A risk-management control set therefore needs at least: a documented method (scales, who scores, how often); a register that links each risk to the controls that treat it, with the residual risk and who accepted it; a review triggered by monitoring data and by each retrain; and test plans dated before the tests they govern.

### 3.2 Data and data governance (Art. 10)

Training, validation and testing data sets must be subject to "data governance and management practices appropriate for the intended purpose", covering among other things design choices, data origin, preparation, assumptions, availability and suitability, an examination for biases and measures against them, and data gaps ([[src:eu-ai-act-2024-1689|Art. 10(2)]]). They must be "relevant, sufficiently representative, and to the best extent possible, free of errors and complete in view of the intended purpose" ([[src:eu-ai-act-2024-1689|Art. 10(3)]]). Lesson 6.2 turns these into data controls.

### 3.3 Technical documentation (Art. 11) and record-keeping (Art. 12)

Art. 11(1) is marked **requires update** on the AI Act record, because Regulation (EU) 2026/1744 replaced its second subparagraph. The replacement is verified on the amending act: the documentation "shall be drawn up in such a way as to demonstrate that the high-risk AI system complies with the requirements set out in this Section and to provide national competent authorities and notified bodies with the necessary information in a clear and comprehensive form", it "shall contain, at a minimum, the elements set out in Annex IV", and SMEs, including start-ups, and SMCs may use a simplified form that the Commission will establish ([[src:eu-ai-omnibus-2026-1744|Art. 1(10)]]). The first subparagraph of Art. 11(1) is not separately verified here; read it in the consolidated text. **Annex IV** itself is **not yet verified in the library**, so this lesson does not state what the minimum elements are.

The control consequence does not depend on Annex IV's detail. Documentation that must *demonstrate* compliance is a living record, and it goes stale with every retrain. Quillmere's only model card dates from March 2024 and does not reflect four quarterly retrainings. Whatever else it is, it is not evidence of the current system.

On logging, the system must "technically allow for the automatic recording of events (logs) over the lifetime of the system" ([[src:eu-ai-act-2024-1689|Art. 12(1)]]), at a level that enables recording events relevant to identifying risk situations or a substantial modification, to post-market monitoring and to the deployer's monitoring under Art. 26(5) ([[src:eu-ai-act-2024-1689|Art. 12(2)]]). That is a design requirement: the control is a logging specification tied to those three purposes, tested by checking that a sample of real events can be reconstructed from the logs.

### 3.4 Transparency to deployers (Art. 13)

The system must be "sufficiently transparent to enable deployers to interpret a system's output and use it appropriately" ([[src:eu-ai-act-2024-1689|Art. 13(1)]]), and it must come with instructions for use containing "concise, complete, correct and clear information" ([[src:eu-ai-act-2024-1689|Art. 13(2)]]). The minimum content is long ([[src:eu-ai-act-2024-1689|Art. 13(3)]]): the intended purpose; "the level of accuracy, including its metrics, robustness and cybersecurity" against which the system was tested; known or foreseeable circumstances that may lead to risks; where applicable, its capabilities to explain its output; "when appropriate, its performance regarding specific persons or groups of persons on which the system is intended to be used"; specifications for input data; pre-determined changes; the human oversight measures; the expected lifetime and maintenance; and how deployers can collect, store and interpret the logs.

For Quillmere, the instructions for use are the document its two retail partners need to meet their own duties under Art. 26. Whether Quillmere has written any is one of the facts the file does not give. The control is a release gate: no version goes live, and no partner integration is switched on, without instructions for use that are current for that version.

### 3.5 Human oversight (Art. 14)

The system must be designed so that it "can be effectively overseen by natural persons during the period in which they are in use" ([[src:eu-ai-act-2024-1689|Art. 14(1)]]), with measures "commensurate with the risks, level of autonomy and context of use", either built in by the provider or identified by the provider for the deployer to implement ([[src:eu-ai-act-2024-1689|Art. 14(3)]]). The persons assigned to oversight must be enabled, among other things, to understand the system's capacities and limitations, "to remain aware of the possible tendency of automatically relying or over-relying on the output" (automation bias), to interpret the output correctly, to "disregard, override or reverse the output", and to "interrupt the system through a 'stop' button or a similar procedure" ([[src:eu-ai-act-2024-1689|Art. 14(4)]]).

Hold that against Quillmere's middle band: six underwriters, a median review time of three minutes, a screen showing the PD, a band colour and five reason codes, and override logs no one reads. Each element of Art. 14(4) can become a control: the information shown on the screen (point (c)), a time and workload standard and an override analysis that would reveal rubber-stamping (point (b)), a documented authority to decline the model's recommendation (point (d)). Note, too, what Art. 14 does not reach: applications declined automatically above the 18% threshold are never seen by an underwriter at all. That is a design choice the risk management system has to justify, and it is also a GDPR Art. 22 question (Week 1, Lesson 2).

### 3.6 Accuracy, robustness and cybersecurity (Art. 15)

The system must "achieve an appropriate level of accuracy, robustness, and cybersecurity" and "perform consistently in those respects throughout their lifecycle" ([[src:eu-ai-act-2024-1689|Art. 15(1)]]). The levels and metrics of accuracy "shall be declared in the accompanying instructions of use" ([[src:eu-ai-act-2024-1689|Art. 15(3)]]). A declared level is a promise, and a monitoring control can test against it: if the instructions declare a Gini coefficient or a calibration error, monitoring must measure the same thing. Systems that continue to learn must be developed to address feedback loops ([[src:eu-ai-act-2024-1689|Art. 15(4)]]), and the system must be resilient to attempts by third parties to exploit vulnerabilities, including data poisoning, model poisoning, adversarial examples and confidentiality attacks ([[src:eu-ai-act-2024-1689|Art. 15(5)]]). Lesson 6.2 turns these into tests.

## 4. The quality management system: the controls about the controls

Art. 17 is where a set of controls becomes a management system. Providers "shall put a quality management system in place that ensures compliance with this Regulation", "documented in a systematic and orderly manner in the form of written policies, procedures and instructions", including at least thirteen aspects ([[src:eu-ai-act-2024-1689|Art. 17(1)]]). Read the list as a checklist of processes rather than documents: a regulatory compliance strategy including the management of modifications (point (a)); design, design control and verification (b); development, quality control and assurance (c); examination, test and validation procedures and their frequency (d); the technical specifications and standards applied (e); data management (f); the Art. 9 risk management system (g); post-market monitoring under Art. 72 (h); serious-incident reporting under Art. 73 (i); communication with authorities and others (j); record-keeping (k); resource management (l); and "an accountability framework setting out the responsibilities of the management and other staff" (m).

Point (m) is where most control registers fail. Each control in the register needs an owner, and each owner's authority has to trace back to someone accountable for the system as a whole. In a 140-person lender with a two-person compliance team, that chain usually runs through a model-risk function and an executive committee. Writing it down is the control.

Three provisions adjust the burden, and each needs careful reading.

- **Proportionality.** Art. 17(2) was replaced in 2026. Implementation of the aspects in paragraph 1 "shall be proportionate to the size of the provider's organisation, in particular, if the provider is an SME, including a start-up, or an SMC", but providers "shall, in any event, respect the degree of rigour and the level of protection required" ([[src:eu-ai-omnibus-2026-1744|Art. 1(11)]]). Proportionality changes how much process, not whether the system complies.
- **Sectoral QMS.** Providers already subject to quality management obligations under sectoral Union law may fold the Art. 17(1) aspects into those systems ([[src:eu-ai-act-2024-1689|Art. 17(3)]]).
- **Financial institutions.** For providers "that are financial institutions subject to requirements regarding their internal governance, arrangements or processes under Union financial services law", the QMS obligation, "with the exception of paragraph 1, points (g), (h) and (i)", is "deemed to be fulfilled by complying with the rules on internal governance arrangements or processes pursuant to the relevant Union financial services law" ([[src:eu-ai-act-2024-1689|Art. 17(4)]]).

The same pattern runs through Section 3. Financial institutions keep the technical documentation as part of their financial-services documentation ([[src:eu-ai-act-2024-1689|Art. 18(3)]]) and keep logs the same way ([[src:eu-ai-act-2024-1689|Art. 19(2)]]). Whether Quillmere benefits is exactly the fact the case file leaves open: it does not say whether Quillmere is a credit institution, a non-bank consumer-credit lender or something else. *Interpretation, counsel to re-check:* the deeming rules turn on the provider being subject to internal-governance requirements under *Union* financial services law, so a lender supervised only under national consumer-credit rules may not qualify. Even where the deeming applies, it never covers risk management, post-market monitoring or incident reporting, the three processes most specific to AI.

Documentation has a long tail. The provider keeps the technical documentation, the QMS documentation, notified-body documents and the EU declaration of conformity at the disposal of the national competent authorities "for a period ending 10 years after the high-risk AI system has been placed on the market or put into service" ([[src:eu-ai-act-2024-1689|Art. 18(1)]]). For a model retrained every quarter, the control is a versioned archive: each released version's documentation, frozen at release.

On standards: high-risk AI systems in conformity with harmonised standards whose references have been published in the Official Journal "shall be presumed to be in conformity with the requirements set out in Section 2 of this Chapter", "to the extent that those standards cover those requirements" ([[src:eu-ai-act-2024-1689|Art. 40(1)]]). Notice the scope: Section 2 is Arts. 8-15, while Art. 17 sits in Section 3. Week 5 deals with that route and with the management-system standards (ISO/IEC 42001 and others), which the library records as metadata only because they are paid documents.

## 5. The deployer's duties as controls

The retail partners, and Quillmere itself when its underwriters use QPD Engine, are deployers. Art. 26 is short, but each paragraph is a control objective.

| Art. 26 | Duty (verified text or close paraphrase) | A control that would prove it |
|---|---|---|
| (1) | Use the system "in accordance with the instructions for use", through "appropriate technical and organisational measures" | An onboarding check that the instructions for the version in use are held and their conditions implemented; a periodic review of use against them |
| (2) | Assign oversight to natural persons with "competence, training and authority" and support | Named assignment; role-specific training; written authority to override; workload standard |
| (3) | Paragraphs 1 and 2 are without prejudice to other duties and to the deployer's "freedom to organise its own resources" for the oversight measures the provider indicates | (A design choice, recorded: how the deployer has organised oversight) |
| (4) | Where it controls input data, ensure it is "relevant and sufficiently representative in view of the intended purpose" | Input-data specification and checks against it |
| (5) | Monitor operation on the basis of the instructions; inform the provider; suspend use and inform where a risk within Art. 79(1) is suspected; report serious incidents (Lesson 6.4) | Monitoring procedure; escalation route; suspension authority |
| (6) | Keep logs under its control for at least six months | Retention configuration and sample test |
| (7) | Employers inform workers' representatives and affected workers before workplace use | Dated notice and consultation record |
| (8) | Public-authority deployers register their use and do not use unregistered systems | Registration record (Velderhaven) |
| (9) | Use the Art. 13 information to carry out a data protection impact assessment, where applicable | DPIA that cites the instructions for use |
| (11) | Annex III deployers that make or assist decisions about natural persons inform them | Notice in the application journey and the decision letter |
| (12) | Cooperate with competent authorities | Named contact and response procedure |

Sources: [[src:eu-ai-act-2024-1689|Art. 26(1)]], [[src:eu-ai-act-2024-1689|Art. 26(2)]], [[src:eu-ai-act-2024-1689|Art. 26(3)]], [[src:eu-ai-act-2024-1689|Art. 26(4)]], [[src:eu-ai-act-2024-1689|Art. 26(5)]], [[src:eu-ai-act-2024-1689|Art. 26(6)]], [[src:eu-ai-act-2024-1689|Art. 26(7)]], [[src:eu-ai-act-2024-1689|Art. 26(8)]], [[src:eu-ai-act-2024-1689|Art. 26(9)]], [[src:eu-ai-act-2024-1689|Art. 26(11)]], [[src:eu-ai-act-2024-1689|Art. 26(12)]]. Paragraph 10 concerns post-remote biometric identification in criminal investigations and is left aside here.

Two readings deserve care.

**Art. 26(11) and the decline email.** Deployers of Annex III systems "that make decisions or assist in making decisions related to natural persons shall inform the natural persons that they are subject to the use of the high-risk AI system". Quillmere's decline email ("your application did not meet our lending criteria") does not do that. The duty is to inform people that they are subject to the system. It is not a duty to explain the decision, which is what Art. 86(1) and GDPR Art. 22 deal with (Week 2). A control that writes one notice for both purposes has to satisfy the stricter of them.

**Art. 26(5) and financial institutions.** The monitoring duty in the first subparagraph of Art. 26(5) "shall be deemed to be fulfilled" for deployers that are financial institutions subject to internal-governance requirements under Union financial services law, "by complying with the rules on internal governance arrangements, processes and mechanisms pursuant to the relevant financial service law". *Interpretation:* the deeming in the second subparagraph refers to "the monitoring obligation set out in the first subparagraph", so on its words it reaches monitoring only. It does not reach the duties to suspend use and to inform when a risk or a serious incident appears. A bank's governance framework is not a reason to drop the suspension and incident controls.

## 6. One duty, four organisations: operating models

The same duties land differently depending on who holds them. The Academy's four case organisations, all fictional, show the range.

- **Quillmere Credit** (Netherlands, about 140 staff) is provider *and* deployer of QPD Engine, with a two-person compliance team, a model-risk function and data scientists who build the model. The natural model is three lines: data science owns the design controls, model risk validates and monitors independently, and compliance owns the obligations register and the regulatory interface, with an executive owner for residual-risk acceptance under Art. 9(5).
- **Corvane Talent** (Ireland, about 300 staff) builds one system in-house (Rank) and licenses another from a vendor (Interview Insight), and it screens on behalf of client employers whose contracts say the client "retains all hiring decisions". Its operating model has to separate what it controls as provider of Rank from what it can only demand contractually from the Interview Insight vendor, and what its clients owe as employers under Art. 26(7).
- **Tidewren Labs** (Finland, 45 staff) builds an agent on a general-purpose model it does not control. The proportionality clause in Art. 17(2) as replaced matters most here, but so does the fact that most of its risk sits in a vendor relationship (Lesson 6.3) and in a kill switch that has never been tested (Lesson 6.4).
- **Velderhaven** (a municipal social-services department) procured both its systems. It is a deployer with public-authority duties: registration (Art. 26(8)), a fundamental rights impact assessment under Art. 27(1) (Week 7), and decision letters that today do not mention the system at all.

*Interpretation:* no operating model is required by law. What the law requires is that each duty has someone able to discharge it (Art. 17(1)(m) for providers; the competence and authority in Art. 26(2) for deployers). An operating model is a way of making that true and showing it.

## 7. AI literacy, and the policies that already exist

**AI literacy.** Art. 4 was replaced by Regulation (EU) 2026/1744. Providers and deployers "shall take measures to support the development of AI literacy of their staff and other persons dealing with the operation and use of AI systems on their behalf, taking into account their technical knowledge, experience, education and training and the context the AI systems are to be used in, and considering the persons or groups of persons on whom the AI systems are to be used", and the obligation "does not require providers or deployers to guarantee any specific level of AI literacy of any individual" ([[src:eu-ai-omnibus-2026-1744|Art. 1(5)]]). Art. 4 sits in Chapter I, so unlike Section 3 it is not deferred to December 2027.

Read the replacement closely. It is a duty to take measures, calibrated to role and context, with no guaranteed outcome. The oversight duty is different: a deployer must assign oversight to people who *have* "the necessary competence, training and authority" ([[src:eu-ai-act-2024-1689|Art. 26(2)]]). For underwriters, the literacy plan is the input and Art. 26(2) is the outcome standard. That is why "attendance tracking" is a weak test for Quillmere's literacy control: it measures the input against an outcome duty.

**Existing policies.** Most AI duties do not need a new policy. They need amendments to policies a regulated firm already has. A first pass for Quillmere:

- *Privacy*: lawful basis and purpose compatibility for training on loan outcomes; special-category inferences from transaction categories; data protection impact assessments that use the Art. 13 instructions (Art. 26(9)); retention reconciled with the AI Act's log periods (Lesson 6.2).
- *Information security*: AI-specific attacks (Art. 15(5)), model and data assets in the asset register, vendor API keys and prompt injection for the Help Assistant.
- *Data governance*: lineage and provenance for training data; data-quality thresholds; a rule for using deployer or partner data in retraining.
- *Intellectual property and confidentiality*: rights in training data and vendor outputs; trade secrets in technical documentation shared with authorities or partners (Art. 25(5); Lesson 6.3).
- *Model risk management*, if Quillmere has one: the natural home for validation, monitoring and the change process.

## Policy debates to keep in view

- **Management-system regulation.** The AI Act regulates outcomes (accuracy, robustness) partly through processes (risk management, QMS). One side: process duties are auditable and scale across very different systems. The other: they reward paperwork, and a firm can have a perfect QMS around a model that harms people. What would a regulator need to see to tell the two apart?
- **Reliance on sectoral governance.** Arts. 17(4), 18(3), 19(2) and 26(5) let financial institutions meet AI duties through financial-services governance. One side: it avoids duplication and uses supervisors who already know the firms. The other: prudential supervisors look at financial risk to the firm, not at fundamental-rights risk to applicants. Notice that the exceptions in Art. 17(4) keep exactly the AI-specific processes.
- **Proportionality for small firms.** The replaced Art. 17(2) extends proportionality to SMCs while keeping the "degree of rigour". Does proportionate process for a 45-person start-up mean less protection for the people its agent pays bills for? Take the strongest form of the view you reject.

## Summary

A duty becomes controllable when it is decomposed into duty holder, trigger, standard and evidence. A control has an objective, an owner, a frequency, a test method and evidence, and it can fail on design (it would not meet the standard even if it ran) or on operation (it did not run as described). The provider's control set follows Art. 16. It covers risk management under Art. 9 (a continuous iterative process, the Art. 9(5) hierarchy, testing against prior defined metrics and thresholds), data governance (Art. 10), documentation (Art. 11, with the second subparagraph of paragraph 1 as replaced by 2026/1744 Art. 1(10); Annex IV not yet verified in the library), logging (Arts. 12 and 19), instructions for use (Art. 13), human oversight (Art. 14) and accuracy, robustness and cybersecurity (Art. 15), all held together by the Art. 17 quality management system and its accountability framework, and documented for ten years (Art. 18). Financial institutions may meet some of these duties through financial-services governance, never for risk management, post-market monitoring and incident reporting. The deployer's controls follow Art. 26, paragraph by paragraph. AI literacy under Art. 4 as replaced is a duty to take role-based measures; the competence required of overseers under Art. 26(2) is an outcome. Chapter III, Sections 1-3 apply to QPD Engine from 2 December 2027.
