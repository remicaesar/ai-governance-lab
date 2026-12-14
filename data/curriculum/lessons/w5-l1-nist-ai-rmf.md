---
slug: w5-l1-nist-ai-rmf
week: 5
order: 1
title: "The NIST AI RMF, its Playbook and the Generative AI Profile: using a voluntary framework precisely"
track: t6-standards
competencies: [GOVERNANCE_DESIGN, OPERATIONAL_COMPLIANCE, TECHNICAL_UNDERSTANDING]
estimatedMinutes: 110
prerequisites:
  - "Week 1, Lesson 3 (principle, framework, guidance and law; the four NIST functions named)."
  - "Week 2, Lesson 3 (how QPD Engine, QFS Fraud Screen and Quillmere Help Assistant are classified under the AI Act)."
objectives:
  - "Navigate the AI RMF Core from function to category to subcategory, cite a subcategory by its identifier, and say what Part 1 of the Framework means by risk, risk tolerance, prioritisation and residual risk."
  - "Use the Playbook and AI RMF profiles for what they are: suggested actions that are neither a checklist nor a sequence, and current and target profiles that reveal gaps."
  - "Apply the twelve risks of the Generative AI Profile (NIST AI 600-1) and its suggested actions to the Quillmere Help Assistant, naming for each risk the subcategory, the evidence it would produce and the legal provision, if any, that the evidence serves."
  - "Place the OECD Framework for the Classification of AI Systems beside the AI Act's use-based tiers, and say precisely what conformity with a voluntary framework does not establish."
primaryReadings:
  - { sourceId: nist-ai-rmf-1-0, pinpoint: "Part 1 §1; Part 2 §5; Part 2 §6", note: "Verified in the library: framing risk (1.1-1.2.4), the Core and its four tables, and profiles. Read Tables 1-4 in full; this lesson quotes only some subcategories." }
  - { sourceId: nist-ai-600-1, pinpoint: "Sec. 1; Sec. 2; Sec. 3", note: "Verified in the library: the profile's scope, its twelve risks and the structure of its suggested actions. Read section 2 in full before the exercise." }
  - { sourceId: nist-ai-rmf-playbook, pinpoint: "NIST and AIRC Playbook pages", note: "Verified for its nature, structure and status. The individual suggested actions were not read for this lesson: open the Playbook's filters for MAP 1.1 and MEASURE 2.11 yourself." }
