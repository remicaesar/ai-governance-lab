---
slug: w7-l2-auditing-ai
week: 7
order: 2
title: "Auditing AI: assurance, evidence sufficiency and the limits of what an audit can say"
track: t5-compliance
competencies: [GOVERNANCE_DESIGN, OPERATIONAL_COMPLIANCE, TECHNICAL_UNDERSTANDING, LEGAL_ANALYSIS]
estimatedMinutes: 120
prerequisites:
  - "Week 5, Lesson 2 (conformity assessment, harmonised standards, certification of management systems)."
  - "Week 6, Lesson 1 (controls, design and operating effectiveness) and Lesson 4 (logs and monitoring)."
objectives:
  - "Distinguish compliance, technical and governance audits, and first-, second- and third-party assurance, and place the AI Act's internal-control conformity assessment (Art. 43(2), Annex VI) among them."
  - "Scope an AI audit engagement: objective, subject, criteria, period, access, independence and deliverable."
  - "Judge whether evidence is sufficient and appropriate for a finding: relevance, reliability, timeliness, design against operating effectiveness, and what the logs that exist can still show (Arts. 12, 19(1), 26(6))."
  - "Write findings and a limitations section that never state or imply that an organisation is compliant, and list the items for independent legal review."
  - "Anticipate what a market surveillance authority can demand (Arts. 21, 74(12)-(13), 79(2)) and design an audit that would survive its scrutiny."
primaryReadings:
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 43(1)-(2), (6); Annex VI; Art. 17(1); Art. 21; Art. 74(12)-(13); Art. 79(2)", note: "Official Journal text: the conformity assessment routes, the internal-control procedure, the quality management system, and what authorities may demand." }
  - { sourceId: raji-2020-accountability-gap, pinpoint: "Abstract", note: "An internal audit framework across the development lifecycle (SMACTR) and its own limits. Verified for identification, the abstract and the passages quoted in the lesson only." }
  - { sourceId: mokander-2023-auditing-llms, pinpoint: "Abstract", note: "Governance, model and application audits as coordinated layers. Verified for identification, the abstract and the passages of sections 3 and 4.1 quoted in the lesson only." }
secondaryReadings:
  - { sourceId: iso-iec-42006-2025, pinpoint: "Metadata", note: "Requirements for bodies that audit and certify AI management systems. Metadata only and UNVERIFIED in the library; the standard's text is not reproduced." }
  - { sourceId: iso-iec-42001-2023, pinpoint: "Metadata", note: "The AI management system standard that ISO/IEC 42006 certification bodies audit against. Metadata only, UNVERIFIED." }
provisions:
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 43(2)", why: "Providers of Annex III points 2-8 systems follow the internal-control procedure in Annex VI, which does not provide for the involvement of a notified body." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 43(1)", why: "For Annex III point 1 systems, the provider chooses between internal control (Annex VI) and the notified-body procedure (Annex VII), and must use Annex VII where harmonised standards or common specifications are not applied in full." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 43(6)", why: "The Commission may by delegated act move Annex III points 2-8 systems to the notified-body procedure, taking into account the effectiveness of internal control." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Annex VI", why: "Internal control: the provider verifies its quality management system against Art. 17, examines the technical documentation against Section 2, and verifies that design, development and post-market monitoring are consistent with the documentation." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 17(1)", why: "The quality management system includes examination, test and validation procedures (point (d)), communication with authorities and other parties (point (j)), record-keeping (point (k)) and an accountability framework (point (m))." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 21(1)", why: "On a reasoned request, providers give a competent authority all the information and documentation necessary to demonstrate conformity with Section 2." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 21(2)", why: "On a reasoned request, providers give access to the automatically generated logs, to the extent they control them." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 74(12)", why: "Market surveillance authorities are granted full access to the documentation and the training, validation and testing data sets, including remotely where appropriate." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 74(13)", why: "Access to source code only on a reasoned request, where necessary to assess conformity and where testing or auditing based on data and documentation has been exhausted or proved insufficient." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 79(2)", why: "An authority with sufficient reason to consider that a system presents a risk evaluates its compliance with all the requirements and obligations, with particular attention to vulnerable groups." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 12(1)", why: "High-risk systems technically allow the automatic recording of events (logs) over their lifetime." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 19(1)", why: "Providers keep the automatically generated logs under their control for a period appropriate to the intended purpose, of at least six months, unless Union or national law provides otherwise." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 26(6)", why: "Deployers keep the logs under their control for at least six months, unless Union or national law provides otherwise." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 9(8)", why: "Testing is carried out against prior defined metrics and probabilistic thresholds: the criteria an auditor re-performs against." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Annex IV", why: "The content of the technical documentation, the auditor's main document set." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 78", why: "Confidentiality of information that authorities obtain, to which Arts. 21(3) and 74(14) refer." }
socraticQuestions:
  - "Before reading on: Quillmere's board asks you to 'audit QPD Engine and confirm we are compliant'. What is wrong with the request, and how would you rewrite it?"
  - "For QPD Engine, the AI Act's conformity assessment is carried out by Quillmere itself. Is that an audit? What would make it one, and what would it still not be?"
  - "The 2024 model card says the model is 'fair across groups'. What would you need before you could use that sentence as evidence of anything about today's model?"
  - "Inputs and outputs are kept for 30 days. You are asked in May about April's decisions. What can your audit still say, and what must the report say it could not test?"
  - "Who should audit Quillmere's AI governance: its compliance team, its internal audit function, or an outside firm? What does each see that the others miss?"
