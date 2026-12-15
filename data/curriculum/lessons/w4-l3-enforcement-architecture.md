---
slug: w4-l3-enforcement-architecture
week: 4
order: 3
title: "Who enforces? The institutional architecture of AI oversight"
track: t3-policy
competencies: [LEGAL_ANALYSIS, GOVERNANCE_DESIGN, POLICY_ANALYSIS]
estimatedMinutes: 135
prerequisites:
  - "Week 4, Lessons 1 and 2."
  - "Week 3, Lesson 2 (the UK regulator-led model and US enforcement through existing statutes)."
objectives:
  - "Map the AI Act's enforcement bodies (the AI Office, the AI Board, the advisory forum, the scientific panel, national notifying and market surveillance authorities, notified bodies, and the authorities protecting fundamental rights) and the powers the text gives each."
  - "Identify the market surveillance authority for a given system, including the financial-services and data-protection allocations in Art. 74(6) and (8) and the AI Office's exclusive competence under the new Art. 75(1)."
  - "Trace a complaint, a serious incident and a risk finding through the system for one Quillmere system, with the sanctions exposure under Art. 99(3)-(5), naming every provision not verified in the library."
  - "Compare the EU architecture with the UK's regulator-led model, US enforcement through existing statutes and Türkiye's KVKK and Rekabet Kurumu, and evaluate capacity constraints and failure modes."
primaryReadings:
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 28(1); Art. 30(1)-(4); Art. 43(1)-(2); Art. 3(49); Art. 73(1)-(11); Art. 64(1)-(2); Arts. 65-68; Art. 69(1); Art. 70(1)-(3); Art. 74; Arts. 79-80; Arts. 84-85; Art. 86(1)-(3); Arts. 87-93; Art. 78; Art. 99(3), (5); Art. 101", note: "OJ text, Chapter VII (Governance) and Chapter IX (Post-market monitoring, information sharing and market surveillance). Art. 69(2), 70(8), 75(1), 76(1) and 77(1) were replaced or amended in 2026: read them in the amending act or the consolidated text. Arts. 78 and 101 were also verified on 10 December 2026 (agent checks, counsel to re-check)." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(31); Art. 1(34)", note: "The new Art. 75(1) and (1a)-(1e), (2a) (the AI Office's exclusive competence) and the amended Art. 77." }
  - { sourceId: eu-ai-act-consolidated, pinpoint: "Art. 64; Art. 75; Arts. 75a-75d; Art. 77; Art. 99(4)", note: "As the provisions now read. The consolidated text has no legal effect: cite the amending act for the law." }
secondaryReadings:
  - { sourceId: ec-ai-office, pinpoint: "Whole page", note: "The Commission's page on the AI Office. Used only as an index." }
  - { sourceId: us-ftc-act-s5, pinpoint: "Sec. 45(a)(1)-(2)", note: "US enforcement through an existing statute: unfair or deceptive acts or practices, and the Commission's power to prevent them." }
  - { sourceId: us-cfpb-guidance-withdrawal-2025, pinpoint: "Date and withdrawn items", note: "Withdrawal of the CFPB's AI-related circulars, applicable as of 12 May 2025. Relied on for the date and those items only." }
  - { sourceId: uk-ai-regulation-response-2024, pinpoint: "Five principles", note: "The UK's regulator-led model. Policy, not legislation." }
  - { sourceId: uk-cma-agentic-ai-consumers, pinpoint: "Title, dates and the joint statement's existence", note: "Verified for its dates and for the existence of the Digital Regulation Cooperation Forum's joint statement of 30 October 2026, which was not read." }
  - { sourceId: uk-ai-security-institute, pinpoint: "GOV.UK organisation page", note: "UNVERIFIED in this library: only the page's existence was confirmed. Do not describe the Institute's powers from it." }
  - { sourceId: tr-kvkk-index, pinpoint: "Authority site", note: "The Turkish data protection authority. Used only as an index." }
  - { sourceId: tr-rekabet-index, pinpoint: "Authority site", note: "The Turkish Competition Authority. Used only as an index." }
