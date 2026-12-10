---
slug: w6-l4-production-incidents
week: 6
order: 4
title: "Running AI in production: monitoring, incidents, communication and switching off"
track: t5-compliance
competencies: [OPERATIONAL_COMPLIANCE, GOVERNANCE_DESIGN, LEGAL_ANALYSIS, TECHNICAL_UNDERSTANDING]
estimatedMinutes: 130
prerequisites:
  - "Week 6, Lessons 1-3 (controls; test plans and thresholds; vendor terms)."
  - "Week 1, Lesson 2 (distribution shift, feedback loops and failure modes)."
objectives:
  - "Design post-market and deployer monitoring for a high-risk system: metrics, slices, alert thresholds, owners and the route from an alert to a decision (Art. 72, Art. 26(5), Arts. 12 and 19)."
  - "Run an incident from detection to notification: recognise a serious incident (Art. 3(49)), apply the Art. 73 reporting periods, the deployer's duties to inform and suspend (Art. 26(5)), the provider's corrective actions (Art. 20) and, where personal data are involved, GDPR Arts. 33-34."
  - "Analyse, labelled as interpretation, how the application date of Chapter IX relates to the deferred Chapter III duties for an Annex III system."
  - "Draft an external communication plan for an AI incident, and design and test deactivation controls (Art. 14(4)(e), Art. 20(1), Art. 26(5))."
primaryReadings:
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 3(49); Art. 20; Art. 21; Art. 26(5)-(6); Art. 72(1)-(2), (4); Art. 73(1)-(11); Art. 79(1)", note: "Official Journal text. Art. 72(3) was replaced in 2026: read it in the amending act." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(30); Art. 1(40)", note: "The replaced Art. 72(3) (guidance and a template on the post-market monitoring plan by 2 September 2027) and the application dates in Art. 113." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 33; Art. 34", note: "Notification of a personal data breach to the supervisory authority, and communication to data subjects." }
secondaryReadings:
  - { sourceId: eu-ai-act-consolidated, pinpoint: "Art. 113", note: "Documentation tool without legal effect; shows Art. 113 as amended, including its general date of application." }
  - { sourceId: ec-draft-guidance-serious-incidents, pinpoint: "Title, dates and status", note: "The Commission's draft guidance and reporting template on serious incidents (a consultation document, not law). Verified for its title, dates and status only; the draft was not read." }
  - { sourceId: us-reg-e-12-cfr-1005, pinpoint: "Sec. 1005.11(a)(1)", note: "Error resolution under Regulation E: the definition of 'error'. For the Tidewren US pilot comparator." }