secondaryReadings:
  - { sourceId: oecd-ai-classification-framework-2022, pinpoint: "Executive summary; Box 5", note: "Verified in the library: the five dimensions, the statement of what the framework does not cover, and the Box 5 risk criteria." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 3(2); Art. 9(1)-(2); Art. 50(1)", note: "The legal counterparts: the AI Act's own definition of risk, the risk management system it requires of high-risk providers, and the disclosure duty for the Help Assistant." }
  - { sourceId: nist-ai-rmf-index, pinpoint: "Resource page", note: "An index to NIST's AI RMF resources, crosswalks and profiles." }
  - { sourceId: iapp-aigp-bok-v2-1, pinpoint: "Domain II", note: "Coverage target only (competency II.D). UNVERIFIED in this library: an agent reading awaits the owner's sign-off. Its performance indicators are IAPP copyright and are not reproduced." }
provisions:
  - { sourceId: nist-ai-rmf-1-0, pinpoint: "Part 1 §1", why: "Risk as the composite of an event's probability and the magnitude of its consequences; the Framework does not prescribe risk tolerance; residual risk is what remains after treatment." }
  - { sourceId: nist-ai-rmf-1-0, pinpoint: "Part 2 §5", why: "The Core: four functions, their categories and subcategories (Tables 1-4). 'Actions do not constitute a checklist, nor are they necessarily an ordered set of steps.'" }
  - { sourceId: nist-ai-rmf-1-0, pinpoint: "Part 2 §6", why: "Profiles: use-case, temporal (current and target) and cross-sectoral. Comparing a current with a target profile reveals gaps." }
  - { sourceId: nist-ai-600-1, pinpoint: "Sec. 2", why: "The twelve risks unique to or exacerbated by generative AI, from CBRN information to value chain and component integration." }
  - { sourceId: nist-ai-600-1, pinpoint: "Sec. 3", why: "Suggested actions organised by AI RMF subcategory, with Action IDs such as GV-1.3-002 and MG-4.3-001." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 3(2)", why: "The AI Act's own definition of risk: 'the combination of the probability of an occurrence of harm and the severity of that harm'. Compare it with NIST's." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 9(1)", why: "A legal duty to establish, implement, document and maintain a risk management system for a high-risk AI system: what no voluntary framework can be." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 50(1)", why: "The Help Assistant's provider must design it so that people are told they are interacting with an AI system, unless that is obvious." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 15(1)(h)", why: "Meaningful information about the logic involved in automated decision-making: what the Help Assistant is often asked to explain, and must not invent." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 53(1)", why: "The obligations of providers of general-purpose AI models, including documentation for downstream providers; taught from the text in Week 2, Lesson 3." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 101", why: "Fines for providers of general-purpose AI models, imposed by the Commission; taught in Week 2, Lesson 1." }
socraticQuestions:
  - "Before reading on: Quillmere's board minutes say 'we have adopted the NIST AI RMF'. Write down three things that sentence could mean in practice, and what document you would ask for to find out which one is true."
  - "NIST defines risk as a composite of probability and magnitude; the AI Act defines it as a combination of the probability of harm and its severity. Are these the same concept? Where could the difference in wording matter for a credit applicant?"
  - "The Framework 'does not prescribe risk tolerance'. Who, then, should set Quillmere's tolerance for wrongful declines of thin-file applicants, and should the law have a say?"
  - "The Help Assistant confidently tells a declined applicant that 'your postcode was the main reason'. Which of the Generative AI Profile's twelve risks is that, which Core subcategory should have caught it, and which legal duty is now engaged?"
  - "If a framework is voluntary, why would a regulator, a court or a counterparty care whether you followed it?"
exercises:
  - { id: w5-l1-ex1, title: "The Help Assistant through the Generative AI Profile", prompt: "Take the Quillmere Help Assistant (a general-purpose model behind a vendor API, with retrieval over Quillmere's FAQ and the applicant's decision record; it explains decisions and can open a complaint ticket). Build a table with one row for each of the Generative AI Profile's twelve risks that applies, and a short reason for each one you exclude. For each row give: the risk as NIST names it; the AI RMF subcategory you would manage it under (use Tables 1-4, and say whether NIST AI 600-1 lists suggested actions for that subcategory); the evidence an auditor could inspect (a test set and result, a log, a policy, a sign-off, a complaint metric); and the legal provision the evidence would serve, if any, among those verified in the library (for example AI Act Art. 50(1), GDPR Art. 15(1)(h)), or 'none: good practice only'. Mark every row that would rest on a provision not yet verified in the library." }
  - { id: w5-l1-ex2, title: "A current and a target profile for QPD Engine", prompt: "Write an AI RMF current profile and target profile for QPD Engine covering ten subcategories of your choice, at least two from each function, using only facts in the Quillmere case file (for example: monitoring is aggregate-only; overrides are logged but not analysed; logs are kept 30 to 90 days; underwriters see five reason codes). For each subcategory state the current outcome, the target outcome, the gap, and the evidence that would show the target was reached. Then rank the gaps: first by harm to applicants, then by legal exposure, and say where the two rankings differ and why. Save it as written work." }
  - { id: w5-l1-ex3, title: "Transfer: the Tidewren agent", prompt: "Open the Tidewren case (agentic payments assistant). Apply the Generative AI Profile to the Errands Agent's September 2026 incident, in which an email instructed 'the assistant' to change a supplier's bank details and the user approved a EUR 212 payment to the new account. Name the profile's risks the incident shows, the RMF subcategories under which Tidewren should have managed them (consider MANAGE 2.4 and MANAGE 4.3), and the suggested action you would adopt first. Then say in three sentences what the profile cannot tell Tidewren: which of its duties are legal, and to whom it owes them. Do not state the content of any provision the library has not verified; the Tidewren pack lists the payment and US pointers as unverified." }
quizId: w5-l1-quiz
---

## Why a voluntary framework has to be used precisely

This week turns from law to the instruments that organisations use to *operate* under law: frameworks, standards and risk methods. Week 1 named the four NIST functions; Week 2 classified Quillmere's three systems. This lesson reads the US National Institute of Standards and Technology's AI Risk Management Framework (AI RMF 1.0) closely enough to use it on a real system, and then applies its Generative AI Profile to the Quillmere Help Assistant. Lesson 2 turns to management-system and harmonised standards, and Lesson 3 to risk assessment as a method and as a legal requirement under AI Act Art. 9.

Everything below is stated as of 10 December 2026. The NIST documents are quoted from the copies verified in the library on that date. They are **guidance** in the sense of Week 3's four labels: the Framework itself says it is "intended to be voluntary, rights-preserving, non-sector-specific, and use-case agnostic" ([[src:nist-ai-rmf-1-0|Overview]]). Nothing in it binds Quillmere. Its value is that it gives a shared vocabulary, a structure of outcomes and a body of suggested practice that can produce *evidence*, and evidence is what a legal duty eventually asks for.

A note on sources, as in Weeks 2 and 3. Every provision cited with a link is recorded as **verified** in the library. Provisions that are **not yet verified in the library** are named with that note, and their content is not stated.

The AI Act's obligations for providers of general-purpose AI models (Art. 53) and the fines for them (Art. 101) are verified and taught in Week 2 (Lessons 3 and 1); this lesson refers to them without teaching them again.

A note on time. On 9 December 2026 NIST released a draft revision of the Framework, which its Playbook page describes as "the first update to the 2023 AI RMF", with comments sought before 8 February 2027 ([[src:nist-ai-rmf-playbook|NIST Playbook page]]). The draft (NIST SP 2400-101 ipd) is recorded in the library as `nist-sp-2400-101-ipd`, UNVERIFIED: only its front matter and Introduction were read, and a verified reading of it is not in the library. This lesson teaches AI RMF 1.0, which is the version in force for anyone who has adopted it; check the draft's status before you rely on this lesson after February 2027.

## 1. Part 1: what the Framework means by risk

Part 1 of the Framework frames risk before it offers any process. Four of its ideas recur through this week.

**Risk is a composite.** "In the context of the AI RMF, risk refers to the composite measure of an event's probability of occurring and the magnitude or degree of the consequences of the corresponding event" ([[src:nist-ai-rmf-1-0|Part 1 §1]]). The consequences can be positive or negative, and harm "can be experienced by individuals, groups, communities, organizations, society, the environment, and the planet". Compare the AI Act's definition, which is narrower and one-directional: "'risk' means the combination of the probability of an occurrence of harm and the severity of that harm" ([[src:eu-ai-act-2024-1689|Art. 3(2)]]). *Interpretation:* both definitions are two-factor, but the AI Act's speaks only of harm, and its "severity" is a property of the harm itself, whereas NIST's "magnitude or degree of the consequences" also admits benefits. When a Quillmere memo nets benefits against harms to justify a design choice, it is reasoning in NIST's frame, not the AI Act's.

**Measurement is hard, and its absence proves nothing.** "The inability to appropriately measure AI risks does not imply that an AI system necessarily poses either a high or low risk" ([[src:nist-ai-rmf-1-0|Part 1 §1]]). The Framework lists the reasons: third-party data and systems whose developers do not disclose their metrics; emergent risks; the absence of robust, verifiable metrics; risk that changes across the lifecycle; the gap between laboratory and real-world settings; inscrutability; and the lack of a human baseline. It warns that measurement approaches "can be oversimplified, gamed, lack critical nuance, become relied upon in unexpected ways, or fail to account for differences in affected groups and contexts". QPD Engine's monthly dashboard, which reports approval and default rates overall and nothing by segment, is a textbook instance of the last failure.

**Tolerance is not prescribed.** "While the AI RMF can be used to prioritize risk, it does not prescribe risk tolerance." Risk tolerance is "the organization's or AI actor's ... readiness to bear the risk in order to achieve its objectives", and it "can be influenced by legal or regulatory requirements" ([[src:nist-ai-rmf-1-0|Part 1 §1]]). The Framework is explicit that it augments existing practice "which should align with applicable laws, regulations, and norms". Keep that sentence for Lesson 3: where the law sets the acceptability of a risk, as AI Act Art. 9(5) does for high-risk systems, an organisation's tolerance is not the last word.

**Prioritisation, and when to stop.** Unrealistic expectations of eliminating all risk waste resources, but the Framework is not permissive: "In cases where an AI system presents unacceptable negative risk levels ... development and deployment should cease in a safe manner until risks can be sufficiently managed." Residual risk is "risk remaining after risk treatment", and documenting it "will inform end users about potential negative impacts" ([[src:nist-ai-rmf-1-0|Part 1 §1]]). Finally, AI risk "should be integrated and incorporated into broader enterprise risk management". For a lender, that means credit-risk, model-risk and conduct-risk functions that already exist: the AI RMF is meant to sit inside them, not beside them.

## 2. Part 2: the Core, read as a map of evidence

The Core "is composed of four functions: GOVERN, MAP, MEASURE, and MANAGE. Each of these high-level functions is broken down into categories and subcategories" ([[src:nist-ai-rmf-1-0|Part 2 §5]]). The Framework's Tables 1 to 4 list them; you should be able to cite a subcategory by its identifier (MAP 1.5, MEASURE 2.11) as you cite an article.

Two sentences govern how the Core is used. First: "Actions do not constitute a checklist, nor are they necessarily an ordered set of steps." Second: organisations "may choose to select from among the categories and subcategories; others may choose and have the capacity to apply all", and "after instituting the outcomes in GOVERN, most users of the AI RMF would start with the MAP function and continue to MEASURE or MANAGE" ([[src:nist-ai-rmf-1-0|Part 2 §5]]). A statement that an organisation "complies with" the AI RMF is therefore close to meaningless until you know *which* subcategories it adopted, at what level, and with what evidence.

### GOVERN: the cross-cutting function

GOVERN "is a cross-cutting function that is infused throughout AI risk management and enables the other functions". Six categories. The subcategories most often relied on in a legal file:

- **GOVERN 1.1**: "Legal and regulatory requirements involving AI are understood, managed, and documented." Note what this does and does not do. It requires an organisation to *know and manage* its legal requirements; it supplies none of their content.
- **GOVERN 1.3**: "Processes, procedures, and practices are in place to determine the needed level of risk management activities based on the organization's risk tolerance."
- **GOVERN 1.6**: "Mechanisms are in place to inventory AI systems and are resourced according to organizational risk priorities." The Compliance Lab's inventory is this subcategory in software.
- **GOVERN 2.3**: "Executive leadership of the organization takes responsibility for decisions about risks associated with AI system development and deployment."
- **GOVERN 6.1**: "Policies and procedures are in place that address AI risks associated with third-party entities, including risks of infringement of a third-party's intellectual property or other rights." Quillmere's transaction categoriser and its chat model are third-party components.

### MAP: context before measurement

MAP "establishes the context to frame risks related to an AI system". After it, users "should have sufficient contextual knowledge about AI system impacts to inform an initial go/no-go decision" ([[src:nist-ai-rmf-1-0|Part 2 §5]]).

- **MAP 1.1**: intended purposes, beneficial uses, "context-specific laws, norms and expectations, and prospective settings in which the AI system will be deployed are understood and documented".
- **MAP 1.5**: "Organizational risk tolerances are determined and documented."
- **MAP 3.5**: "Processes for human oversight are defined, assessed, and documented in accordance with organizational policies from the GOVERN function."
- **MAP 5.1**: "Likelihood and magnitude of each identified impact (both potentially beneficial and harmful) based on expected use, past uses of AI systems in similar contexts, public incident reports, feedback from those external to the team that developed or deployed the AI system, or other data are identified and documented."

### MEASURE: methods, metrics and their limits

MEASURE "employs quantitative, qualitative, or mixed-method tools, techniques, and methodologies to analyze, assess, benchmark, and monitor AI risk and related impacts", and "AI systems should be tested before their deployment and regularly while in operation".

- **MEASURE 1.1**: metrics are selected "starting with the most significant AI risks", and "the risks or trustworthiness characteristics that will not – or cannot – be measured are properly documented". This is the honest answer to the measurement problems of Part 1: record what you could not measure.
- **MEASURE 2.3**: performance "measured qualitatively or quantitatively and demonstrated for conditions similar to deployment setting(s)".
- **MEASURE 2.11**: "Fairness and bias – as identified in the MAP function – are evaluated and results are documented."
- **MEASURE 3.3**: "Feedback processes for end users and impacted communities to report problems and appeal system outcomes are established and integrated into AI system evaluation metrics."

### MANAGE: treatment, response and recovery

MANAGE "entails allocating risk resources to mapped and measured risks on a regular basis", and "risk treatment comprises plans to respond to, recover from, and communicate about incidents or events".

- **MANAGE 1.2**: "Treatment of documented AI risks is prioritized based on impact, likelihood, and available resources or methods."
- **MANAGE 1.3**: responses to high-priority risks are planned and documented; "Risk response options can include mitigating, transferring, avoiding, or accepting."
- **MANAGE 1.4**: "Negative residual risks (defined as the sum of all unmitigated risks) to both downstream acquirers of AI systems and end users are documented." Quillmere's two retail partners are downstream acquirers.
- **MANAGE 2.4**: mechanisms and assigned responsibilities "to supersede, disengage, or deactivate AI systems that demonstrate performance or outcomes inconsistent with intended use".
- **MANAGE 4.1**: post-deployment monitoring plans, "including mechanisms for capturing and evaluating input from users and other relevant AI actors, appeal and override, decommissioning, incident response, recovery, and change management".
- **MANAGE 4.3**: "Incidents and errors are communicated to relevant AI actors, including affected communities."

**Reading the Core as a lawyer.** Every subcategory is an *outcome*, phrased in the passive ("are documented", "are in place"). That makes the Core a map of evidence: for each outcome, ask what document, log, test result or decision would show that it holds. That is also why it pairs naturally with legal duties that ask for evidence. *Interpretation:* an organisation that can show MEASURE 2.3 and 2.11 evidence for QPD Engine has much of what AI Act Art. 9(8) testing would require; it does not thereby show that the *metrics* were "prior defined" or that the thresholds were "appropriate to the intended purpose", which are the legal tests (Lesson 3).

## 3. The Playbook and profiles

The **Playbook** is the Framework's companion. NIST describes it as including "suggested actions, references, and related guidance to achieve the outcomes for the four functions", states that "the Framework and the Playbook are intended for voluntary use", and on its resource-centre page adds that "the Playbook is neither a checklist nor set of steps to be followed in its entirety" ([[src:nist-ai-rmf-playbook|NIST and AIRC Playbook pages]]). The Playbook will be updated after the Framework is revised. Use it as a source of *candidate* controls for a subcategory, then choose and justify; an organisation that imports every Playbook suggestion has a long document, not a risk decision.

**Profiles** are how the Framework is fitted to a setting. NIST describes three kinds ([[src:nist-ai-rmf-1-0|Part 2 §6]]):

- **use-case profiles**, "implementations of the AI RMF functions, categories, and subcategories for a specific setting or application", for example a hiring profile;
- **temporal profiles**: a **Current Profile** "indicates how AI is currently being managed and the related risks in terms of current outcomes", a **Target Profile** "indicates the outcomes needed to achieve the desired or target AI risk management goals", and "comparing Current and Target Profiles likely reveals gaps to be addressed";
- **cross-sectoral profiles**, covering models or activities used across sectors, such as large language models. The Generative AI Profile is one.

"This Framework does not prescribe profile templates." Exercise 2 asks you to write a current and a target profile for QPD Engine. In Week 6 the same gaps become a remediation plan.

## 4. The Generative AI Profile (NIST AI 600-1)

NIST AI 600-1 (July 2024) is a cross-sectoral profile for generative AI. Its working group's focus "was limited to four primary considerations relevant to GAI: Governance, Content Provenance, Pre-deployment Testing, and Incident Disclosure", so its suggested actions "primarily address these considerations" ([[src:nist-ai-600-1|Sec. 1]]). Know that scope before you treat its tables as complete.

### The twelve risks

Section 2 defines twelve risks "unique to or exacerbated by the development and use of GAI" ([[src:nist-ai-600-1|Sec. 2]]):

1. CBRN Information or Capabilities
2. Confabulation
3. Dangerous, Violent, or Hateful Content
4. Data Privacy
5. Environmental Impacts
6. Harmful Bias or Homogenization
7. Human-AI Configuration
8. Information Integrity
9. Information Security
10. Intellectual Property
11. Obscene, Degrading, and/or Abusive Content
12. Value Chain and Component Integration

Two definitions matter most for Quillmere. **Confabulation** is "the production of confidently stated but erroneous or false content (known colloquially as 'hallucinations' or 'fabrications') by which users may be misled or deceived". **Human-AI Configuration** covers arrangements that can result in "automation bias, over-reliance, or emotional entanglement" ([[src:nist-ai-600-1|Sec. 2]]). The profile also explains why risks vary: by lifecycle stage, by scope (model, application or ecosystem), by source (model, inputs, outputs, human behaviour) and by time scale. One footnote names a risk that every lender should know: "algorithmic monocultures", where "repeated use of the same model or algorithm in consequential decision-making settings like employment and lending can result in increased susceptibility by systems to correlated failures". The profile deliberately "focuses on risks for which there is an existing empirical evidence base".

### Suggested actions

Section 3 organises suggested actions by AI RMF subcategory, with Action IDs that encode the function and subcategory: "GV-1.1-001 corresponds to the first suggested action for Govern 1.1", with GV, MP, MS and MG for the four functions. "Not every subcategory of the AI RMF is included", and not every action applies to every actor: "suggested actions relevant to GAI developers may not be relevant to GAI deployers" ([[src:nist-ai-600-1|Sec. 3]]). Some actions worth knowing by heart:

- **GV-1.1-001**: "Align GAI development and use with applicable laws and regulations, including those related to data privacy, copyright and intellectual property law."
- **GV-1.3-002**: "Establish minimum thresholds for performance or assurance criteria and review as part of deployment approval ('go/'no-go') policies, procedures, and processes".
- **MS-2.5-001**: "Avoid extrapolating GAI system performance or capabilities from narrow, non-systematic, and anecdotal assessments."
- **MS-2.5-003**: "Review and verify sources and citations in GAI system outputs during pre-deployment risk measurement and ongoing monitoring activities."
- **MG-4.3-001**: "Conduct after-action assessments for GAI system incidents to verify incident response and recovery processes are followed and effective", including communicating incidents "where applicable, [to] relevant legal and regulatory bodies".

### The Help Assistant, worked

The Quillmere Help Assistant is built and branded by Quillmere on a general-purpose model accessed through a vendor's API, with retrieval over Quillmere's FAQ and the applicant's own decision record. It explains decisions and can open a complaint ticket; it takes no credit decision. Here is how the profile reads on it.

- **Confabulation.** The assistant generates an explanation of a decline. If it invents a reason ("your postcode was the main factor") that is not among QPD Engine's reason codes, it misleads the applicant about the logic of a decision. Manage it under MEASURE 2.5 (validity and reliability) with MS-2.5-003-style verification of the assistant's statements against the decision record, and under MANAGE 4.3 when it happens. The legal duty the evidence serves is not the profile's: it is Quillmere's duty, as controller, to give "meaningful information about the logic involved" in automated decision-making ([[src:eu-gdpr-2016-679|Art. 15(1)(h)]]). An assistant that confabulates the logic produces the opposite of meaningful information. *Interpretation:* a controller that delegates its explanation to a generative system remains responsible for what the system says.
- **Human-AI Configuration.** Two configurations matter: the applicant who over-trusts a fluent answer, and the six underwriters, whose three-minute median review of the middle band already shows signs of automation bias on QPD Engine. The profile's risk is about generative systems, but its warning about "excessive deference to automated systems" applies to both.
- **Data Privacy.** The assistant reads the applicant's decision record. What it retrieves, and what the vendor receives and keeps, are data-protection questions that the profile names but cannot answer.
- **Value Chain and Component Integration.** The model is the vendor's; "the vendor's model version changes" is a fact in the Tidewren case and a live question for Quillmere (see the case's "facts you may need to request"). Manage it under GOVERN 6.1 and MANAGE 3.1-3.2. The vendor may itself owe duties as a provider of a general-purpose AI model under AI Act Art. 53, which Week 2, Lesson 3 teaches; this lesson does not decide whether the vendor's documentation would satisfy them. Fines for such providers sit in Art. 101 (Week 2, Lesson 1).
- **Information Security.** Retrieval over an applicant's record plus a free-text interface invites prompt injection, the attack behind the Tidewren incident (Exercise 3).
- **Harmful Bias or Homogenization.** If the assistant's explanations or tone differ by the applicant's language or name, that is this risk; measure it under MEASURE 2.11.

The one AI Act duty that clearly attaches to the assistant on the verified record is transparency. "Providers shall ensure that AI systems intended to interact directly with natural persons are designed and developed in such a way that the natural persons concerned are informed that they are interacting with an AI system, unless this is obvious from the point of view of a natural person who is reasonably well-informed, observant and circumspect, taking into account the circumstances and the context of use" ([[src:eu-ai-act-2024-1689|Art. 50(1)]]). On the usual allocation taught in Week 2 (an interpretation, since the general-purpose AI definitions are not yet verified in the library), Quillmere, which built the assistant and offers it under its own name, is its provider. No NIST subcategory requires that disclosure; the profile's content-provenance actions are adjacent, not equivalent.

## 5. The OECD Framework for the Classification of AI Systems

The OECD's classification framework (OECD Digital Economy Papers, No. 323, February 2022) is a different kind of tool: it helps "policy makers, regulators, legislators and others characterise AI systems deployed in specific contexts" along five dimensions: **People & Planet; Economic Context; Data & Input; AI Model; and Task & Output** ([[src:oecd-ai-classification-framework-2022|Executive summary]]). It is **guidance**, and it says plainly what it is not: "To date, the framework does not address governance at the corporate, institution or AI systems level; nor does it cover the use of mitigation measures or compliance and enforcement measures along the AI system lifecycle."

Its value this week is comparative. The AI Act classifies by **listed use**: QPD Engine is high-risk because it evaluates creditworthiness (Week 2), whatever its technique. The OECD framework characterises by **context and properties**, and its Box 5 names three "typical criteria for determining the risk level of an AI application or system": "Scale, i.e. seriousness of adverse impacts (and probability)", "Scope, i.e. breadth of application, such as the number of individuals that are or will be affected" and "Optionality, i.e. degree of choice as to whether to be subject to the effects of an AI system" ([[src:oecd-ai-classification-framework-2022|Box 5]]). Run QPD Engine through those three: serious, reversible-with-effort harms (scale); every applicant and both partners' customers (scope); applicants have no real option to be scored otherwise (optionality). *Interpretation:* the AI Act's list encodes the outcome of such an assessment for named uses, which buys legal certainty at the cost of missing systems that are risky but unlisted; the OECD approach catches more but decides less. Lesson 3 uses the same three criteria as severity anchors.

## 6. What conformity with a voluntary framework does not establish

Put the lesson together as five propositions you should be able to defend.

1. **It creates no legal duty and discharges none.** The AI RMF is voluntary and, among the attributes NIST set for it, "law- and regulation-agnostic" ([[src:nist-ai-rmf-1-0|Appendix D]]). The AI Act, by contrast, requires that "a risk management system shall be established, implemented, documented and maintained in relation to high-risk AI systems" ([[src:eu-ai-act-2024-1689|Art. 9(1)]]), and specifies its content (Lesson 3). Following GOVERN to MANAGE is not the same as meeting Art. 9.
2. **It points to law without containing it.** GOVERN 1.1 and GV-1.1-001 tell you to understand and align with applicable law. They do not tell you that Art. 26(6) requires the deployer to keep logs for at least six months, or that Art. 86(1) gives an applicant a right to an explanation.
3. **It sets no thresholds.** "The AI RMF ... does not prescribe risk tolerance." The law sometimes does: Art. 9(5) requires residual risk "judged to be acceptable", and Art. 9(8) testing "against prior defined metrics and probabilistic thresholds".
4. **Its evidence is still evidence.** *Interpretation:* documentation produced under MAP, MEASURE and MANAGE is exactly what an authority, an auditor or a court will ask to see, and a coherent AI RMF programme makes a legal compliance file cheaper and more credible to build. That is the strongest argument for adopting it, and the reason Week 5's assignment maps the Core onto Quillmere's obligations.
5. **It does not decide who is responsible.** The Framework speaks of "AI actors" and shared responsibility; the AI Act allocates duties to providers, deployers and others (Week 2). A framework that is clear about activities can be silent about liability.

## Policy debates to keep in view

- **Voluntary frameworks as soft law.** A framework that procurement officers, insurers and courts start to treat as the measure of reasonable care can become binding in effect without ever being enacted. Is that a democratic deficit, or the way good practice has always become law? Take the strongest version of the view you reject.
- **Measurement before mandates.** NIST's own text concedes "the current lack of consensus on robust and verifiable measurement methods". One view: regulate outcomes only once metrics exist, or rules will reward box-ticking. The opposite view: legal duties are what create the demand for metrics. Which better describes the AI Act's Art. 9(8)?
- **Framework churn.** A draft revision appeared on 9 December 2026, and the Playbook will follow it. An organisation that hard-codes subcategory identifiers into its controls inherits that churn. How would you design a control library that survives a framework revision?
- **One country's framework, everyone's vocabulary.** The AI RMF is a US federal document used worldwide. What follows for an EU lender's governance if its vocabulary comes from NIST and its duties from Brussels?

## Summary

The AI RMF is voluntary guidance. Part 1 defines risk as a composite of probability and magnitude, does not prescribe tolerance, and warns that unmeasured risk is not low risk. Part 2's Core has four functions (GOVERN cross-cutting; MAP, MEASURE and MANAGE system-specific) broken into categories and subcategories that are outcomes, not a checklist; profiles compare current and target outcomes to find gaps. The Playbook offers suggested actions and is "neither a checklist nor set of steps". NIST AI 600-1 adds twelve generative-AI risks and suggested actions keyed to subcategories; applied to the Help Assistant it surfaces confabulation, human-AI configuration, privacy, value-chain, security and bias risks, while the legal duties that the evidence serves come from law: AI Act Art. 50(1) and GDPR Art. 15(1)(h) for Quillmere, and Art. 53 and Art. 101 (taught in Week 2) for the model vendor. The OECD classification framework characterises systems by context and offers scale, scope and optionality as risk criteria. Conformity with any of them is evidence of practice, not legal compliance.