exercises:
  - { id: w7-l2-ex1, title: "An engagement letter", prompt: "Write the scope section of an engagement letter (about 400 words) for an internal audit of QPD Engine's readiness for 2 December 2027, commissioned by Quillmere's audit committee. State the objective, the subject (system, organisation, or both), the criteria (which verified provisions, which internal policies, which voluntary framework), the period covered, the access you need (people, documents, data, environments), your independence and its limits, the deliverable and what it will not contain (no statement that Quillmere is compliant). Mark every criterion whose legal basis is not yet verified in the library." }
  - { id: w7-l2-ex2, title: "Evidence sufficiency", prompt: "Take the four seeded controls and two evidence items in QPD Engine's Compliance Lab record. For each evidence item, state what it proves, about which period, how reliable it is, and what further evidence a finding would need. Then classify each control's position as: design not evidenced; design evidenced, operation not tested; operation tested on a sample; or operation tested and effective for the period. Record one evidence item you would request from Quillmere for each gap, and the test you would run on it." }
  - { id: w7-l2-ex3, title: "The draft audit report", prompt: "Do the second half of Quillmere Exercise 5 (Cases → fintech credit scoring), the week's assignment: export the system report and the engagement report, then edit them into a draft audit report with an executive summary, findings in criterion-condition-cause-effect form, an evidence and limitations section, and the items for independent legal review. Write the draft before you read the rubric. Then read every sentence of your executive summary aloud and strike any that a reader could take as a statement that Quillmere complies." }
  - { id: w7-l2-ex4, title: "A technical audit test", prompt: "Design one re-performance test for QPD Engine that an auditor could run without trusting Quillmere's own results: the data (a holdout sample drawn by whom, from which period), the metric and the subgroups, the threshold the test plan set in advance (Art. 9(8)), how you would confirm that the model version tested is the one in production (Art. 12 logs, versioning), and what result would be a finding. Label every choice that is good practice rather than law." }
quizId: w7-l2-quiz
---

## What an audit is for

Lesson 7.1 produced assessments of what the system's use may do to people. This lesson is about checking, by someone accountable for the check, whether what the organisation says about the system and its governance is true, and saying so in terms that are no stronger than the evidence. In AI governance, audit is the word most often used loosely. A board asks for "an audit" and means reassurance. A vendor sells "an audit" and means a certificate. An authority opens an investigation, and what it does is close to an audit. A legally trained auditor's first task is to separate these.