provisions:
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 72(1)", why: "Providers establish and document a post-market monitoring system proportionate to the technology and the risks." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 72(2)", why: "The system actively and systematically collects, documents and analyses performance data, including data from deployers, to evaluate continuous compliance with Section 2." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 72(4)", why: "Annex III point 5 systems of financial institutions may integrate post-market monitoring into systems already required by Union financial services law, at an equivalent level of protection." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(30)", why: "Replaces Art. 72(3): the system rests on a post-market monitoring plan, part of the technical documentation; Commission guidance and a template are due by 2 September 2027." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 26(5)", why: "Deployers monitor on the basis of the instructions, inform the provider, suspend use where a risk is suspected, and report serious incidents first to the provider; financial institutions' monitoring duty is deemed met through financial-services governance." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 12(2)", why: "Logging must enable recording of events relevant to risk situations, post-market monitoring and the deployer's monitoring." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 3(49)", why: "Defines 'serious incident': an incident or malfunctioning that directly or indirectly leads to death or serious harm to health, serious and irreversible disruption of critical infrastructure, infringement of Union-law obligations protecting fundamental rights, or serious harm to property or the environment." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 73(1)", why: "Providers of high-risk systems placed on the Union market report serious incidents to the market surveillance authorities where they occurred." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 73(2)", why: "Report immediately after establishing a causal link or its reasonable likelihood, and not later than 15 days after awareness." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 73(3)", why: "Two days for a widespread infringement or a serious incident under Art. 3(49)(b)." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 73(4)", why: "Ten days in the event of death." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 73(5)", why: "An incomplete initial report may be followed by a complete one." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 73(6)", why: "The provider investigates and must not alter the system in a way that may affect evaluation of the causes before informing the authorities." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 73(9)", why: "Annex III providers subject to equivalent Union reporting obligations notify only incidents under Art. 3(49)(c)." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 20(1)", why: "A provider that has reason to consider a system non-conforming immediately corrects, withdraws, disables or recalls it and informs distributors and, where applicable, deployers." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 20(2)", why: "Where the system presents a risk under Art. 79(1), the provider investigates with the reporting deployer and informs the market surveillance authorities." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 79(1)", why: "An AI system 'presenting a risk' is a product presenting a risk under Regulation (EU) 2019/1020, as far as it presents risks to health, safety or fundamental rights." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 21(2)", why: "On a reasoned request, providers give authorities access to the logs under their control." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 14(4)(e)", why: "Overseers must be able to interrupt the system through a 'stop' button or similar procedure that brings it to a halt in a safe state." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 25(1)(c)", why: "Changing the intended purpose of a non-high-risk system so that it becomes high-risk makes the person who changed it the provider: the legal hook for secondary uses." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(40)", why: "Chapter III, Sections 1-3 apply to Annex III systems from 2 December 2027." }
  - { sourceId: eu-ai-act-consolidated, pinpoint: "Art. 113", why: "The general date of application is 2 August 2026, with the exceptions listed in the third paragraph." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 33(1)", why: "Notify the supervisory authority without undue delay and, where feasible, within 72 hours of becoming aware, unless the breach is unlikely to result in a risk." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 33(5)", why: "Document every personal data breach, its effects and the remedial action." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 34(1)", why: "Communicate a breach likely to result in a high risk to data subjects without undue delay." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 34(3)", why: "When communication to data subjects is not required, including a public communication where individual notice would involve disproportionate effort." }
  - { sourceId: us-reg-e-12-cfr-1005, pinpoint: "Sec. 1005.11(a)(1)", why: "Defines 'error' for error resolution, including unauthorized and incorrect electronic fund transfers: the US comparator for Tidewren's wrong payment." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 72(3)", why: "Requires update on this record: replaced by Regulation (EU) 2026/1744 Art. 1(30). Cite the amending provision.", unverifiedShown: true }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 78", why: "Confidentiality of information that authorities obtain, to which Art. 21(3) refers; taught in Week 2 lesson (a)." }
socraticQuestions:
  - "Before reading on: QPD Engine's dashboard shows approval and default rates for all applicants together. Name three things that could go badly wrong without that dashboard moving."
  - "A retrain cuts the approval rate for applicants aged 18 to 24 in Germany by half, and no one notices for two months. Is that a 'serious incident'? Which words of Art. 3(49) would you argue over?"
  - "Art. 73 has applied, on its terms, since 2 August 2026, but the high-risk requirements for Annex III systems apply only from 2 December 2027. Does Quillmere have to report serious incidents involving QPD Engine today?"
  - "Who at Quillmere may switch QPD Engine off at three in the morning, and what happens to the applications that arrive in the next hour?"
  - "After an incident, the Help Assistant keeps answering applicants' questions about their declines. What should it say, and who decides?"
exercises:
  - { id: w6-l4-ex1, title: "A monitoring design for QPD Engine", prompt: "Replace Quillmere's monthly dashboard with a monitoring design (one page): the metrics (performance, calibration, approval and decline rates, overrides, complaints, input drift), the slices (age band, sex, country, postcode cluster, channel: direct or partner), the alert thresholds and how they relate to the thresholds in your Lesson 6.2 test plan, the owner of each alert, and what an alert triggers (investigation, suspension, a serious-incident assessment). Say which parts are Quillmere's duty as provider under Art. 72 and which as deployer under Art. 26(5). Address whether the second subparagraph of Art. 26(5) would relieve Quillmere of any of it if it were a financial institution, and what it would not relieve. Then update the segment-degradation risk in the Compliance Lab so that its status matches what your new control actually does." }
  - { id: w6-l4-ex2, title: "Tidewren: agent controls and an external communication plan", prompt: "Do Tidewren Exercise 2 (Cases → agentic payments assistant), which is a Week 6 exercise: design the agent's controls for prompt injection, payee changes, wrong payments and the kill switch, and allocate the September incident's loss. Add the one-page external communication plan for the September incident that the exercise now asks for: audiences (the affected user, other users, the payment partner, the model vendor, any authority), what each is told and when, who approves each message, and what is not said and why. Note where US pilot users stand under Regulation E § 1005.11(a)(1), which is verified, and keep every EU payment-law statement as a pointer to be verified." }
  - { id: w6-l4-ex3, title: "Incident tabletop: the March retrain", prompt: "Fictional facts, set on 6 March 2028: after the Q1 retrain went live on 1 March, one retail partner reports a spike in complaints from young applicants in Germany; your monitoring shows the approval rate for ages 18-24 in Germany fell from 41% to 22%, other segments unchanged. On 5 March a German applicant posted a screenshot in which the Help Assistant showed them another applicant's PD band and reason codes. Write the incident log for the first 72 hours (about 800 words): what you establish and when; whether each event is a serious incident under Art. 3(49) and which point; the Art. 73 period you would apply and why; Quillmere's duties as provider (Arts. 20 and 73) and the partner's as deployer (Art. 26(5)); whether the screenshot is a personal data breach and the GDPR Art. 33 and 34 decisions; what you switch off, roll back or keep running; and what you must not do to the model before telling the authority (Art. 73(6)). Label your reading of 'serious incident' as interpretation where it goes beyond the text." }
