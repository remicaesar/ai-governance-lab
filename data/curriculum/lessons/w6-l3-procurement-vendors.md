---
slug: w6-l3-procurement-vendors
week: 6
order: 3
title: "Buying AI: procurement, vendor terms and third-party risk"
track: t5-compliance
competencies: [OPERATIONAL_COMPLIANCE, LEGAL_ANALYSIS, GOVERNANCE_DESIGN]
estimatedMinutes: 120
prerequisites:
  - "Week 6, Lessons 1 and 2 (controls; data governance; release gates)."
  - "Week 2, Lesson 2 (roles along the value chain; Art. 25 as replaced in 2026)."
objectives:
  - "Identify the contract terms that allocate AI risk (use of customer data for training, model-change notice, performance commitments, information and audit rights, incident notification, sub-processors, liability, exit and deactivation) and explain what each protects."
  - "Connect those terms to the statutory duties they serve: Art. 25(4) as replaced by Regulation (EU) 2026/1744, the provider's own duties under Arts. 10, 12, 13, 15 and 18, and GDPR Arts. 28, 32 and 33(2); and name the general-purpose AI model duties in Art. 53, which are not yet verified in the library."
  - "Assess a vendor's due-diligence answers and draft an issues list with redline positions on a vendor AI addendum."
  - "Compare deployment options (vendor API, hosted instance, on-premises or edge; as-is, fine-tuned, retrieval-augmented, agentic) by risk and by their effect on who is the provider."
primaryReadings:
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(12); Art. 1(38)(b)", note: "Art. 25(2) and the first subparagraph of Art. 25(4) as replaced, and the new infringement in Art. 99(4), point (da)." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 25(1), (5); Art. 26(1); Art. 13(3); Art. 23; Art. 24", note: "Official Journal text. Art. 53 (obligations of general-purpose AI model providers) is not yet verified in the library: read it for orientation only." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 28; Art. 32(1); Art. 33(2)", note: "Processor guarantees and contract terms; security; the processor's breach notification to the controller." }
secondaryReadings:
  - { sourceId: ec-gpai-code-of-practice, pinpoint: "Publication and status", note: "Verified for its publication (10 July 2025) and its confirmation as an adequate voluntary tool; its chapters were not read." }
  - { sourceId: eu-pld-2024-2853, pinpoint: "Art. 2(1); Art. 4(1)", note: "Software is a product; the Directive applies to products placed on the market or put into service after 8 December 2026 (Art. 2(1) as corrected)." }
  - { sourceId: us-omb-m-25-22, pinpoint: "Whole memorandum", note: "UNVERIFIED: US federal AI acquisition, as a comparator. Only its title is recorded; content and date not reviewed." }