provisions:
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 28(1)", why: "Notifying authorities assess, designate, notify and monitor conformity assessment bodies." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 30(1)-(4)", why: "Notification to the Commission and Member States, competence requirements and objection periods before notified-body activities may begin." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 43(1)-(2)", why: "Notified-body involvement depends on the conformity assessment route; Annex III points 2-8 use internal control without a notified body." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 3(49)", why: "Serious incidents include infringement of obligations under Union law intended to protect fundamental rights." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 73(1)-(11)", why: "Provider reporting to the authority where the incident occurred; deadlines, investigation, corrective action and equivalent-reporting limitation." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 64(1)", why: "The Commission develops Union expertise and capabilities in AI through the AI Office." }
  - { sourceId: eu-ai-act-consolidated, pinpoint: "Art. 64", why: "Inserted paragraph 3: the AI Office shall be allocated adequate resources for enforcement (as the text now reads)." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 65", why: "The Board: one representative per Member State; the EDPS as observer; the AI Office attends without a vote." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 66", why: "The Board advises and assists the Commission and the Member States for consistent and effective application." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 67", why: "The advisory forum: technical expertise from a balanced selection of stakeholders." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 68", why: "The scientific panel of independent experts, which supports the AI Office and can alert it to systemic risks." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 69(1)", why: "Member States may call on the scientific panel's experts to support their enforcement." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 70(1)-(3)", why: "Each Member State designates at least one notifying and one market surveillance authority, a single point of contact, and must resource them adequately." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 74(1)", why: "The Market Surveillance Regulation (EU) 2019/1020 applies to AI systems: an AI system is treated as a product." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 74(2)", why: "Market surveillance authorities report annually to the Commission and to national competition authorities information of interest for competition law." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 74(6)", why: "For high-risk systems placed on the market, put into service or used by regulated financial institutions, the financial supervisor is the market surveillance authority." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 74(8)", why: "For listed law-enforcement, migration, justice and democracy systems, the data protection authorities (or equivalent) are the market surveillance authorities." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(31)", why: "Replaces Art. 75(1) and inserts Art. 75(1a)-(1e) and (2a): the AI Office's exclusive competence for AI systems based on a provider's own general-purpose model, and for very large online platforms and search engines." }
  - { sourceId: eu-ai-act-consolidated, pinpoint: "Art. 75", why: "Art. 75 as it now reads, including the exceptions to the AI Office's competence and the four-month answer to a national request." }
  - { sourceId: eu-ai-act-consolidated, pinpoint: "Art. 75a", why: "The AI Office has all the powers of a market surveillance authority when acting under Art. 75(1)." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 75(3)", why: "A national authority unable to obtain information on a general-purpose model can request it through the AI Office, which must answer within 30 days." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(34)", why: "Amends Art. 77: authorities protecting fundamental rights obtain information from the market surveillance authority." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 79(1)-(2)", why: "An AI system presenting a risk is a 'product presenting a risk'; the authority evaluates it and requires corrective action, withdrawal or recall." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 79(5)", why: "If the operator does not act, the authority takes provisional measures to prohibit, restrict, withdraw or recall." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 80(1)", why: "Evaluation of a system the provider classified as not high-risk under Art. 6(3)." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 85", why: "Any natural or legal person may submit a complaint to the relevant market surveillance authority." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 86(1)", why: "The right to an explanation from the deployer of a decision based on an Annex III system's output." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 87", why: "Directive (EU) 2019/1937 applies to reporting infringements of the AI Act and protecting those who report." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 88(1)", why: "The Commission has exclusive powers to supervise and enforce Chapter V (general-purpose AI models), entrusted to the AI Office." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 90(1)", why: "The scientific panel's qualified alert to the AI Office." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 91(1)", why: "The Commission may request documentation from a general-purpose model provider." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 92(1)", why: "The AI Office may evaluate a general-purpose model, after consulting the Board." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 93(1)", why: "The Commission may request compliance measures, mitigation, or restriction, withdrawal or recall of a model." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 99(3)", why: "Prohibited practices: fines up to EUR 35 000 000 or 7% of total worldwide annual turnover, whichever is higher." }
  - { sourceId: eu-ai-act-consolidated, pinpoint: "Art. 99(4)", why: "Operators' obligations, including providers' (Art. 16) and deployers' (Art. 26): up to EUR 15 000 000 or 3%, whichever is higher." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 99(5)", why: "Incorrect, incomplete or misleading information to authorities: up to EUR 7 500 000 or 1%, whichever is higher." }
  - { sourceId: us-ftc-act-s5, pinpoint: "Sec. 45(a)(1)-(2)", why: "Unfair methods of competition and unfair or deceptive acts or practices are unlawful; the Commission is empowered to prevent them." }
  - { sourceId: tr-law-6698, pinpoint: "Art. 11(1)(g)", why: "The Turkish right to object to an adverse result of exclusively automated analysis, exercised against the controller (Week 3)." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 78", why: "Confidentiality of information obtained in applying the Regulation; strictly necessary requests, cybersecurity and deletion when no longer needed." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 101", why: "Commission fines on general-purpose model providers: EUR 15 000 000 or 3% of worldwide turnover, whichever is higher, for intentional or negligent infringements; applies from 2 August 2026." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 99(6)", why: "Separate fine rules for SMEs, including start-ups. Not yet verified in this library.", unverifiedShown: true }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(38)(a),(c)", why: "Replaces Art. 99(1) and inserts Art. 99(6a) (fines for small mid-caps). Not yet verified in this library: seen but not reviewed.", unverifiedShown: true }
socraticQuestions:
  - "After 2 December 2027, a rejected Quillmere applicant in Germany complains. Which authority hears it, under which instrument, and with what power? List every route before choosing one."
  - "Before reading on: name the EU bodies the AI Act creates or uses, and for each say whether it can take a binding decision against a company. How many could you place with confidence?"
  - "Why would a legislator make the financial supervisor, rather than a new AI authority, the market surveillance authority for a bank's credit model? What does it gain, and what does it risk?"
  - "The UK relies on existing regulators applying principles within their remits; the US on existing statutes enforced case by case. Which of the three architectures would catch Tidewren's September incident first, and which would never see it?"
  - "An authority with too few staff who understand machine learning receives 400 complaints a year. What does it do with them, and how would you know whether it was failing?"
exercises:
  - { id: w4-l3-ex1, title: "Enforcement-path memo for QPD Engine", prompt: "After 2 December 2027 a rejected applicant in Germany complains about Quillmere's automatic decline. Write a memo (about 1,200 words) to Quillmere's General Counsel that traces every route the complaint could take and its consequences: (1) AI Act: which market surveillance authority is relevant, and does the answer change if Quillmere turns out to be a financial institution regulated by Union financial services law (Art. 74(6)-(7)); the complaint (Art. 85); evaluation and corrective measures (Arts. 79(1)-(2), (5)); and, if Quillmere had classified QPD Engine as not high-risk, Art. 80. (2) The applicant's own rights: the explanation from the deployer (Art. 86(1)) and, under the GDPR, Art. 22 (Week 3). (3) Other law: equal treatment (Lesson 1) and credit law. (4) Sanctions exposure: which tier of Art. 99 applies to which failure (Art. 99(3), (4) as it now reads, (5)). Add a serious-incident path for QPD Engine: assume a defect causes unlawful discriminatory declines in Germany in early 2028. Assess Art. 3(49)(c), identify Quillmere as provider and deployer, the Art. 73 recipient and reporting clock, the possible Art. 73(9) limitation, investigation and corrective action. Distinguish reporting from the applicant complaint and explain whether a notified body is involved under Art. 43(2). Mark every provision you could not verify (among them Art. 99(6) and the 2026 amendments to Art. 99(1) and (6a)) and every fact you would need from the client, beginning with its licence status." }
  - { id: w4-l3-ex2, title: "Who is the market surveillance authority?", prompt: "For each system, name the authority (by type, not by country) that the text makes competent, and the provision: (a) QPD Engine, if Quillmere is a credit institution; (b) QPD Engine, if Quillmere is a non-bank lender outside Union financial services law; (c) Velderhaven's Eligibility Assistant (Annex III point 5(a)); (d) Tidewren's agent, built on a third party's general-purpose model; (e) a chatbot built by a model provider on its own general-purpose model and offered to consumers; (f) the same provider's model itself. Say where the text leaves the answer to national designation, and where the AI Office has exclusive competence under the new Art. 75(1)." }
  - { id: w4-l3-ex3, title: "Velderhaven: the capacity section of the policy brief", prompt: "Draft the enforcement-capacity section (about 400 words) of this week's Velderhaven policy brief. For each of the brief's three options (prohibit; rely on the AI Act and the GDPR; authorise in national law with safeguards), say which authority would supervise, what it would need to know and to employ (Art. 70(3) is the benchmark the AI Act itself sets), how a recipient flagged for investigation would complain and to whom, and the most likely failure mode. Use Art. 77 (as amended) to explain how a fundamental-rights body could obtain the information it needs." }
  - { id: w4-l3-ex4, title: "Four architectures, one incident", prompt: "Trace Tidewren's September incident through four architectures: the EU (AI Act market surveillance, with the AI Office's competence under the new Art. 75(1) as a question to answer, and the existing law of Lesson 1); the UK (principles applied by existing regulators, and the Digital Regulation Cooperation Forum, whose joint statement of 30 October 2026 you have not read); the US pilot (FTC Act s. 5 and, as named but not verified in the library, payments law); and Türkiye (the KVKK for the personal data; the Rekabet Kurumu has no obvious role, so say why). For each: who would learn of the incident first, by what channel, with what power to act, and how long it would take. Conclude with one design change that would make the EU architecture faster for incidents of this kind." }
quizId: w4-l3-quiz
---

## Law without an enforcer is a statement of intent

This lesson states the law as of 10 December 2026. Lesson 2 showed that a self-assessment regime is only as good as the probability of a check. This lesson asks who checks, with what powers, and with what resources. It reads Chapter VII (Governance) and Chapter IX (market surveillance) of the AI Act. Both were verified against the Official Journal by an agent on 10 December 2026 (counsel to re-check), apart from the paragraphs Regulation (EU) 2026/1744 replaced, which are read in the amending act or the consolidated text. It then compares the EU's architecture with three others.

## 1. The EU level: Office, Board, forum, panel

**The AI Office.** "The Commission shall develop Union expertise and capabilities in the field of AI through the AI Office" ([[src:eu-ai-act-2024-1689|Art. 64(1)]]). The text makes it the Commission's instrument: the Commission develops expertise "through" it, and Art. 88(1) entrusts the Commission's enforcement tasks for general-purpose models to it (section 3; the Commission's own page: [[src:ec-ai-office|Whole page]]). The 2026 amendment added that "the AI Office shall be allocated adequate resources to effectively perform its duties and exercise its powers in relation to the enforcement of this Regulation" ([[src:eu-ai-act-consolidated|Art. 64]], paragraph 3).

**The Board.** "The Board shall be composed of one representative per Member State. The European Data Protection Supervisor shall participate as observer. The AI Office shall also attend the Board's meetings, without taking part in the votes" ([[src:eu-ai-act-2024-1689|Art. 65]], paragraph 2). Its role is to "advise and assist the Commission and the Member States in order to facilitate the consistent and effective application of this Regulation" ([[src:eu-ai-act-2024-1689|Art. 66]]), through coordination, opinions and recommendations. The Board takes no binding decisions against companies.

**The advisory forum** provides technical expertise and advises the Board and the Commission, with "a balanced selection of stakeholders, including industry, start-ups, SMEs, civil society and academia" ([[src:eu-ai-act-2024-1689|Art. 67]]).

**The scientific panel** of independent experts is established by Commission implementing act "to support the enforcement activities under this Regulation" ([[src:eu-ai-act-2024-1689|Art. 68]]). It advises and supports the AI Office, notably by alerting it to possible systemic risks of general-purpose models. Member States "may call upon experts of the scientific panel to support their enforcement activities" ([[src:eu-ai-act-2024-1689|Art. 69(1)]]).

*Interpretation:* only one of these four bodies, the AI Office acting for the Commission, has enforcement powers. The others coordinate, advise or alert. The EU level enforces directly in two places only: general-purpose models (section 3) and, since 2026, a defined class of AI systems (section 2). Everything else is enforced nationally.

## 2. The national level, and who is "the" market surveillance authority

"Each Member State shall establish or designate as national competent authorities at least one notifying authority and at least one market surveillance authority" ([[src:eu-ai-act-2024-1689|Art. 70(1)-(3)]]). The authorities must exercise their powers "independently, impartially and without bias", and the Member State must designate one market surveillance authority as the single point of contact. Member States must also provide "adequate technical, financial and human resources". Their staff's competences "shall include an in-depth understanding of AI technologies, data and data computing, personal data protection, cybersecurity, fundamental rights, health and safety risks and knowledge of existing standards and legal requirements", and the requirements are to be assessed annually.

The machinery is borrowed. "Regulation (EU) 2019/1020 shall apply to AI systems covered by this Regulation", and any reference to a product in that Regulation "shall be understood as including all AI systems falling within the scope of this Regulation" ([[src:eu-ai-act-2024-1689|Art. 74(1)]]). An AI system is policed like a product.

Three allocations decide which authority is competent:

1. **Financial services.** For high-risk systems "placed on the market, put into service, or used by financial institutions regulated by Union financial services law", the market surveillance authority "shall be the relevant national authority responsible for the financial supervision of those institutions" ([[src:eu-ai-act-2024-1689|Art. 74(6)]]). This applies in so far as the system is in direct connection with the provision of those financial services. A Member State may identify another authority "in appropriate circumstances, and provided that coordination is ensured" (Art. 74(7)). For Quillmere, the answer therefore turns on the fact the case file leaves open: its licence status.
2. **Law enforcement, migration, justice and democracy.** For the listed systems, Member States designate the data protection supervisory authorities, or an authority meeting the same conditions of independence ([[src:eu-ai-act-2024-1689|Art. 74(8)]]).
3. **The AI Office's exclusive competence.** Since the 2026 amendment, "the AI Office shall be exclusively competent for the supervision and enforcement of the obligations under this Regulation" for two classes of system ([[src:eu-ai-omnibus-2026-1744|Art. 1(31)]]; as it now reads, [[src:eu-ai-act-consolidated|Art. 75]], paragraph 1). The first is "AI systems based on general-purpose AI models where the model and the system are developed by the same provider, or by providers forming part of the same undertaking as that provider". Four exceptions apply, among them systems "provided by law enforcement authorities, border management authorities and financial institutions, insofar as those AI systems fall under Article 74(6)". The second is AI systems that constitute or are integrated into a very large online platform or search engine. When it acts, the AI Office "shall have all the powers of a market surveillance authority" ([[src:eu-ai-act-consolidated|Art. 75a]]).

*Interpretation:* the new Art. 75(1) draws its line by **vertical integration**. A chatbot that a model provider builds on its own model is supervised by the AI Office. The same chatbot built by a start-up such as Tidewren on a third party's model is supervised nationally. The legislator's likely reason is that the AI Office already holds the model-level information for the integrated provider. The consequence is that two functionally identical systems can have different supervisors.

**Fundamental-rights bodies.** National bodies that "supervise or enforce the respect of obligations under Union law protecting fundamental rights, including the right to non-discrimination" can obtain information and documentation from the market surveillance authority ([[src:eu-ai-omnibus-2026-1744|Art. 1(34)]], amending Art. 77). This is how an equality body, which supervises the directives of Lesson 1, can obtain the AI-specific evidence.

**Competition authorities.** Market surveillance authorities report annually "to the Commission and relevant national competition authorities any information identified in the course of market surveillance activities that may be of potential interest for the application of Union law on competition rules" ([[src:eu-ai-act-2024-1689|Art. 74(2)]]). Lesson 4 returns to this.

### Notified bodies and market surveillance

Notifying authorities assess, designate, notify and monitor conformity assessment bodies ([[src:eu-ai-act-2024-1689|Art. 28(1)]]). Notification goes to the Commission and the other Member States; the body may begin notified-body activities only after the applicable objection period passes without objections ([[src:eu-ai-act-2024-1689|Art. 30(1)-(4)]]). A notified body performs the third-party conformity assessment where the applicable route requires it. Art. 43(1) sets out routes for Annex III point 1 systems, including assessment of the quality management system and technical documentation with a notified body. Annex III points 2-8 instead use internal control without notified-body involvement ([[src:eu-ai-act-2024-1689|Art. 43(1)-(2)]]). QPD Engine's creditworthiness use falls in point 5(b), so high-risk status alone does not require an external certificate.

*Interpretation:* conformity assessment and public enforcement answer different questions. A notified body's assessment does not replace the market surveillance authority's investigation or corrective powers under Art. 79. If an incident involves a system assessed by a notified body, the provider cooperates with that body where relevant as well as with the authorities ([[src:eu-ai-act-2024-1689|Art. 73(6)]]).

## 3. General-purpose models: the Commission enforces

"The Commission shall have exclusive powers to supervise and enforce Chapter V, taking into account the procedural guarantees under Article 94", and "shall entrust the implementation of these tasks to the AI Office" ([[src:eu-ai-act-2024-1689|Art. 88(1)]]). The toolkit escalates:

- **Alert.** The scientific panel "may provide a qualified alert to the AI Office" where it suspects that a model "poses concrete identifiable risk at Union level" or meets the systemic-risk conditions of Art. 51 ([[src:eu-ai-act-2024-1689|Art. 90(1)]]).
- **Information.** The Commission "may request the provider of the general-purpose AI model concerned to provide the documentation drawn up by the provider in accordance with Articles 53 and 55, or any additional information" ([[src:eu-ai-act-2024-1689|Art. 91(1)]]).
- **Evaluation.** The AI Office, "after consulting the Board, may conduct evaluations of the general-purpose AI model concerned", where the information is insufficient or to investigate systemic risks ([[src:eu-ai-act-2024-1689|Art. 92(1)]]).
- **Measures.** The Commission may request providers to comply, to "implement mitigation measures", or to "restrict the making available on the market, withdraw or recall the model" ([[src:eu-ai-act-2024-1689|Art. 93(1)]]).

National authorities are not cut off. A market surveillance authority that cannot conclude an investigation of a high-risk system "because of its inability to access certain information related to the general-purpose AI model" may submit a reasoned request to the AI Office, which must supply relevant information "without delay, and in any event within 30 days" ([[src:eu-ai-act-2024-1689|Art. 75(3)]]). The Commission fines model providers under [[src:eu-ai-act-2024-1689|Art. 101]] (section 4), separately from national operator fines.

## 4. From complaint to corrective action

**Complaint.** "Without prejudice to other administrative or judicial remedies, any natural or legal person having grounds to consider that there has been an infringement of the provisions of this Regulation may submit complaints to the relevant market surveillance authority" ([[src:eu-ai-act-2024-1689|Art. 85]]). Such complaints "shall be taken into account for the purpose of conducting market surveillance activities". *Interpretation:* the text gives a right to *submit* a complaint, not a right to have it decided. The complaint feeds market surveillance; it is not the start of an individual procedure. Compare the data-protection complaint, which the GDPR structures differently (its Art. 77 is not in the library's verified provisions).

**Explanation.** Separately, an affected person "shall have the right to obtain from the deployer clear and meaningful explanations of the role of the AI system in the decision-making procedure and the main elements of the decision taken" ([[src:eu-ai-act-2024-1689|Art. 86(1)]]). This applies to decisions based on the output of an Annex III system with legal or similarly significant effects. That right runs against the deployer, not the authority.

**Evaluation and measures.** An AI system presenting a risk to health, safety or fundamental rights is a "product presenting a risk" ([[src:eu-ai-act-2024-1689|Art. 79(1)-(2)]]). The authority evaluates it, giving "particular attention" to "AI systems presenting a risk to vulnerable groups", and cooperates with the fundamental-rights bodies. If the system does not comply, the authority "shall without undue delay require the relevant operator to take all appropriate corrective actions", to withdraw or to recall, within a period it prescribes. If the operator does not act, the authority "shall take all appropriate provisional measures to prohibit or restrict" the system, or to withdraw or recall it ([[src:eu-ai-act-2024-1689|Art. 79(5)]]). For a system the provider self-assessed as not high-risk, Art. 80 applies (Lesson 2; [[src:eu-ai-act-2024-1689|Art. 80(1)]]).

**Whistleblowers.** "Directive (EU) 2019/1937 shall apply to the reporting of infringements of this Regulation and the protection of persons reporting such infringements" ([[src:eu-ai-act-2024-1689|Art. 87]]). *Interpretation:* for systems the public cannot see into, insiders may be the most important source of evidence.

**Confidentiality.** The Commission, authorities, notified bodies and other persons applying the Regulation must respect the confidentiality of information they obtain, protecting in particular intellectual property, trade secrets and source code ([[src:eu-ai-act-2024-1689|Art. 78(1)]]). Authorities may request only strictly necessary data, must secure it with adequate cybersecurity measures, and delete it when no longer needed ([[src:eu-ai-act-2024-1689|Art. 78(2)]]). *Interpretation:* access to evidence and confidentiality are complementary design duties; a trade-secret claim does not itself cancel an authority's power to obtain evidence. Art. 78 applies from 2 August 2025 (Week 2, Lesson 1).

### Fines

| Tier | Conduct | Ceiling (whichever is higher) | Provision |
|---|---|---|---|
| 1 | Prohibited practices (Art. 5) | EUR 35 000 000 or 7% of total worldwide annual turnover | [[src:eu-ai-act-2024-1689|Art. 99(3)]] |
| 2 | Operators' obligations: providers (Art. 16), authorised representatives, importers, distributors, value-chain duties (Art. 25(2), (4)), deployers (Art. 26), notified bodies, transparency (Art. 50) | EUR 15 000 000 or 3% | [[src:eu-ai-act-consolidated|Art. 99(4)]] (as it now reads) |
| 3 | Incorrect, incomplete or misleading information to notified bodies or authorities | EUR 7 500 000 or 1% | [[src:eu-ai-act-2024-1689|Art. 99(5)]] |

**Model-provider fines are a separate route.** The Commission may fine a general-purpose model provider up to EUR 15 000 000 or 3% of annual total worldwide turnover in the preceding financial year, whichever is higher, for an intentional or negligent infringement, failure to answer an Art. 91 request or provision of incorrect, incomplete or misleading information, failure to comply with an Art. 93 measure, or failure to give access for an Art. 92 evaluation ([[src:eu-ai-act-2024-1689|Art. 101(1)]]). The provider must first be heard on preliminary findings (paragraph 2); the Court of Justice has unlimited jurisdiction to review the fine (paragraph 5). Art. 101 applies from 2 August 2026, rather than Chapter V's 2 August 2025 date (Week 2, Lesson 1). *Interpretation:* Quillmere's system-provider exposure under Art. 99 and its vendor's model-provider exposure under Art. 101 require separate analyses. Do not confuse AI Act Art. 101 with TFEU Art. 101 on restrictive agreements (Lesson 4).

Art. 99(6) sets separate fine rules for SMEs, including start-ups, and the 2026 amendment replaced Art. 99(1) and added a paragraph on small mid-caps (Regulation (EU) 2026/1744 Art. 1(38)(a) and (c)). All of these are **not yet verified in the library**. Check them before advising a smaller client.

## 5. Following one complaint: QPD Engine after 2 December 2027

Assume a German applicant, declined automatically by QPD Engine, complains in early 2028. Quillmere is established in the Netherlands, provides QPD Engine and uses it itself to lend in Germany, so it is provider and deployer at once (Week 2). *Interpretation*, with the facts the file leaves open:

| Route | Instrument | Body | Power | Depends on |
|---|---|---|---|---|
| AI Act complaint | Art. 85 | The relevant market surveillance authority: the financial supervisor if Quillmere is a regulated financial institution (Art. 74(6)), otherwise the authority the Member State designated | Evaluation, corrective action, withdrawal, recall (Art. 79); fines (Art. 99(4)) | Licence status; which State's authority is "relevant" for a system provided from the Netherlands and used in Germany |
| Explanation | AI Act Art. 86(1) | Quillmere as deployer | A right against the deployer | The decision being based on the system's output |
| Automated decision | GDPR Art. 22 (Week 3) | Data protection authority; courts | GDPR powers (not in the library) | Whether the decline is solely automated |
| Discrimination | Directive 2000/43/EC, through national law (Lesson 1) | Courts and, through Art. 77, equality bodies | Remedies under national law; burden shifts (Art. 8(1)) | Evidence of disparity |
| AI Office | Art. 75(1), as replaced | Not competent: QPD Engine is not based on a general-purpose model, and a financial institution's system is excepted | — | — |

The table shows the architecture's main feature: **one decline, four routes, at least three bodies**. The AI Act route is the only one that can reach the system itself, and it starts with a complaint that the authority need only take into account.

### A separate Quillmere serious-incident path

Assume, in early 2028, a QPD Engine defect causes discriminatory declines in Germany that infringe obligations under Union law protecting fundamental rights. *Interpretation:* this could meet the serious-incident definition in [[src:eu-ai-act-2024-1689|Art. 3(49)]], point (c); establish the infringement and causal link rather than treating every rejected application as a serious incident.

Quillmere, as provider, reports to the market surveillance authorities of the Member State where the incident occurred: Germany in this scenario ([[src:eu-ai-act-2024-1689|Art. 73(1)]]). Check its financial-services status when identifying that authority under Art. 74(6). The report is due immediately once a causal link or its reasonable likelihood is established, and in any event within 15 days of provider or, where applicable, deployer awareness. A widespread infringement or an Art. 3(49)(b) incident has an immediate reporting duty capped at two days; death has the distinct immediate/suspected-causality rule capped at ten days. These are outer limits, not waiting periods ([[src:eu-ai-act-2024-1689|Art. 73(2)-(4)]]). Log discovery, awareness, causal assessment and notification times.

An incomplete initial report may be followed by a complete report. Investigate without delay, assess risk, take corrective action and cooperate with the authorities and any relevant notified body; inform the authorities before investigative alterations that could affect later evaluation of causes ([[src:eu-ai-act-2024-1689|Art. 73(5)-(6)]]). The receiving authority informs fundamental-rights bodies for point (c) incidents and takes appropriate measures within seven days of receipt ([[src:eu-ai-act-2024-1689|Art. 73(7)-(8)]]). If Quillmere is subject to Union instruments imposing equivalent reporting obligations, Art. 73(9) limits this notification to point (c) incidents; verify equivalence rather than assuming any banking report suffices. This scenario still concerns point (c). The report does not depend on an applicant filing an Art. 85 complaint and does not discharge the separate explanation route.

## 6. Other architectures

- **United Kingdom.** Existing regulators apply five cross-sectoral principles within their remits ([[src:uk-ai-regulation-response-2024|Five principles]]). That is policy, not legislation. Coordination is voluntary: on 30 October 2026 the members of the Digital Regulation Cooperation Forum published a joint statement on agentic AI ([[src:uk-cma-agentic-ai-consumers|Title, dates and the joint statement's existence]]). This library has verified that the statement exists but has not read it. The AI Security Institute has a GOV.UK organisation page; its record is otherwise unverified, so its role is not described here.
- **United States.** Enforcement runs through existing statutes and agencies. "Unfair methods of competition in or affecting commerce, and unfair or deceptive acts or practices in or affecting commerce, are hereby declared unlawful", and paragraph (2) empowers the Commission to prevent them ([[src:us-ftc-act-s5|Sec. 45(a)(1)-(2)]]). The CFPB withdrew its AI-related adverse-action circulars as of 12 May 2025 ([[src:us-cfpb-guidance-withdrawal-2025|Date and withdrawn items]]). As Week 3 showed, the statute did not change; the agency's stated reading did.
- **Türkiye.** No AI authority. The data protection authority (KVKK, [[src:tr-kvkk-index|Authority site]]) enforces Law No. 6698, including the objection right in Art. 11(1)(g), which the person first exercises against the controller ([[src:tr-law-6698|Art. 11(1)(g)]]). The Competition Authority ([[src:tr-rekabet-index|Authority site]]) enforces Law No. 4054. That law is **not yet verified in the library** (Lesson 4). The Turkish procedural provisions on complaints and sanctions are not in the library's verified provisions.

| | EU | UK | US (federal) | Türkiye |
|---|---|---|---|---|
| AI-specific enforcer | AI Office (models; integrated systems); national market surveillance authorities | None; existing regulators | None; existing agencies | None |
| Ex ante supervision | Yes (conformity, registration, market surveillance) | Sectoral, where existing law provides | Sectoral | Data protection only |
| Entry point for a person | Complaint to the market surveillance authority (Art. 85); explanation (Art. 86) | Each regulator's own channels | Agency complaints; private suits under some statutes | Application to the controller, then the KVKK |
| Coordination | Board (advisory); Art. 74(10); Art. 77 | DRCF (voluntary) | Inter-agency, informal | Not provided for AI |

## 7. Capacity and failure modes

Art. 70(3) sets a demanding standard: personnel with "an in-depth understanding of AI technologies, data and data computing, personal data protection, cybersecurity, fundamental rights, health and safety risks". *Interpretation:* five failure modes are predictable in any architecture of this kind. Each points to evidence you could look for.

1. **Under-resourcing.** Complaints are logged but not evaluated. Evidence: staff numbers against the Art. 70(3) profile; time from complaint to evaluation.
2. **Fragmentation.** The same system faces several authorities applying different readings (Art. 74(6), (8); data protection; equality bodies). Evidence: divergent decisions; the Board's opinions; use of Art. 74(10) coordination.
3. **Information asymmetry.** Authorities cannot see into the model or its supplier. Evidence: use of Art. 75(3) requests and their outcomes.
4. **Forum shopping and gaps.** Providers locate where supervision is light, and systems fall between remits (the UK's problem, Week 3). Evidence: where providers register; complaints declined for lack of competence.
5. **Capture and dependence.** An authority dependent on the regulated sector for expertise adopts its view of risk. Evidence: the composition of advisory bodies; secondments; the scientific panel's independence in practice.

## Policy debates to keep in view

- **Centralise or distribute?** The EU centralised model supervision and, since 2026, supervision of vertically integrated systems. Sector supervision of AI uses stays national and distributed. State the strongest case for a single EU AI agency, and the strongest case against it.
- **Existing regulators or a new one?** Art. 74(6) hands credit models to financial supervisors who know credit but may not know models; a new AI authority would know models but not credit. Which knowledge is harder to acquire?
- **Complaints as data or as rights?** Art. 85 treats complaints as input to market surveillance. Does the GDPR's complaint route (its Art. 77, not yet verified in the library) instead make a complaint a procedure with an outcome? Read it before you answer. Which model serves affected persons better, and which serves effective supervision?

## Summary

As of 10 December 2026, the AI Act enforces mainly through national market surveillance authorities, applying the Market Surveillance Regulation to AI systems as products (Arts. 70, 74(1)). For regulated financial institutions the market surveillance authority is the financial supervisor (Art. 74(6)); for listed law-enforcement, migration, justice and democracy systems it is the data protection authority or an equivalent (Art. 74(8)). Since 2026 the AI Office is exclusively competent for AI systems built on a provider's own general-purpose model and for very large online platforms and search engines, with listed exceptions (Art. 75(1) as replaced; Art. 75a). The Commission, through the AI Office, enforces the general-purpose model rules with an escalating toolkit (Arts. 88-93). The Board, the advisory forum and the scientific panel advise, coordinate and alert (Arts. 65-69). A person may complain to the market surveillance authority (Art. 85) and obtain an explanation from the deployer (Art. 86(1)). Fines reach EUR 35 million or 7%, EUR 15 million or 3%, and EUR 7.5 million or 1% (Art. 99(3)-(5)); the SME rules and the 2026 changes to Art. 99 are not yet verified in the library. General-purpose model providers face the Commission's separate fines under Art. 101 from 2 August 2026, up to EUR 15 million or 3%, whichever is higher, with the safeguards described above. Compared with the UK's regulator-led model, US enforcement through existing statutes and Türkiye's general authorities, the EU's architecture is the only one with ex ante supervision of AI systems as such. It is also the one whose failure modes depend most on capacity.