quizId: w6-l4-quiz
---

## After the release

Lessons 6.1 to 6.3 got QPD Engine to the point of release with controls, tests and contracts. This lesson is about everything after: watching the system in use, recognising when something has gone wrong, telling the right people within the legal periods, and switching it off safely when necessary. In AI governance most of the harm happens here. The model that passed every test in February meets a population in March that it was not tested on.

This lesson states the law as of 10 December 2026. Provisions cited with a link are **verified** in the library. Art. 3(49), Arts. 20 and 21 and GDPR Arts. 33 and 34 were checked against the Official Journal by agents on 10 December 2026 (counsel to re-check). The GDPR's Art. 4, other than its point (4) (profiling), is **not yet verified in the library**.

Art. 78, on the confidentiality of information that authorities obtain, was checked by an agent on 10 December 2026 (counsel to re-check) and is taught in Week 2 lesson (a); this lesson refers to it without teaching it again.

## 1. Monitoring: provider and deployer

### 1.1 The provider's post-market monitoring

"Providers shall establish and document a post-market monitoring system in a manner that is proportionate to the nature of the AI technologies and the risks of the high-risk AI system" ([[src:eu-ai-act-2024-1689|Art. 72(1)]]). The system "shall actively and systematically collect, document and analyse relevant data which may be provided by deployers or which may be collected through other sources on the performance of high-risk AI systems throughout their lifetime", allowing the provider "to evaluate the continuous compliance of AI systems with the requirements set out in Chapter III, Section 2" ([[src:eu-ai-act-2024-1689|Art. 72(2)]]). Paragraph 3 was replaced in 2026: the system "shall be based on a post-market monitoring plan", which "shall be part of the technical documentation referred to in Annex IV", and the Commission shall adopt guidance, including a template, on the plan "by 2 September 2027" ([[src:eu-ai-omnibus-2026-1744|Art. 1(30)]]).

Three things follow for a control designer.

- **Monitoring is for compliance, not only for performance.** Art. 72(2) ties it to "continuous compliance" with Section 2. That includes data representativeness (Art. 10(3)), consistent accuracy (Art. 15(1)) and the effectiveness of oversight (Art. 14). A dashboard of approval and default rates monitors a business outcome, not compliance.
- **It closes the risk-management loop.** Art. 9(2)(c) requires "the evaluation of other risks possibly arising, based on the analysis of data gathered from the post-market monitoring system" (Lesson 6.1). An alert that never reaches the risk register is half a control.
- **The plan is due before the template.** The plan is part of the technical documentation, which must exist before the system is put into service, while the Commission's template is due only by 2 September 2027. *Interpretation:* a provider cannot wait for the template, because the plan must be ready for a 2 December 2027 release. It should build the plan now and adjust it to the template when it arrives.

For financial institutions there is an integration route: for Annex III point 5 systems placed on the market or put into service by financial institutions subject to internal-governance requirements under Union financial services law, providers may integrate the necessary elements into systems and plans already existing under that legislation, "provided that it achieves an equivalent level of protection" ([[src:eu-ai-act-2024-1689|Art. 72(4)]], second subparagraph, read with the first). Integration is not exemption.