provisions:
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(12)", why: "Replaces Art. 25(4), first subparagraph: the provider of a high-risk system and a third party supplying an AI system, AI model, tools, services, components or processes used in it must specify by written agreement the information, capabilities, technical access and assistance the provider needs. Also replaces Art. 25(2)." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(38)(b)", why: "Inserts Art. 99(4), point (da): breaches of Art. 25(2) and (4) are among the infringements subject to fines." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 25(1)", why: "Putting one's name on a high-risk system, substantially modifying it, or turning a system into a high-risk one by changing its intended purpose makes a buyer the provider." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 25(5)", why: "Paragraphs 2 and 3 are without prejudice to intellectual property, confidential business information and trade secrets." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 23(1)", why: "An importer verifies conformity assessment, technical documentation, CE marking, declaration and instructions, and an authorised representative, before placing a high-risk system on the market." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 24(1)", why: "A distributor verifies CE marking, declaration and instructions for use before making a high-risk system available." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 26(1)", why: "A deployer must use the system in accordance with its instructions for use: a buyer cannot meet this without receiving them." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 13(3)", why: "The minimum content of the instructions for use: a procurement specification in all but name." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 10(2)", why: "Data-preparation operations such as labelling are part of the provider's data governance, even when a supplier performs them." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 18(1)", why: "Ten years of documentation for the provider: an exit clause that destroys a supplier's records can make that impossible." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 28(1)", why: "Only processors providing sufficient guarantees may be used." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 28(2)", why: "No sub-processor without prior specific or general written authorisation, with a right to object to changes." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 28(3)", why: "The mandatory terms of a processing contract, including documented instructions (a), assistance with Arts. 32-36 (f), deletion or return (g) and audits including inspections (h)." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 28(10)", why: "A processor that determines purposes and means becomes a controller for that processing: the legal consequence of a vendor training its models on customer data." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 33(2)", why: "The processor notifies the controller of a personal data breach 'without undue delay'." }
  - { sourceId: eu-pld-2024-2853, pinpoint: "Art. 4(1)", why: "'Product' includes software: the starting point for liability and recourse clauses after 8 December 2026." }
  - { sourceId: eu-pld-2024-2853, pinpoint: "Art. 2(1)", why: "The Directive applies to products placed on the market or put into service after 8 December 2026." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 53(1)(b)", why: "Information and documentation that general-purpose AI model providers make available to providers who integrate the model. Not yet verified in this library: an agent reading of 3 December 2026 awaits the owner's sign-off; named for orientation, content not stated.", unverifiedShown: true }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 25(4)", why: "Requires update on this record: the first subparagraph was replaced by Regulation (EU) 2026/1744 Art. 1(12)(b). Cite the amending provision; the second subparagraph (voluntary model terms) is not separately verified.", unverifiedShown: true }
socraticQuestions:
  - "Before reading on: Quillmere does not know how its transaction categoriser was trained. Is that a commercial problem, a data-protection problem or an AI Act problem? Which provision would you cite first?"
  - "A vendor's terms say it 'is not a provider of a high-risk AI system and has no obligations under the AI Act'. Can a contract make that true? What would you check?"
  - "The model vendor updates its model without notice. Which of Quillmere's own duties does that break, even if the vendor owes Quillmere nothing?"
  - "Tidewren's CTO says: 'The vendor signed the General-Purpose AI Code of Practice, so we can rely on that.' What exactly could Tidewren rely on, and what would it still need in its contract?"
  - "Fine-tuning a vendor's model, wrapping it in your own product, or connecting it to tools: which of these can change who the provider is, and under which provision?"
exercises:
  - { id: w6-l3-ex1, title: "Redline the categoriser vendor's AI addendum", prompt: "Do Quillmere Exercise 4b (Cases → fintech credit scoring). Read the fictional AI services addendum offered by the vendor of QPD Engine's transaction categoriser (scenario, section 6). Produce an issues list (one row per issue: clause, problem, the provision or interest it engages, your position, your fallback) and redline the clauses you would not sign. Rank the five issues you would walk away over. Mark each legal statement as resting on a verified provision, on a provision not yet verified in the library (name it, do not state its content), or on commercial judgement. Write your draft before you read the rubric." }
  - { id: w6-l3-ex2, title: "A due-diligence questionnaire that tests answers", prompt: "Write twelve due-diligence questions Quillmere should send the vendor of the Help Assistant's general-purpose model, grouped under: training data and use of Quillmere's data; model changes and versioning; evaluation and known limitations; security and incident notification; documentation for integrators; location of processing and sub-processors. For each question, write the answer you would accept, the answer that would be a red flag, and the evidence you would ask for. Then say which questions Art. 53(1)(b) might answer by statute once verified (name it as not yet verified in the library) and which only a contract can." }
  - { id: w6-l3-ex3, title: "Deployment options for the Help Assistant", prompt: "Quillmere is choosing how to run the Help Assistant from 2027: (a) keep calling the vendor's public API; (b) a dedicated instance in the vendor's EU cloud tenant; (c) an open-weights model fine-tuned on Quillmere's FAQ and hosted by Quillmere. For each, assess in a table: data exposure, control over model changes, availability, testability and auditability, cost, and the effect on Quillmere's role under Art. 3(3) and Art. 25(1). Label the role analysis as interpretation where it goes beyond the verified text, and recommend one option with the contract terms it needs." }
quizId: w6-l3-quiz
---

## Most AI is bought

Quillmere built QPD Engine itself, but three of its components came from someone else: the transaction categoriser that labels every bank transaction, the fraud model that declines applications before scoring, and the general-purpose model behind the Help Assistant. Tidewren built its whole product on a vendor's model. Velderhaven bought both its systems from a GovTech supplier. The governance question in each case is the same: **how does an organisation meet duties about a system it does not fully control?** Part of the answer is in the AI Act, which now requires some of it to be written into contracts. The rest is ordinary contract drafting done with the Act in mind.

This lesson states the law as of 10 December 2026. Provisions cited with a link are **verified** in the library. The obligations of providers of general-purpose AI models (Art. 53) are **not yet verified in the library**: they are named, not stated. Nothing here is a model contract. Clauses are illustrations for teaching, and their legal effect depends on the governing law and the facts.

## 1. What the AI Act says about suppliers

### 1.1 The written-agreement duty

Regulation (EU) 2026/1744 replaced the first subparagraph of Art. 25(4). It now reads: "The provider of a high-risk AI system and the third party that supplies an AI system, AI model, tools, services, components, or processes that are used or integrated in a high-risk AI system shall, by written agreement, specify the necessary information, capabilities, technical access and other assistance based on the generally acknowledged state of the art, in order to enable the provider of the high-risk AI system to fully comply with the obligations set out in this Regulation." It does not apply to third parties making tools, services, processes or components "other than general-purpose AI models" accessible to the public under a free and open-source licence ([[src:eu-ai-omnibus-2026-1744|Art. 1(12)]]).

Four features matter in practice.

1. **The duty is on both parties.** The provider *and* the supplier "shall, by written agreement, specify". A supplier's clause saying it has "no obligations under the AI Act" does not make that true. The same amending act added breaches of Art. 25(2) and (4) to the infringements that can be fined, as Art. 99(4), point (da) ([[src:eu-ai-omnibus-2026-1744|Art. 1(38)(b)]]). The fine levels in the rest of Art. 99(4) have not been re-checked in this library.
2. **The trigger is integration into a high-risk system.** Quillmere's transaction categoriser produces features that feed QPD Engine, a high-risk system. On the plain words it is a "component" or "service" used in a high-risk AI system (*interpretation*: whether a labelling service is a component or a service makes no difference to the duty).
3. **The standard is functional.** The agreement must specify what the provider needs "to fully comply with the obligations set out in this Regulation". The provider's own duties, under Art. 10 for data, Art. 11 for documentation, Art. 13 for instructions, Art. 15 for robustness and Art. 72 for monitoring, are the measure of what the agreement has to cover.
4. **Open source is carved out, except general-purpose AI models.** A free open-source library needs no agreement. An open-weights general-purpose model still does.

Art. 25(4) is marked **requires update** on the AI Act record because its first subparagraph was replaced. Its second subparagraph, on voluntary model contract terms that the AI Office may develop, is not separately verified here.

### 1.2 Role changes and hand-over

The buyer of a high-risk system can become its provider: by putting its name or trademark on it, by making a substantial modification, or by changing the intended purpose of a system so that it becomes high-risk ([[src:eu-ai-act-2024-1689|Art. 25(1)]]). When that happens, the initial provider is no longer the provider of that specific system, but it must "closely cooperate with new providers" and give the information, technical access and other assistance they need, in particular technical documentation, "known limitations and failure modes" and "targeted technical access, including for testing and validation" ([[src:eu-ai-omnibus-2026-1744|Art. 1(12)]], replacing Art. 25(2)). The initial provider escapes this duty where it "has clearly specified that its AI system is not to be changed into a high-risk AI system". All of this is "without prejudice to the need to observe and protect intellectual property rights, confidential business information and trade secrets" ([[src:eu-ai-act-2024-1689|Art. 25(5)]]).

For a buyer, the contract question follows. If you plan to rebrand, retrain or repurpose a supplier's system, does the supplier's contract say the system is not to be changed into a high-risk one? If it does, you may lose the hand-over duty exactly when you need it.

### 1.3 Buying a high-risk system as a deployer, importer or distributor

A deployer must use a high-risk system "in accordance with the instructions for use" ([[src:eu-ai-act-2024-1689|Art. 26(1)]]), so receiving complete, current instructions with the Art. 13(3) minimum content ([[src:eu-ai-act-2024-1689|Art. 13(3)]]) is a procurement requirement, not a courtesy. Velderhaven, buying from a GovTech supplier, should have specified them in the tender.

Further up the chain, an importer must verify before placing a system on the market that the conformity assessment was carried out, the technical documentation drawn up, the CE marking affixed, the declaration and instructions supplied and an authorised representative appointed ([[src:eu-ai-act-2024-1689|Art. 23(1)]]). A distributor checks the CE marking, the declaration and the instructions ([[src:eu-ai-act-2024-1689|Art. 24(1)]]). These are checks on the system's papers, and they come before it changes hands. A buyer's due diligence can borrow their structure.

### 1.4 General-purpose AI models in the chain

The Help Assistant runs on a general-purpose model accessed through a vendor's API; Tidewren's agent does too. The AI Act's Chapter V puts duties on providers of general-purpose AI models, including, in Art. 53(1)(b), information and documentation for providers who integrate the model into their AI systems. Art. 53 is **not yet verified in the library**: the agent reading of 3 December 2026 awaits the owner's sign-off, so this lesson does not state what the provision requires. Read it before you draft a clause that relies on it.

The *General-Purpose AI Code of Practice* was published on 10 July 2025, and the Commission and the AI Board confirmed it as an adequate voluntary tool ([[src:ec-gpai-code-of-practice|Publication and status]]). That is all the library has verified about it. Tidewren's CTO wrote that "the vendor signed the General-Purpose AI Code of Practice, so we can rely on that". *Interpretation:* a voluntary code that the vendor signed does not give Tidewren a contractual right to anything. It tells Tidewren what the vendor has publicly committed to and where to look. A clause that makes the relevant commitments contractual, with a right to the documentation, turns a public statement into an enforceable term.

## 2. The data-protection frame for vendors

Most AI vendors process personal data. Where the vendor processes on the customer's behalf it is a processor, and the GDPR writes much of the contract.

- The controller "shall use only processors providing sufficient guarantees to implement appropriate technical and organisational measures" ([[src:eu-gdpr-2016-679|Art. 28(1)]]).
- The processor "shall not engage another processor without prior specific or general written authorisation of the controller", and under a general authorisation it must inform the controller of changes, "thereby giving the controller the opportunity to object" ([[src:eu-gdpr-2016-679|Art. 28(2)]]).
- The contract must set out the subject-matter, duration, nature and purpose of the processing and stipulate, in particular, that the processor processes "only on documented instructions from the controller", takes the security measures required by Art. 32, assists with Arts. 32 to 36, "at the choice of the controller, deletes or returns all the personal data" at the end, and makes available all information necessary to demonstrate compliance and "allow[s] for and contribute[s] to audits, including inspections" ([[src:eu-gdpr-2016-679|Art. 28(3)]]).
- Security must be appropriate to the risk, including regular testing of its effectiveness ([[src:eu-gdpr-2016-679|Art. 32(1)]]).
- "The processor shall notify the controller without undue delay after becoming aware of a personal data breach" ([[src:eu-gdpr-2016-679|Art. 33(2)]]). The controller's own 72-hour clock runs from when *it* becomes aware (Lesson 6.4), which is why a vendor clause promising notice "within seven (7) days of confirming" a breach is a problem.

The single most important vendor term in AI procurement sits at the edge of this frame: **may the vendor use the customer's data to train or improve its models?** If it does so for its own purposes, it is no longer acting only on documented instructions. "If a processor infringes this Regulation by determining the purposes and means of processing, the processor shall be considered to be a controller in respect of that processing" ([[src:eu-gdpr-2016-679|Art. 28(10)]]). *Interpretation, counsel to re-check:* the customer then has to ask whether disclosing its applicants' data for the vendor's training is itself lawful and compatible with the purpose of collection (GDPR Arts. 5(1)(b), 6(1) and 6(4); Lesson 6.2). For Quillmere's categoriser, whose labels include "healthcare" and "donations", Art. 9(1) is also in play.

Some transfer questions (support staff outside the Union, sub-processors abroad) engage GDPR Chapter V, Arts. 44-49, whose agent readings are **not yet verified in the library**. Flag them in an issues list and leave their content out.

## 3. The terms that allocate AI risk

The checklist below is the core of the lesson. For each term: what it protects, which duty it serves, and the position a buyer like Quillmere would start from. Starting positions are judgement, not law.

| Term | What it protects | Duty it serves | Starting position for a buyer |
|---|---|---|---|
| **Use of customer data** | Purpose limitation; confidentiality; not becoming a training source for competitors | GDPR Arts. 5(1)(b), 28(3)(a), 28(10); Art. 9(1) for revealing data | No use beyond providing the service, without separate written agreement; no training on special-category-revealing fields at all |
| **Model change and versioning** | Your own testing and release gates; predictability of outputs | Art. 9(8), Art. 15(1) consistent performance, Art. 43(4) analysis on your side | Advance notice (for example 60 days) of material changes; version pinning; a test environment; right to stay on a version for a period |
| **Performance commitments** | That the component does what your system assumes | Art. 15(1) and (3): you declare accuracy you can only achieve if the component performs | Measurable service levels on the outputs that matter (for a categoriser, label accuracy by category and country), reported regularly |
| **Information and documentation** | Your ability to write your own technical documentation and instructions | Art. 25(4) as replaced; Art. 10(2)(b)-(c) for data origin and labelling; Art. 13(3) | A schedule listing the information, capabilities and technical access Art. 25(4) requires, with update obligations; confidentiality protections under Art. 25(5) |
| **Audit and inspection** | Verification rather than trust | GDPR Art. 28(3)(h); Art. 21 cooperation with authorities on your side | Audits including inspections by you or a mandated auditor; cooperation with regulators' requests |
| **Incident notification** | Your own reporting clocks | GDPR Art. 33(2); Art. 73 and Art. 26(5) (Lesson 6.4) | Notice without undue delay and within hours, covering security incidents **and** malfunctions that could cause a serious incident |
| **Logs and records** | Traceability and evidence | Arts. 12, 19 and 26(6); Art. 18(1) ten-year documentation | Access to logs under the vendor's control for at least six months; records you need retained or returned |
| **Sub-processors and location** | Control of the chain | GDPR Art. 28(2) and (4); Chapter V (not yet verified in the library) | Prior authorisation and a right to object; location commitments |
| **Liability, indemnities and caps** | Who pays when it goes wrong | Contract law; recourse under product liability (below) | Caps that reflect the harm, not the fees; carve-outs for data-protection breaches and breaches of the AI terms |
| **Suspension, exit and deactivation** | Continuity, and the ability to switch off safely | Art. 14(4)(e), Art. 20(1), Art. 26(5) (Lesson 6.4); GDPR Art. 28(3)(g) | No suspension without notice except for real emergencies; transition assistance; return of data and label history at your choice |

**Product liability.** Since 9 December 2026 there is a new reason to care about the liability clause. Under the new Product Liability Directive, the definition of a product "includes electricity, digital manufacturing files, raw materials and software" ([[src:eu-pld-2024-2853|Art. 4(1)]]), and the Directive "shall apply to products placed on the market or put into service after 8 December 2026" ([[src:eu-pld-2024-2853|Art. 2(1)]], as corrected). Who is liable to whom, and on what proof, is in provisions the library holds only as agent proposals (among them the rules on liable operators and the presumptions of defectiveness, Arts. 8 and 10, **not yet verified in the library**). An issues list should note that AI software supplied after 8 December 2026 may fall under the new regime and that recourse between supplier and customer then matters. It should not state the regime's content until it is verified.

## 4. Due diligence: asking questions that test answers

A due-diligence questionnaire is only as good as the answers it rules out. Three rules from practice, labelled as judgement:

- **Ask for evidence, not adjectives.** "Is your model tested for bias?" invites "yes". "Provide your latest evaluation report, the metrics used, the groups examined and the thresholds applied" does not.
- **Ask about change.** Most AI vendor failures are not bad models at signature but changed models a year later. Ask how versions are released, how customers are told, and what evidence accompanies a release.
- **Ask what they will not tell you, and why.** A refusal to disclose training-data sources may be a legitimate trade-secret position (Art. 25(5) recognises such interests). It is still a gap in your Art. 10 record, and you need a substitute: a summary, an independent assessment, or a contractual warranty about lawful sourcing.

The US federal government's AI acquisition memorandum, OMB M-25-22, is in the library as a comparator, but only its title has been recorded; its content and date are **not yet verified in the library**, so no comparison is drawn here.

## 5. Deployment options and their risks

How a model is run changes the risk and sometimes the role. *Technical background, with the role analysis labelled interpretation.*

| Option | What changes | Main risks | Role effect (interpretation) |
|---|---|---|---|
| Vendor's public API, model as-is | Nothing runs on your infrastructure | Data leaves your control; silent model changes; availability; limited logs | You build the AI system around the model; you are the provider of *that system* if you put it into service under your name (Art. 3(3)), as Quillmere does with the Help Assistant |
| Dedicated instance in the vendor's cloud tenant | Isolation, regional hosting, often version pinning | Configuration responsibility shared; contract must still cover training and change | As above |
| Open-weights model hosted by you | You control versions, logs and data | Your security and operations; licence terms; you carry testing the vendor no longer does | As above, and you may have to obtain from the model's publisher what Art. 25(4) requires, unless the open-source carve-out applies (it does not for general-purpose AI models) |
| Fine-tuning | Behaviour changes on your data | Your data in the weights; regression on safety behaviour | Changing a system's intended purpose so that it becomes high-risk makes you its provider (Art. 25(1)(c)). Whether fine-tuning a general-purpose *model* makes you a model provider turns on Chapter V, which is not verified here |
| Retrieval-augmented generation | Answers grounded in your documents | Leakage across users; stale or wrong documents; prompt injection through retrieved content | No change by itself |
| Agentic (tools, actions) | The system acts, not only answers | Irreversible actions; excessive agency; injection that triggers actions (Tidewren's September incident) | No change by itself; oversight and deactivation duties weigh more (Lesson 6.4) |

## Policy debates to keep in view

- **Contract as regulation.** Art. 25(4) makes private contracts carry public duties. One side: the parties know what information is needed, and a written agreement is auditable. The other: the bargaining power is with the model vendors, and "the generally acknowledged state of the art" is whatever the large vendors say it is. The AI Office's voluntary model terms are one response; are they enough?
- **Trade secrets and accountability.** Art. 25(5) protects vendors' confidential information. Can a provider demonstrate compliance (Art. 11, as replaced) for a system whose most important component it cannot inspect? Where should the line be drawn, and who should draw it: the parties, the authority, or an independent assessor?
- **Codes of practice.** A voluntary code gives a downstream buyer visibility but no rights. Should signing a code carry legal consequences for downstream reliance? Take the strongest form of the view that it should not.

## Summary

Most AI systems are built from bought components, and the AI Act now requires the provider of a high-risk system and its suppliers of AI systems, models, tools, services, components or processes to specify, by written agreement, the information, capabilities, technical access and assistance the provider needs to comply ([[src:eu-ai-omnibus-2026-1744|Art. 1(12)]], replacing Art. 25(4), first subparagraph; breaches fineable under Art. 99(4)(da)). Free open-source components other than general-purpose AI models are carved out. A buyer that rebrands, substantially modifies or repurposes a high-risk system becomes its provider (Art. 25(1)), and the initial provider must then cooperate unless it excluded high-risk conversion. Deployers need the Art. 13(3) instructions to meet Art. 26(1). The GDPR writes much of a processing contract (Art. 28(1)-(3)), makes a vendor that trains on customer data for its own purposes a controller (Art. 28(10)), and requires processors to notify breaches without undue delay (Art. 33(2)). The terms that allocate AI risk are data use, model change, performance, information, audit, incident notice, logs, sub-processors, liability and exit. The general-purpose model duties in Art. 53 and the Product Liability Directive's liability rules (Arts. 8 and 10) are not yet verified in the library. Software is a product under the new Directive, which applies to products placed on the market or put into service after 8 December 2026.