This lesson states the law as of 10 December 2026. Provisions cited with a link are **verified** in the library. Annex VI was checked against the Official Journal by an agent on 10 December 2026 (counsel to re-check). The two papers it relies on, Raji et al. (2020) and Mökander et al. (2023), are verified for their identification, abstracts and the passages quoted, nothing more. Annex IV (technical documentation) is verified (an agent check of 10 December 2026, signed off by the owner on 17 December 2026), and Art. 78 (confidentiality) is verified by an agent check (counsel to re-check); see Lessons 2.2 and 2.1 for their text. ISO/IEC 42006 and 42001 are recorded as metadata only.

## 1. Kinds of audit, kinds of assurance

### 1.1 A working definition

Raji and colleagues ([[src:raji-2020-accountability-gap|Abstract]]) begin from the IEEE software standard's definition of an audit as "an independent evaluation of conformance of software products and processes to applicable regulations, standards, guidelines, plans, specifications, and procedures" (their section 2.1). Every element of that definition is a scoping decision: *independent* of whom, *evaluation* by what method, *conformance* to which criteria, of which *products and processes*.

### 1.2 Three objects of audit

*Practice vocabulary, not law:*

- A **compliance audit** tests conformance to legal requirements or internal policy: does the logging retention meet Art. 19(1)? Are declines above 18% PD reviewed as the Art. 22 safeguards require?
- A **technical audit** tests the system's properties: accuracy and calibration by subgroup, robustness, drift, explanation stability, security. Mökander and colleagues distinguish governance audits, which "focus on the organisation designing or deploying AI systems", from technology audits, which "focus on assessing a technical system's properties" (their section 3).
- A **governance audit** tests the organisation around the system: roles and accountability, risk management, the quality management system, change control, incident handling.

For large language models, Mökander and colleagues propose three layers: "governance audits (of technology providers that design and disseminate LLMs), model audits (of LLMs after pre-training but prior to their release), and application audits (of applications based on LLMs)", which "complement and inform each other" ([[src:mokander-2023-auditing-llms|Abstract]]). They add that the layers "only provide effective assurance when coordinated" (section 4.1). The layering transfers to Quillmere. A governance audit of Quillmere's QMS and an application audit of QPD Engine answer different questions. Neither alone can say whether the Help Assistant, built on a vendor's general-purpose model, behaves as Quillmere's instructions assume, because the model layer belongs to the vendor.

### 1.3 Who gives the assurance

*Practice vocabulary, not law:* **first-party** assurance is given by the organisation about itself (self-assessment, management testing). **Second-party** assurance is given by someone with a commercial interest in the result, such as a customer auditing a supplier under contract, like Quillmere auditing the categoriser vendor in Week 6. **Third-party** assurance is given by an independent body, such as an external auditor or a certification body.

Then place the AI Act's conformity assessment among them. For Annex III points 2 to 8, which include QPD Engine (point 5(b)), "providers shall follow the conformity assessment procedure based on internal control as referred to in Annex VI, which does not provide for the involvement of a notified body" ([[src:eu-ai-act-2024-1689|Art. 43(2)]]). Annex VI has three working steps. "The provider verifies that the established quality management system is in compliance with the requirements of Article 17." "The provider examines the information contained in the technical documentation in order to assess the compliance of the AI system with the relevant essential requirements set out in Chapter III, Section 2." "The provider also verifies that the design and development process of the AI system and its post-market monitoring as referred to in Article 72 is consistent with the technical documentation" ([[src:eu-ai-act-2024-1689|Annex VI]], points 2-4).

So for QPD Engine, the legally required conformity assessment is first-party: Quillmere audits itself. Among Annex III systems, only the biometric systems of point 1 may or must go to a notified body ([[src:eu-ai-act-2024-1689|Art. 43(1)]]); systems under Annex I follow the procedures of their own sectoral legislation (Art. 43(3), replaced in 2026 and not relied on here). The Commission may move points 2 to 8 to the notified-body procedure by delegated act, "taking into account the effectiveness of the conformity assessment procedure based on internal control referred to in Annex VI" ([[src:eu-ai-act-2024-1689|Art. 43(6)]]). Three consequences follow:

1. **Annex VI is an audit programme in outline.** Its three steps map onto a governance audit (the QMS), a documentation audit (Section 2, against the technical documentation, whose content is specified in [[src:eu-ai-act-2024-1689|Annex IV]]) and a consistency audit (practice against documentation).
2. **Its independence is whatever Quillmere builds in.** The law does not say who inside the provider performs the steps. *Interpretation:* a provider that has the team that built the model also verify its conformity has complied with the form of Annex VI and given itself very little assurance.
3. **Certification is a different thing.** ISO/IEC 42006:2025 sets requirements for bodies that audit and certify AI management systems ([[src:iso-iec-42006-2025|Metadata]], metadata only, UNVERIFIED). A certificate against ISO/IEC 42001 is third-party assurance about a *management system*. It is not a conformity assessment of a *high-risk AI system* under the AI Act, as Week 5 showed.

## 2. Scoping an engagement

Raji and colleagues frame an internal audit as a framework in which "each stage of the audit yields a set of documents that together form an overall audit report" ([[src:raji-2020-accountability-gap|Abstract]]), in five stages: "Scoping, Mapping, Artifact Collection, Testing and Reflection (SMACTR)" (their section 4). Whether or not you use their stages, an engagement needs written answers to seven questions before any evidence is collected.

| Question | Quillmere example | What goes wrong if it is skipped |
|---|---|---|
| Objective | Readiness of QPD Engine for 2 December 2027, or root cause of a May 2028 incident | The board hears "audit" and expects a verdict the work cannot give |
| Subject | QPD Engine, the Help Assistant, the partners' use, the organisation's QMS | Findings about the organisation are drawn from evidence about one system |
| Criteria | Verified AI Act provisions; GDPR Arts. 22 and 35; Quillmere's lending policy; NIST AI RMF (voluntary) | Law and voluntary frameworks are mixed, and gaps against a framework read as legal breaches |
| Period | The model version in production on a stated date, or a stated quarter | A test of today's model is reported as evidence about last year's decisions |
| Access | People, documents, data sets, environments, logs, vendors | Limits on access go unrecorded and later read as clean results |
| Independence | Who performs it, who they report to, what they built | The auditor tests their own work |
| Deliverable | A draft report with findings, limitations and legal-review items | The report is read as an opinion on compliance |

*Practice vocabulary, not law:* external assurance standards distinguish **reasonable assurance** (a positive statement, with extensive evidence) from **limited assurance** (a negative statement, "nothing has come to our attention"). An AI audit in this Academy gives neither about legal compliance. It reports findings against stated criteria, with the evidence for each.

## 3. Evidence: sufficient, appropriate, timely

### 3.1 Kinds of evidence

From weakest to strongest, as a rule of thumb (*good practice, not law*):

1. **Inquiry.** Someone says it happens.
2. **Documentation.** A policy, a model card, a test plan, the technical documentation.
3. **Records.** Logs, tickets, approvals, minutes, override records, each with a date.
4. **Observation.** The auditor watches the process run.
5. **Re-performance.** The auditor runs the control or the test again and gets the same result.

A finding needs evidence that is **relevant** (it bears on the criterion), **reliable** (it would be hard to produce if the fact were false), **timely** (it covers the period in scope) and **sufficient** (enough of it, sampled properly). Week 6's distinction between **design** and **operating effectiveness** decides which kind is needed. A policy can show design. Only records or re-performance can show operation.

### 3.2 Applying it to Quillmere

- The 2024 model card is documentation about a model four retrains ago. It is evidence of what was claimed about the 2024 model, and of nothing about the current one.
- "Overrides are logged but not analysed" (Week 1): the override log is a record that the control ran. It is not evidence that the control works against automation bias, which needs an analysis of override rates and directions.
- The monthly dashboard is a record that monitoring operates. It is evidence *against* the claim that segment degradation is treated, because it shows only aggregate rates.

### 3.3 What the logs allow