### 1.2 The deployer's monitoring

"Deployers shall monitor the operation of the high-risk AI system on the basis of the instructions for use and, where relevant, inform providers in accordance with Article 72" ([[src:eu-ai-act-2024-1689|Art. 26(5)]], first subparagraph). The deployer's monitoring is therefore bounded by the instructions for use, which is one more reason the provider's Art. 13(3) instructions must say what the deployer should watch. For financial institutions, "the monitoring obligation set out in the first subparagraph shall be deemed to be fulfilled" by complying with their internal-governance rules (second subparagraph). As Lesson 6.1 noted, on its words that deeming reaches the monitoring obligation only, not the suspension and incident duties in the same subparagraph (*interpretation*).

Quillmere is both provider and deployer of QPD Engine; its two retail partners are deployers. The monitoring design has to work across all three: what the partners see, what they report back, and how Quillmere aggregates it.

### 1.3 What to monitor, and the logs to do it

*Technical background (good practice, not law):* effective monitoring of a credit model watches four things, each sliced by the groups the test plan used (age band, sex, country, postcode cluster, channel).

1. **Inputs.** Distribution of key features and missingness (for example, a share of applicants without open-banking data). A changed transaction categoriser shows up here first.
2. **Outputs.** Score distribution; approval, decline and referral rates; the share near each threshold.
3. **Outcomes.** Default rates by PD band once loans mature, with the lag that implies (twelve-month default takes a year to observe), and early-delinquency proxies in the meantime.
4. **Human and customer signals.** Override rates and directions (Art. 14(4)(b) automation bias), review times, complaints, Help Assistant conversations about declines, partner reports.

Every alert needs a threshold set in advance, an owner, and a defined consequence: investigate, escalate, suspend, or assess as a possible serious incident. Logs make all of this possible. The system must allow recording of events relevant to identifying risk situations, to post-market monitoring and to the deployer's monitoring ([[src:eu-ai-act-2024-1689|Art. 12(2)]]). Both provider and deployer keep the logs under their control for at least six months ([[src:eu-ai-act-2024-1689|Art. 19(1)]]; [[src:eu-ai-act-2024-1689|Art. 26(6)]]). Quillmere keeps model inputs and outputs for 30 days and application logs for 90. That is a gap against both provisions unless other Union or national law, "in particular in Union law on the protection of personal data", provides otherwise. Retention set by the GDPR's storage-limitation principle has to be reconciled with the AI Act's minimum, not used to undercut it without analysis.

## 2. Incidents: what counts, who reports, how fast

### 2.1 What a serious incident is

"'serious incident' means an incident or malfunctioning of an AI system that directly or indirectly leads to any of the following: (a) the death of a person, or serious harm to a person's health; (b) a serious and irreversible disruption of the management or operation of critical infrastructure; (c) the infringement of obligations under Union law intended to protect fundamental rights; (d) serious harm to property or the environment" ([[src:eu-ai-act-2024-1689|Art. 3(49)]]).

For a credit model, point (c) does the work. *Interpretation, counsel to re-check:* a retrain that systematically declines a protected group could be "an incident or malfunctioning" that "indirectly leads to" an infringement of Union-law obligations protecting fundamental rights, such as non-discrimination or data-protection obligations. Three phrases will be argued over: whether a model working as designed is an "incident or malfunctioning" at all; whether harm to a group without proof of individual infringement is enough; and how direct the causation must be ("directly or indirectly"). The Commission's draft guidance and reporting template on serious incidents was put out for consultation (the library verifies its title, its dates, 26 September 2025 and 7 November 2025, and its status, and has not read the draft, [[src:ec-draft-guidance-serious-incidents|Title, dates and status]]). Art. 73(7) required the Commission to develop that guidance. Until it is final, record your reading and why.

### 2.2 The provider's report and its periods

"Providers of high-risk AI systems placed on the Union market shall report any serious incident to the market surveillance authorities of the Member States where that incident occurred" ([[src:eu-ai-act-2024-1689|Art. 73(1)]]). The periods are short and run from awareness:

| Situation | When to report | Source |
|---|---|---|
| Any serious incident | "immediately after the provider has established a causal link between the AI system and the serious incident or the reasonable likelihood of such a link, and, in any event, not later than 15 days after the provider or, where applicable, the deployer, becomes aware" | [[src:eu-ai-act-2024-1689|Art. 73(2)]] |
| Widespread infringement, or a serious incident under Art. 3(49)(b) | "immediately, and not later than two days after the provider or, where applicable, the deployer becomes aware" | [[src:eu-ai-act-2024-1689|Art. 73(3)]] |
| Death of a person | immediately after establishing or suspecting a causal relationship, "but not later than 10 days" after awareness | [[src:eu-ai-act-2024-1689|Art. 73(4)]] |

An initial, incomplete report may be followed by a complete one ([[src:eu-ai-act-2024-1689|Art. 73(5)]]). Use it: a report on day 3 that says what is known beats a complete report on day 16. The period must also "take account of the severity of the serious incident" (Art. 73(2), second subparagraph). Fifteen days is an outer limit, not a target.

After reporting, the provider investigates "without delay", including "a risk assessment of the incident, and corrective action", cooperates with the authorities, and "shall not perform any investigation which involves altering the AI system concerned in a way which may affect any subsequent evaluation of the causes of the incident, prior to informing the competent authorities of such action" ([[src:eu-ai-act-2024-1689|Art. 73(6)]]). That last clause is a control requirement in disguise. Before an incident, decide how you will preserve the model version, data and logs as they were, so that a rollback or a hotfix does not destroy the evidence.

One limitation matters to Quillmere. For Annex III systems placed on the market or put into service "by providers that are subject to Union legislative instruments laying down reporting obligations equivalent to those set out in this Regulation, the notification of serious incidents shall be limited to those referred to in Article 3, point (49)(c)" ([[src:eu-ai-act-2024-1689|Art. 73(9)]]). *Interpretation:* which financial-services instruments contain "equivalent" reporting obligations is not settled in this library, and the file does not say which apply to Quillmere. Note that the limitation narrows the incidents to report to the fundamental-rights category. It does not remove reporting.

### 2.3 The deployer's duties

Art. 26(5) gives the deployer three duties that go beyond monitoring ([[src:eu-ai-act-2024-1689|Art. 26(5)]]):

- **Suspend on risk.** Where deployers have reason to consider that use in accordance with the instructions "may result in that AI system presenting a risk within the meaning of Article 79(1), they shall, without undue delay, inform the provider or distributor and the relevant market surveillance authority, and shall suspend the use of that system." A system presenting a risk is a "product presenting a risk" under Regulation (EU) 2019/1020, "in so far as they present risks to the health or safety, or to fundamental rights, of persons" ([[src:eu-ai-act-2024-1689|Art. 79(1)]]).
- **Report serious incidents up the chain.** Where deployers have identified a serious incident, "they shall also immediately inform first the provider, and then the importer or distributor and the relevant market surveillance authorities of that incident".
- **Step into the provider's shoes if it cannot be reached.** "If the deployer is not able to reach the provider, Article 73 shall apply mutatis mutandis."

The retail partners therefore need, in their contracts and procedures, a route to reach Quillmere at any hour, and Quillmere needs a route to receive and triage what they send.

### 2.4 The provider's corrective actions

Separately from incident reporting, a provider that considers or has reason to consider that a system it has placed on the market or put into service "is not in conformity with this Regulation shall immediately take the necessary corrective actions to bring that system into conformity, to withdraw it, to disable it, or to recall it, as appropriate", and inform distributors and, where applicable, deployers ([[src:eu-ai-act-2024-1689|Art. 20(1)]]). Where the system presents a risk under Art. 79(1), the provider "shall immediately investigate the causes, in collaboration with the reporting deployer, where applicable", and inform the market surveillance authorities ([[src:eu-ai-act-2024-1689|Art. 20(2)]]). On a reasoned request it must give a competent authority access to the logs under its control ([[src:eu-ai-act-2024-1689|Art. 21(2)]]). Art. 21(3) says such information is treated under the confidentiality rules of Art. 78, which Week 2 lesson (a) teaches.

### 2.5 When the incident is also a personal data breach

The Help Assistant showing one applicant another applicant's PD band and reason codes is an AI failure and very probably a personal data breach. (The GDPR's definitions in Art. 4, other than point (4), are not yet verified in the library; work from the ordinary meaning and check Art. 4 before you rely on a definition.) The GDPR's clocks then run in parallel with the AI Act's:

- The controller notifies the supervisory authority "without undue delay and, where feasible, not later than 72 hours after having become aware of it", unless the breach "is unlikely to result in a risk to the rights and freedoms of natural persons"; late notifications carry reasons ([[src:eu-gdpr-2016-679|Art. 33(1)]]). The content is set by Art. 33(3), and it may come in phases (Art. 33(4)).
- The controller documents every breach, "comprising the facts relating to the personal data breach, its effects and the remedial action taken" ([[src:eu-gdpr-2016-679|Art. 33(5)]]), notified or not.
- A breach "likely to result in a high risk" is communicated to the data subject "without undue delay" ([[src:eu-gdpr-2016-679|Art. 34(1)]]), in "clear and plain language" (Art. 34(2)), unless one of the exceptions applies, such as measures that made the data unintelligible, subsequent measures that remove the high risk, or disproportionate effort, which calls for a public communication instead ([[src:eu-gdpr-2016-679|Art. 34(3)]]).

An incident procedure that has one clock for "AI incidents" and another for "data breaches", owned by different people who do not talk, will miss one of them.

## 3. When do these duties apply to QPD Engine?

This is a question to argue, not a rule to recite. What follows is *interpretation, counsel to re-check*.

The AI Act's general date of application is 2 August 2026, with exceptions ([[src:eu-ai-act-consolidated|Art. 113]]). One of them: Chapter III, Sections 1 to 3 (classification, requirements, provider and deployer obligations, including Arts. 20 and 26) apply from 2 December 2027 for Annex III systems ([[src:eu-ai-omnibus-2026-1744|Art. 1(40)]]). Arts. 72 and 73 are in Chapter IX, which is not among the exceptions, so on the face of Art. 113 they have applied since 2 August 2026. The library's notes record the same reading of Chapter IX.

But Art. 73 imposes its duty on "providers of high-risk AI systems placed on the Union market". The classification rules that make QPD Engine a high-risk system (Art. 6, in Chapter III, Section 1) apply only from 2 December 2027.

- *Reading 1:* until 2 December 2027 no Annex III system is yet a "high-risk AI system" in the legal sense, so Art. 73 has nothing to bite on for QPD Engine. On this reading, the August 2026 date changes nothing for QPD Engine before December 2027, beyond giving time to prepare.
- *Reading 2:* Art. 73 applies from 2 August 2026 to any system that meets the high-risk description, and the deferral of Chapter III defers the requirements, not the status. On this reading, Quillmere should report serious incidents now.

Two practical points survive either reading. GDPR Arts. 33 and 34 apply today. And a provider that builds its incident procedure for Reading 2 loses little if Reading 1 is right, while one that builds for Reading 1 is exposed if Reading 2 is right. Present both readings, say which you prefer and why, and record the decision.

## 4. Talking about it: the external communication plan

The AI Act and the GDPR say *who* must be told some things and *how fast*. They do not write the message. An external communication plan does, and it is prepared before the incident.

*Good practice, not law:* a plan covers, for each audience, the trigger, the message owner, the approver, the channel and the timing.

| Audience | Legal hook (where there is one) | What a good message does |
|---|---|---|
| Market surveillance authority | Art. 73; Art. 26(5) | States facts and their status (established, suspected), the system and version, the measures taken, the next report date |
| Data protection authority | GDPR Art. 33(1), (3) | Same discipline; the GDPR content items; phased if necessary |
| Affected applicants | GDPR Art. 34; Art. 26(11) and Art. 86(1) for the decision context | Clear and plain language; what happened to *them*; what they can do (ask for review, contest); a contact |
| Retail partners (deployers) | Art. 20(1) (inform deployers); the contract | Whether to suspend; what to tell their customers; what Quillmere will provide |
| Staff, underwriters, Help Assistant | Art. 26(2) support for overseers | What to say and not say; scripts; the Help Assistant reconfigured not to speculate |
| Press and public | none | One spokesperson; no admissions or speculation about causes before the investigation |

Two disciplines run through all of it. **Consistency:** every audience hears the same facts, and the regulators hear them first or at the same time. **Separation:** the factual account is kept apart from the legal analysis of liability, which counsel prepares (and which may be privileged under national law: *interpretation*).

## 5. Switching off

Deactivation is a control that most organisations have on paper and few have tested. The law asks for it in three places.

- **By design.** Overseers must be able to "intervene in the operation of the high-risk AI system or interrupt the system through a 'stop' button or a similar procedure that allows the system to come to a halt in a safe state" ([[src:eu-ai-act-2024-1689|Art. 14(4)(e)]]).
- **As a provider's corrective action.** Withdraw, disable or recall (Art. 20(1)).
- **As a deployer's duty.** Suspend use where a risk is suspected (Art. 26(5)).

The words "a safe state" carry the design work. For QPD Engine, switching off the model must not mean approving or declining everyone. It should mean, for example, routing all applications to manual underwriting with a conservative capacity limit, pausing automatic declines first because they are never reviewed, and telling partners to stop calling the API. A deactivation control therefore needs: a named role with authority to pull it at any hour; a documented fallback state; a technical switch per channel (direct and partner API); a test schedule (for example quarterly, in a staging environment, with evidence); and a recovery gate that is the release gate of Lesson 6.2.

Tidewren is the cautionary tale. Its global switch to disable the payment tool "exists in code; it has never been tested". An untested kill switch is a control with no operating evidence: one finding, and a serious one.

## 6. Secondary uses and downstream harm

Systems drift into uses they were not built for. A retail partner that starts using Quillmere's PD to set credit limits on existing accounts, or to prioritise collections, is using the output for a purpose the system may not have been assessed for. If a person changes the intended purpose of an AI system that is not high-risk so that it becomes high-risk, that person becomes the provider ([[src:eu-ai-act-2024-1689|Art. 25(1)(c)]]). For a system that is already high-risk, a new use may still fall outside the instructions for use, putting the deployer in breach of Art. 26(1). Monitoring can catch this: watch API call patterns and partner reports, and make "use for other purposes" a contract and monitoring item.

The Tidewren case adds a US comparator. Under Regulation E, the definition of "error" for error resolution includes unauthorized and incorrect electronic fund transfers ([[src:us-reg-e-12-cfr-1005|Sec. 1005.11(a)(1)]]), which is the US pilot's frame for the September wrong payment. The EU payment-services rules are not in the library and stay pointers to be verified.

## Policy debates to keep in view

- **Short reporting periods.** Fifteen days, two days, ten days. One side: authorities need early warning, and Art. 73(5) allows incomplete reports. The other: early reports are often wrong, and over-reporting buries the signal. Which design gives an authority the most useful information?
- **"Infringement of fundamental rights" as an incident.** Art. 3(49)(c) turns a legal conclusion into an operational trigger. Can an engineer on call apply it at three in the morning? Who should make the call, and how quickly?
- **Disclosure and liability.** Telling affected people promptly helps them and invites claims. Is there a tension between the transparency the law requires and the litigation strategy a lawyer would advise, and how should a governance function handle it? Take the strongest form of the view you reject.

## Summary

Providers run a documented post-market monitoring system that actively collects and analyses performance data, including from deployers, to evaluate continuous compliance with Section 2 (Art. 72(1)-(2)). It rests on a plan within the technical documentation, with Commission guidance and a template due by 2 September 2027 (Art. 72(3) as replaced by 2026/1744 Art. 1(30)). Deployers monitor on the basis of the instructions for use (Art. 26(5)); the financial-institution deeming covers that monitoring only. Logs serve monitoring and are kept for at least six months (Arts. 12(2), 19(1), 26(6)). A serious incident is defined in Art. 3(49). Providers report it to the market surveillance authority within 15 days, 2 days for widespread infringements or critical-infrastructure disruption, and 10 days for a death, with incomplete initial reports allowed and no evidence-altering investigation before informing the authority (Art. 73). Annex III providers under equivalent Union reporting regimes report only point (c) incidents (Art. 73(9)). Deployers suspend use on a suspected risk, report serious incidents first to the provider, and fall back on Art. 73 if the provider cannot be reached (Art. 26(5)). Providers take corrective action or withdraw, disable or recall (Art. 20). Personal data breaches add GDPR Arts. 33-34 in parallel. Whether Art. 73 bites on Annex III systems before 2 December 2027 is a question of interpretation. Plan communications per audience, and design deactivation to reach a safe state (Art. 14(4)(e)), with a tested switch and a fallback.