High-risk systems must "technically allow for the automatic recording of events (logs) over the lifetime of the system" ([[src:eu-ai-act-2024-1689|Art. 12(1)]]). Providers keep the logs under their control "for a period appropriate to the intended purpose of the high-risk AI system, of at least six months, unless provided otherwise in the applicable Union or national law, in particular in Union law on the protection of personal data" ([[src:eu-ai-act-2024-1689|Art. 19(1)]]), and deployers likewise ([[src:eu-ai-act-2024-1689|Art. 26(6)]]). Quillmere keeps model inputs and outputs for 30 days. An audit in May of April's decisions can therefore re-perform almost nothing. That is a finding (a retention gap against Arts. 19(1) and 26(6) once they apply, Week 6). It is also a **limitation**: the report must say that April's decisions could not be tested, and why. Silence would let the reader assume they were tested and passed.

### 3.4 Technical background: re-performance tests

*Technical background (good practice, not law):* a technical audit of a credit model typically re-performs, on a holdout sample the auditor controls:

- discrimination and calibration overall and by subgroup (age band, sex, country, postcode cluster, channel), against the metrics and "prior defined metrics and probabilistic thresholds" the provider's test plan set ([[src:eu-ai-act-2024-1689|Art. 9(8)]]);
- **version identity**: that the artefact tested is the one in production, shown through model hashes, deployment records and log fields;
- stability of the explanation tool: whether the "top 5 reason codes" change materially for near-identical applicants;
- robustness to input shift: the categoriser's labels, missing open-banking data;
- for the Help Assistant, a red-team sample against the scope set in Week 6.

The auditor's discipline is to define the test and the threshold for a finding *before* seeing the result, the same rule Art. 9(8) applies to the provider.

## 4. Findings and the limits of what an audit can say

### 4.1 Writing a finding

*Practice vocabulary, not law:* a well-formed finding has five parts.

- **Criterion:** what should be the case, with its source and its verification status.
- **Condition:** what is the case, with the evidence for it.
- **Cause:** why the condition differs from the criterion.
- **Effect:** what follows, for people and for the organisation.
- **Recommendation:** what to change, and who owns it.

The Compliance Lab's gap analysis already separates **substantive** findings (bearing on whether a duty is met) from **record-hygiene** findings (incomplete records). Keep that separation in the report.

### 4.2 The limitations section

The Compliance Lab's draft audit report generates three limitations mechanically. It was generated from recorded data and "cannot detect issues that were never recorded". No interviews, testing or document inspection were performed. Application dates reflect the sources as checked. Those three lines are the floor, not the section. An auditor adds at least:

- **scope limitations:** what was excluded, and why;
- **evidence limitations:** what could not be tested (April's decisions, the vendor's model), and the effect on each finding;
- **legal-basis limitations:** every criterion whose provision is not verified in the library, named, with no statement of its content;
- **assumptions:** each fact assumed, such as Quillmere's licence status, which the file leaves open;
- **independence limitations:** who performed the work, and their relationship to the subject;
- **legal review:** every item that needs independent legal review.

Raji and colleagues are candid about the last-but-one point: "Internal auditors necessarily share an organizational interest with the target of the audit", and "internal audits are only one important aspect of a broader system of required quality checks and balances" (their section 5). Mökander and colleagues warn that "it is important to remain realistic about what auditing can reasonably be expected to achieve" ([[src:mokander-2023-auditing-llms|Abstract]]).

### 4.3 Sentences an audit report never contains

The project rule is that a report never states or implies that an organisation is compliant. In practice:

| Do not write | Write instead |
|---|---|
| "QPD Engine complies with the AI Act." | "Against the criteria and evidence in section 2, we identified the findings in section 4. We did not test [X]." |
| "No issues were found with human oversight." | "We found no exception in the 25 middle-band decisions we sampled from 1-14 May 2028. We did not test automatic declines, which are not reviewed." |
| "Quillmere is ready for 2 December 2027." | "Of the 31 obligations in scope, 12 have controls with operating evidence for the period; findings 1-9 remain open." |
| "The DPIA satisfies Art. 27." | "Inspect the actual DPIA against every Art. 27(1) element; record the sections that meet obligations and identify any gaps, including in period and frequency, implemented oversight and complaints." |

Marking a report version "reviewed" in the Compliance Lab requires a named reviewer, and the app's confirmation calls it "a record of review, not a legal approval". The same holds for the audit report itself.

## 5. When the auditor is the authority

An audit that would not survive a market surveillance authority's scrutiny is of limited use. The authority's starting powers are concrete:

- On "a reasoned request by a competent authority", the provider must give "all the information and documentation necessary to demonstrate the conformity of the high-risk AI system with the requirements set out in Section 2" ([[src:eu-ai-act-2024-1689|Art. 21(1)]]), and access to the logs it controls ([[src:eu-ai-act-2024-1689|Art. 21(2)]]).
- The authority "shall be granted full access by providers to the documentation as well as the training, validation and testing data sets used for the development of high-risk AI systems" ([[src:eu-ai-act-2024-1689|Art. 74(12)]]).
- It may have the source code, on a reasoned request, only where that is necessary to assess conformity with Section 2 and "testing or auditing procedures and verifications based on the data and documentation provided by the provider have been exhausted or proved insufficient" ([[src:eu-ai-act-2024-1689|Art. 74(13)]]). The law itself treats auditing on data and documentation as the first resort.
- Where it has sufficient reason to consider that a system presents a risk, it "shall carry out an evaluation of the AI system concerned in respect of its compliance with all the requirements and obligations laid down in this Regulation", with "particular attention" to vulnerable groups ([[src:eu-ai-act-2024-1689|Art. 79(2)]]).

Information the authority obtains is treated under the confidentiality obligations of Art. 78 (Art. 74(14)). [[src:eu-ai-act-2024-1689|Art. 78]] requires confidentiality of information obtained in carrying out tasks under the Act; see Lesson 2.1. The quality management system must already provide for "the handling of communication with national competent authorities" and for "systems and procedures for record-keeping of all relevant documentation and information" ([[src:eu-ai-act-2024-1689|Art. 17(1)]], points (j) and (k)). An internal audit that has located and indexed the evidence an authority would ask for has prepared the organisation for Lesson 7.3's last inject.

## Policy debates to keep in view

- **Self-assessment or third-party audit?** For: internal control under Annex VI is cheaper, faster and draws on the provider's own expertise, and notified-body capacity for AI is scarce (Art. 43(6) makes capacity a factor). Against, stated as its proponents would: a provider assessing its own credit-scoring system has every incentive to find it conforming, and the people affected bear the error. What evidence would justify using the Art. 43(6) power for point 5(b)?
- **Audit-washing.** An audit market can sell reassurance rather than scrutiny. Which design features (scope disclosure, auditor rotation, publication of limitations, liability) push it the other way, and which of them would you require by law?
- **Who audits the model layer?** Quillmere cannot audit the vendor's general-purpose model behind the Help Assistant. Mökander and colleagues argue that coordinated audits at the provider level are needed. Is that a job for contracts (Week 6), for the GPAI obligations ([[src:eu-ai-act-2024-1689|Art. 53]], taught in Lesson 2.3), or for public authorities?

## Summary

An audit is an independent evaluation of conformance to stated criteria. Every element of that definition is a scoping decision. Compliance, technical and governance audits test different objects, and first-, second- and third-party assurance differ in who gives it. For Annex III points 2-8, including credit scoring, the AI Act's conformity assessment is internal control without a notified body (Art. 43(2)). In Annex VI, the provider verifies the QMS against Art. 17, examines the technical documentation against Section 2 and checks that practice matches the documentation. The Commission may move these systems to third-party assessment (Art. 43(6)). Certification of a management system (ISO/IEC 42006 and 42001, metadata only) is not conformity assessment. An engagement fixes its objective, subject, criteria, period, access, independence and deliverable before collecting evidence. Evidence must be relevant, reliable, timely and sufficient. Re-performance beats inquiry, and operation needs records, not policies. Log retention (Arts. 12(1), 19(1), 26(6)) decides what can be tested. Findings state criterion, condition, cause, effect and recommendation. The limitations section names scope, evidence, legal-basis, assumption and independence limits and the items for legal review, and the report never states or implies compliance. Authorities can demand documentation, logs and data sets, and source code only after testing on data and documentation proves insufficient (Arts. 21, 74(12)-(13), 79(2)).
