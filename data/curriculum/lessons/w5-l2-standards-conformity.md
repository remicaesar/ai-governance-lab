---
slug: w5-l2-standards-conformity
week: 5
order: 2
title: "Management-system and harmonised standards: what ISO/IEC 42001, 42005 and EN 18286 do, and what they cannot do for legal compliance"
track: t6-standards
competencies: [LEGAL_ANALYSIS, GOVERNANCE_DESIGN, OPERATIONAL_COMPLIANCE]
estimatedMinutes: 120
prerequisites:
  - "Lesson 5.1 (the AI RMF Core and what a voluntary framework does not establish)."
  - "Week 2, Lesson 2 (provider and deployer; Art. 16 and Art. 43(4))."
objectives:
  - "Distinguish a standard, a European standard and a harmonised standard, and say what publication of a harmonised standard's reference in the Official Journal changes and what it does not."
  - "Explain the presumption of conformity in AI Act Art. 40(1) and its limits, the fallback of common specifications (Art. 41) and the other presumptions in Art. 42, and apply them to the first harmonised standard cited under the AI Act, EN 18286:2026."
  - "Distinguish certification of an organisation's management system (ISO/IEC 42001) from conformity assessment of a high-risk AI system under Art. 43, and say what Quillmere's QMS duty under Art. 17 requires whatever it is certified to."
  - "Describe the SC 42 family (ISO/IEC 22989, 23894, 42001, 42005, 42006) from public metadata without reproducing any standard, and show where the lab's crosswalk stops and the AI Act begins."
primaryReadings:
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 3(20)-(21); Art. 3(27)-(28); Art. 17(1); Art. 17(3)-(4); Art. 40(1); Art. 40(3); Art. 41; Art. 42(1)-(2); Art. 43(1)-(2)", note: "Official Journal text, verified in the library for each provision named. Art. 40(2) and Art. 17(2) were amended in 2026: read them through Regulation (EU) 2026/1744." }
  - { sourceId: eu-impl-decision-2026-2274, pinpoint: "Recitals 1-6; Art. 1; Art. 2", note: "The first harmonised standard published under the AI Act: EN 18286:2026, quality management system. Verified in the library on 10 December 2026 (agent check, counsel to re-check)." }
  - { sourceId: eu-reg-1025-2012, pinpoint: "Art. 2(1); Art. 10(6); Art. 11(1)", note: "The standardisation regulation the AI Act refers to: what a harmonised standard is, how its reference is published, and how it can be objected to." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(11); Art. 1(17); Art. 1(18)", note: "The 2026 amendments to Art. 17(2) (proportionality), Art. 40(2) (standardisation deliverables for joint compliance) and Art. 42 (new paragraph 3)." }
secondaryReadings:
  - { sourceId: cen-en-18286-2026, pinpoint: "Reference and title", note: "Paid standard: metadata only. Verified for its reference, title and publication as a harmonised standard; its content is not read here." }
  - { sourceId: iso-iec-42001-2023, pinpoint: "Metadata", note: "UNVERIFIED in this library: metadata confirmed by an agent from ISO's open data, content not read. Study a licensed copy outside the repository." }
  - { sourceId: iso-iec-42005-2025, pinpoint: "Metadata", note: "AI system impact assessment. UNVERIFIED: metadata only." }
  - { sourceId: iso-iec-22989-2022, pinpoint: "Metadata", note: "Concepts and terminology. UNVERIFIED: metadata only." }
  - { sourceId: iso-iec-23894-2023, pinpoint: "Metadata", note: "Guidance on risk management. UNVERIFIED: metadata only." }
  - { sourceId: iso-iec-42006-2025, pinpoint: "Metadata", note: "Requirements for bodies auditing and certifying AI management systems. UNVERIFIED: metadata only." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 35(1); Art. 35(7)", note: "The DPIA's legal content, to set beside ISO/IEC 42005 and the FRIA." }
provisions:
  - { sourceId: eu-reg-1025-2012, pinpoint: "Art. 2(1)", why: "A standard is a technical specification 'with which compliance is not compulsory'; a harmonised standard is a European standard adopted on a Commission request for the application of Union harmonisation legislation." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 3(27)-(28)", why: "The AI Act takes 'harmonised standard' from Regulation 1025/2012 and defines 'common specification' as technical specifications providing means to comply with certain of its requirements." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 40(1)", why: "The presumption of conformity with the Section 2 requirements (or the GPAI obligations) 'to the extent that those standards cover' them, once the reference is published in the OJ." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(17)", why: "Adds to Art. 40(2) a request for standardisation deliverables 'to facilitate the joint compliance and presumption of conformity' with Chapter III, Sections 2 and 3, and Annex I legislation." }
  - { sourceId: eu-reg-1025-2012, pinpoint: "Art. 10(6)", why: "The Commission publishes a harmonised standard's reference in the OJ where the standard 'satisfies the requirements which it aims to cover'." }
  - { sourceId: eu-reg-1025-2012, pinpoint: "Art. 11(1)", why: "Formal objections: a reference can be refused, restricted, maintained with restriction or withdrawn." }
  - { sourceId: eu-impl-decision-2026-2274, pinpoint: "Art. 1", why: "Publishes the reference of EN 18286:2026, 'Artificial intelligence – Quality management system for EU AI Act regulatory purposes'." }
  - { sourceId: eu-impl-decision-2026-2274, pinpoint: "Recital 6", why: "The presumption runs from the date the reference is published in the OJ: 14 October 2026." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 41", why: "Common specifications: the Commission's fallback where harmonised standards are missing, late, non-compliant or 'insufficiently address fundamental rights concerns'." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 42(1)-(2)", why: "Two further presumptions: data reflecting the setting of use (Art. 10(4)); EU cybersecurity certification (Art. 15)." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 3(20)", why: "Conformity assessment is 'the process of demonstrating whether the requirements set out in Chapter III, Section 2 relating to a high-risk AI system have been fulfilled': it is about a system, not an organisation." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 43(2)", why: "Annex III points 2-8 systems, QPD Engine among them, follow internal control (Annex VI) without a notified body." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 17(1)", why: "The provider's quality management system: documented policies, procedures and instructions covering at least points (a)-(m)." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 17(4)", why: "For financial institutions, the QMS duty (except points (g), (h) and (i)) is deemed fulfilled by complying with internal-governance rules of Union financial services law." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(11)", why: "Replaces Art. 17(2): proportionality to the provider's size, now naming SMEs, start-ups and SMCs, without lowering the 'degree of rigour'." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 27(1)", why: "The FRIA's legal content, points (a)-(f), for deployers of Annex III point 5(b) systems: what an ISO/IEC 42005 assessment would have to contain to serve as one." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 35(7)", why: "The DPIA's minimum content." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 40(2)", why: "Requires update in this library: a subparagraph was added by Regulation (EU) 2026/1744 Art. 1(17). Cite the amended text through that provision.", unverifiedShown: true }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 17(2)", why: "Requires update in this library: replaced by Regulation (EU) 2026/1744 Art. 1(11). Cite the amended text through that provision.", unverifiedShown: true }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Annex IV", why: "Not yet verified in this library (agent proposal awaiting the owner's sign-off): the content of the technical documentation. Do not state it until you have read and recorded the text.", unverifiedShown: true }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 78", why: "Not yet verified in this library: confidentiality of information obtained by authorities and bodies applying the Regulation. Named for orientation only.", unverifiedShown: true }
socraticQuestions:
  - "Answer before reading on: Quillmere is ISO/IEC 42001 certified. Which of QPD Engine's obligations has it thereby discharged? Write your answer down with its basis; you will revisit it at the end of the lesson."
  - "A harmonised standard is voluntary, yet following it gives a legal presumption. What does the presumption actually shift, and who could still argue that a system meeting the standard breaches the law?"
  - "EN 18286 is a quality-management standard. Art. 40(1) speaks of presumption of conformity with the requirements in Chapter III, Section 2; the QMS duty is in Art. 17, in Section 3. What exactly is presumed when a provider applies EN 18286?"
  - "The standards that give a legal presumption are sold, not published free. What does that do to the rule of law, and to an applicant who wants to check whether Quillmere's system met the standard?"
  - "Quillmere may be a credit institution, or it may not: the case file leaves its licence open. Why does that fact change Quillmere's quality management duty more than any certificate could?"
exercises:
  - { id: w5-l2-ex1, title: "What does the certificate certify?", prompt: "Quillmere's board pack says: 'ISO/IEC 42001 certification (2026) confirms our AI is compliant.' Write a reply to the board of no more than 500 words. Say what a management-system certificate attests and what it does not; distinguish certification of the organisation from conformity assessment of QPD Engine under AI Act Art. 3(20) and Art. 43(2); list the five questions you would put to the certification body or the internal owner (for example: the certificate's scope and the systems inside it; the accreditation of the body; which controls were excluded and why; the date of the last surveillance audit; how the AI Act was treated in the audit criteria); and end with one sentence the board could safely use instead. Do not quote or paraphrase clauses of ISO/IEC 42001: work from the standard's title, its public description and your own knowledge, and label the last as such." }
  - { id: w5-l2-ex2, title: "Drafting: the presumption-of-conformity note and an Art. 17(1)(e) clause", prompt: "Quillmere's engineering lead proposes to 'adopt EN 18286 so that we are presumed compliant'. Write a note of about 800 words to the General Counsel answering: (1) from when a presumption could run (Implementing Decision (EU) 2026/2274) and from when Quillmere's QMS duty applies to QPD Engine; (2) what Art. 40(1) presumes and the interpretive question its wording raises for a quality-management standard, labelled as interpretation, with the strongest argument on each side; (3) how Art. 17(4) would change the answer if Quillmere is a financial institution under Union financial services law, and why that fact must be requested; (4) what the presumption does not cover (for example the deployer duties in Art. 26 and the GDPR). Then draft the clause of Quillmere's QMS manual that satisfies Art. 17(1)(e) for EN 18286: the standards applied, and the means used where a harmonised standard is not applied in full or does not cover a Section 2 requirement. Keep [verify] markers on any statement about the standard's content, which you have not read." }
  - { id: w5-l2-ex3, title: "The week's assignment: the framework-to-law crosswalk", prompt: "Do Exercise 3 in the Compliance Lab (Cases → Quillmere Credit, 'Exercise 3 — Framework-to-law crosswalk'). Before you start, open the lab's crosswalk (data/frameworks/crosswalk.json, shown in the signal map) and note its three kinds of edge: NIST-to-ISO edges that repeat NIST's published crosswalk (to the ISO/IEC 42001 final draft, by clause identifier only), NIST-to-AI Act edges that are the lab's interpretation, and the absence of any direct AI Act-to-ISO edge. Your crosswalk should respect the same distinctions. Write it before you read the rubric." }
quizId: w5-l2-quiz
---

## The question this lesson answers

Answer the diagnostic before you read on: *Quillmere is ISO/IEC 42001 certified. Which of QPD Engine's obligations has it thereby discharged?* Most first answers are either "most of them" or "none". The precise answer needs four distinctions that this lesson builds: between a standard and law; between a management-system standard and a product standard; between certification of an organisation and conformity assessment of a system; and between an ordinary standard and a **harmonised** standard whose reference has been published in the Official Journal. Lesson 1 dealt with a voluntary framework. This lesson deals with standards, one of which, since 14 October 2026, has legal consequences under the AI Act.

Everything below is stated as of 10 December 2026 and rests on provisions verified in the library, with three exceptions named where they arise. **No standard is reproduced here.** ISO/IEC standards and EN 18286 are paid documents; the library records their metadata only, and every statement below about what they contain is either drawn from public metadata, from a legal text that refers to them, or labelled as general knowledge.

## 1. Standards, European standards, harmonised standards

The vocabulary comes from the EU standardisation regulation, to which the AI Act refers. A **standard** is "a technical specification, adopted by a recognised standardisation body, for repeated or continuous application, with which compliance is not compulsory" ([[src:eu-reg-1025-2012|Art. 2(1)]]). Standards are international (ISO, IEC), European (CEN, Cenelec, ETSI) or national. A **harmonised standard** is "a European standard adopted on the basis of a request made by the Commission for the application of Union harmonisation legislation" ([[src:eu-reg-1025-2012|Art. 2(1)]]). The AI Act adopts that definition by reference ([[src:eu-ai-act-2024-1689|Art. 3(27)-(28)]]), and defines a **common specification** as "a set of technical specifications as defined in Article 2, point (4) of Regulation (EU) No 1025/2012, providing means to comply with certain requirements established under this Regulation".

Three consequences follow.

1. **A standard is never compulsory as such.** Even a harmonised standard remains voluntary: the provider may meet the legal requirement another way.
2. **An ISO/IEC standard is not a harmonised standard.** ISO/IEC 42001 is an international standard. It becomes relevant to EU law only if CEN or Cenelec adopt it, or something based on it, as a European standard in response to a Commission request, and the Commission publishes its reference.
3. **Publication is the legal act.** Where a harmonised standard "satisfies the requirements which it aims to cover", the Commission "shall publish a reference of such harmonised standard without delay in the Official Journal" ([[src:eu-reg-1025-2012|Art. 10(6)]]). Before publication there is a standard; after it, there is a presumption.

## 2. The presumption of conformity and its limits

The AI Act's central rule is Art. 40(1):

> "High-risk AI systems or general-purpose AI models which are in conformity with harmonised standards or parts thereof the references of which have been published in the Official Journal of the European Union in accordance with Regulation (EU) No 1025/2012 shall be presumed to be in conformity with the requirements set out in Section 2 of this Chapter or, as applicable, with the obligations set out in of Chapter V, Sections 2 and 3, of this Regulation, to the extent that those standards cover those requirements or obligations." ([[src:eu-ai-act-2024-1689|Art. 40(1)]])

Read it as a lawyer reads any presumption.

- **Its object** is the Section 2 requirements (Arts. 8 to 15: risk management, data and data governance, technical documentation, record-keeping, transparency to deployers, human oversight, accuracy, robustness and cybersecurity) or, for general-purpose AI models, the Chapter V obligations. It is not a presumption that the provider has met every duty in the Regulation.
- **Its extent** is "to the extent that those standards cover those requirements". A standard that covers part of a requirement presumes part of it.
- **Its trigger** is publication of the reference, not adoption of the standard by CEN.
- **Its nature** is a presumption. *Interpretation:* in EU product legislation a presumption of conformity shifts the burden of showing non-conformity to whoever contests it, typically a market surveillance authority; it does not make the system lawful in all circumstances, and an authority that shows a requirement is not met in fact is not bound by the presumption. The AI Act does not use the word "rebuttable", so state this as interpretation.

The presumption is supported by machinery that can also take it away. A Member State or the European Parliament that considers a harmonised standard "does not entirely satisfy the requirements which it aims to cover" can object, and the Commission then decides "to publish, not to publish or to publish with restriction" the reference, or "to maintain, to maintain with restriction or to withdraw" it ([[src:eu-reg-1025-2012|Art. 11(1)]]). A governance programme that relies on a harmonised standard should therefore monitor the OJ for restrictions and withdrawals, as it monitors legislation.

**Standardisation requests.** The Commission must request standards "covering all requirements set out in Section 2". In 2026 a further subparagraph was added: the Commission "shall request ... the European standardisation organisations to develop standardisation deliverables, including, as appropriate, harmonised standards, to facilitate the joint compliance and presumption of conformity with the requirements or obligations set out in Chapter III, Sections 2 and 3 of this Regulation, and the relevant requirements and obligations laid down in the Union harmonisation legislation listed in Annex I" ([[src:eu-ai-omnibus-2026-1744|Art. 1(17)]]). The original text of Art. 40(2) is therefore marked **requires update** on the AI Act record; cite the amendment. Participants in standardisation must also seek, among other things, "to enhance multi-stakeholder governance ensuring a balanced representation of interests" ([[src:eu-ai-act-2024-1689|Art. 40(3)]]).

**Common specifications** are the fallback. The Commission may adopt them by implementing act where it has requested a harmonised standard and the request was not accepted, the standards were not delivered in time, they "insufficiently address fundamental rights concerns" or they do not comply with the request, and no reference is published or expected ([[src:eu-ai-act-2024-1689|Art. 41]]). Conformity with common specifications carries the same kind of presumption; a provider that does not follow them "shall duly justify that they have adopted technical solutions that meet the requirements ... to a level at least equivalent thereto". Note the fundamental-rights trigger: it is the clearest statement in the Regulation that a technically adequate standard can still be legally inadequate.

**Two other presumptions** sit in Art. 42. A high-risk system "trained and tested on data reflecting the specific geographical, behavioural, contextual or functional setting within which they are intended to be used" is presumed to comply with Art. 10(4); and a system certified, or covered by a statement of conformity, under an EU cybersecurity scheme published in the OJ is presumed to comply with the Art. 15 cybersecurity requirements to the extent covered ([[src:eu-ai-act-2024-1689|Art. 42(1)-(2)]]). A third paragraph, added in 2026, deems products within the Cyber Resilience Act that meet its Art. 12(1) conditions to comply with those cybersecurity requirements ([[src:eu-ai-omnibus-2026-1744|Art. 1(18)]]). For QPD Engine, the first presumption is the interesting one. *Interpretation:* Quillmere trained on its own 2019-2025 loan outcomes from the markets it lends in, so it may be able to invoke the presumption for those markets, but not for a market whose data it has not trained or tested on, and not for segments its data under-represent, which is the open risk in its register.

## 3. EN 18286:2026 and Implementing Decision (EU) 2026/2274

The first harmonised standard under the AI Act was published by **Commission Implementing Decision (EU) 2026/2274** of 12 October 2026, in the OJ on 14 October 2026. Its recitals tell the story ([[src:eu-impl-decision-2026-2274|Recitals 1-6]]). The Commission had asked CEN and Cenelec, by Implementing Decision C(2025) 3871, for harmonised standards in support of the AI Act. Point 9 of that request concerned "quality management systems for providers of AI systems, including post-market monitoring processes", and the result was **EN 18286:2026**. The Commission found that the standard "satisfies the requirements which it aims to cover". Article 1 publishes the reference listed in the Annex: "EN 18286:2026 Artificial intelligence – Quality management system for EU AI Act regulatory purposes" ([[src:eu-impl-decision-2026-2274|Art. 1]]). The Decision entered into force on the day of publication ([[src:eu-impl-decision-2026-2274|Art. 2]]), and "compliance with a harmonised standard confers a presumption of conformity ... from the date of publication of the reference" ([[src:eu-impl-decision-2026-2274|Recital 6]]).

So from **14 October 2026** a presumption is available. Three things it does not settle.

**(a) What exactly is presumed.** Here is the interpretive problem the diagnostic hinted at. EN 18286 is a quality-management standard. The QMS duty is Art. 17, which sits in Chapter III, **Section 3** ("Obligations of providers and deployers of high-risk AI systems and other parties"). Art. 40(1), read literally, presumes conformity with the **Section 2** requirements. The Decision's recital (1) paraphrases Art. 40 more broadly ("presumed to be in conformity with the requirements covered by those standards or parts thereof set out in that Regulation"), and the 2026 amendment to Art. 40(2) now asks for deliverables supporting the presumption of conformity with Sections 2 **and 3**.

- *Interpretation (narrow reading):* the presumption in Art. 40(1) attaches only to Section 2 requirements. A QMS standard gives a presumption to the extent its processes cover Section 2 requirements, of which the risk management system in Art. 9 is one (and Art. 17(1)(g) incorporates it into the QMS). For Art. 17 itself, applying EN 18286 is strong evidence, not a presumption.
- *Interpretation (broad reading):* the Commission published the reference as a harmonised standard "for high-risk AI systems drafted in support of Regulation (EU) 2024/1689" whose subject is the Art. 17 QMS; read with the amended Art. 40(2) and recital (1), the legislature and the Commission treat Section 3 obligations as capable of presumption, and a narrow reading would leave the Decision with little object.
- What the Decision does not say: it does not list which AI Act requirements EN 18286 covers. That mapping is in the standard itself, which is not read here. (The library record notes that the Commission's web page on the standard maps it to Art. 17; that page is a secondary source and is not verified here.)

Write both readings down and say which you prefer and why. A strong answer in Exercise 2 also says what Quillmere should do under either: apply the standard if it suits, and document the choice and its limits under Art. 17(1)(e).

**(b) When Quillmere's duty starts.** Chapter III, Sections 1 to 3 apply to Annex III systems from 2 December 2027 (Week 2). The presumption has been available since October 2026; the QMS duty for QPD Engine applies from December 2027. Applying the standard early is preparation, not compliance with a duty not yet applicable.

**(c) Who else is bound.** The presumption concerns the provider's system. It says nothing about the deployers' own duties (Art. 26), the GDPR, or consumer-credit law.

## 4. Quillmere's quality management system under Art. 17

Whatever standard Quillmere follows, the legal duty is in Art. 17(1): "Providers of high-risk AI systems shall put a quality management system in place that ensures compliance with this Regulation. That system shall be documented in a systematic and orderly manner in the form of written policies, procedures and instructions, and shall include at least the following aspects" ([[src:eu-ai-act-2024-1689|Art. 17(1)]]). Thirteen points follow. Among them:

- (a) a strategy for regulatory compliance, "including compliance with conformity assessment procedures and procedures for the management of modifications";
- (d) "examination, test and validation procedures to be carried out before, during and after the development of the high-risk AI system, and the frequency with which they have to be carried out";
- (e) "technical specifications, including standards, to be applied and, where the relevant harmonised standards are not applied in full or do not cover all of the relevant requirements set out in Section 2, the means to be used to ensure that the high-risk AI system complies with those requirements";
- (f) systems and procedures for data management, from acquisition to retention;
- (g) "the risk management system referred to in Article 9";
- (h) "the setting-up, implementation and maintenance of a post-market monitoring system, in accordance with Article 72";
- (i) "procedures related to the reporting of a serious incident in accordance with Article 73";
- (m) "an accountability framework setting out the responsibilities of the management and other staff".

Point (e) is the bridge between standards and law: the QMS itself must say which standards are applied and, where they are not applied in full or do not cover a requirement, how compliance is otherwise ensured. That is the drafting task in Exercise 2.

Three adjustments.

- **Proportionality.** As replaced in 2026, Art. 17(2) makes the implementation of these aspects "proportionate to the size of the provider's organisation, in particular, if the provider is an SME, including a start-up, or an SMC", while providers "shall, in any event, respect the degree of rigour and the level of protection required" ([[src:eu-ai-omnibus-2026-1744|Art. 1(11)]]). The original Art. 17(2) is marked **requires update**.
- **Sectoral QMS.** Providers already subject to QMS obligations under sectoral Union law "may include the aspects listed in paragraph 1 as part of the quality management systems pursuant to that law" ([[src:eu-ai-act-2024-1689|Art. 17(3)]]).
- **Financial institutions.** "For providers that are financial institutions subject to requirements regarding their internal governance, arrangements or processes under Union financial services law, the obligation to put in place a quality management system, with the exception of paragraph 1, points (g), (h) and (i) of this Article, shall be deemed to be fulfilled by complying with the rules on internal governance arrangements or processes pursuant to the relevant Union financial services law. To that end, any harmonised standards referred to in Article 40 shall be taken into account" ([[src:eu-ai-act-2024-1689|Art. 17(4)]]).

Art. 17(4) is why Quillmere's licence matters. The case file "deliberately" leaves open whether Quillmere is a credit institution, a non-bank consumer-credit lender or something else. If it is a financial institution within Art. 17(4), most of its QMS duty is deemed fulfilled through its prudential governance, but the risk management system, post-market monitoring and serious-incident reporting are not, and harmonised standards are still to be "taken into account". If it is not, the full Art. 17(1) applies. *Interpretation:* whether a non-bank consumer lender is a "financial institution subject to requirements regarding ... internal governance ... under Union financial services law" depends on the Union act that regulates it, and the AI Act does not define the term in the provisions verified here. Request the fact before advising.

## 5. Certification is not conformity assessment

Under the AI Act, **conformity assessment** is "the process of demonstrating whether the requirements set out in Chapter III, Section 2 relating to a high-risk AI system have been fulfilled", and a **conformity assessment body** is "a body that performs third-party conformity assessment activities, including testing, certification and inspection" ([[src:eu-ai-act-2024-1689|Art. 3(20)-(21)]]). The object is a **system** and its compliance with the Section 2 requirements.

For QPD Engine the route is fixed: "For high-risk AI systems referred to in points 2 to 8 of Annex III, providers shall follow the conformity assessment procedure based on internal control as referred to in Annex VI, which does not provide for the involvement of a notified body" ([[src:eu-ai-act-2024-1689|Art. 43(2)]]). Harmonised standards change the route only for Annex III point 1 (biometrics), where a provider that has applied them may choose internal control and one that has not must involve a notified body ([[src:eu-ai-act-2024-1689|Art. 43(1)]]). For a credit-scoring system they change the *evidence* available in internal control, not who does the assessment.

**ISO/IEC 42001 certification** is a different act. The library holds the standard's metadata only: "ISO/IEC 42001:2023 Information technology — Artificial intelligence — Management system", published 18 December 2023 by ISO/IEC JTC 1/SC 42, and recorded as **UNVERIFIED** because its content has not been read. From general knowledge of ISO management-system standards (not from the text of ISO/IEC 42001, which this library has not read): such a standard sets requirements for an *organisation's* system of policies, objectives, roles, risk processes, operation, performance evaluation, internal audit, management review and improvement; a certification body audits the organisation against those requirements, for a defined scope, and issues a certificate subject to surveillance audits. The companion standard ISO/IEC 42006:2025, whose title is "Requirements for bodies providing audit and certification of artificial intelligence management systems", governs those certification bodies (metadata only, UNVERIFIED).

Put the two side by side:

| | ISO/IEC 42001 certification | AI Act conformity assessment for QPD Engine |
|---|---|---|
| Object | The organisation's AI management system, within a scope it defines | One high-risk AI system |
| Criteria | The standard's requirements (voluntary) | Chapter III, Section 2 (law) |
| Who decides | An accredited certification body (general knowledge) | Quillmere itself, by internal control (Art. 43(2)) |
| Legal effect | None of its own under the AI Act | A provider obligation: the system must undergo it "prior to its being placed on the market or put into service" (Art. 16, point (f)) |
| Presumption under Art. 40(1) | None: ISO/IEC 42001 is not a harmonised standard | Available for the parts of Section 2 covered by a harmonised standard the provider applied |

So the answer to the diagnostic: **certification discharges no AI Act obligation by itself.** It can supply evidence for the QMS (Art. 17), for the risk management system (Art. 9) and for organisational duties such as AI literacy, if its scope covers QPD Engine and its records are good; and it may make an Art. 17(1)(e) statement easier to write. *Interpretation:* a certificate whose scope excludes QPD Engine, or which was issued before the system's four retrainings, proves less than the board pack implies.

## 6. The SC 42 family from public metadata, and ISO/IEC 42005 beside the FRIA and the DPIA

The library holds metadata records for the main ISO/IEC JTC 1/SC 42 deliverables. All are **UNVERIFIED** (metadata confirmed by an agent from ISO's open data; content not read), so only their identity and stated subject are given here:

- **ISO/IEC 22989:2022**, "Artificial intelligence concepts and terminology" (the vocabulary the family shares; ISO's data list a generative-AI amendment at final-draft stage);
- **ISO/IEC 23894:2023**, "Guidance on risk management" (Lesson 3);
- **ISO/IEC 42001:2023**, "Management system";
- **ISO/IEC 42005:2025**, "AI system impact assessment";
- **ISO/IEC 42006:2025**, requirements for certification bodies.

The impact-assessment standard invites a specific mistake: treating an ISO/IEC 42005 assessment as a fundamental rights impact assessment or a DPIA. The law sets the content of both.

A deployer of an Annex III point 5(b) system "shall perform an assessment of the impact on fundamental rights that the use of such system may produce", consisting of (a) the deployer's processes, (b) the period and frequency of use, (c) "the categories of natural persons and groups likely to be affected", (d) "the specific risks of harm likely to have an impact" on them, "taking into account the information given by the provider pursuant to Article 13", (e) the human oversight measures, and (f) "the measures to be taken in the case of the materialisation of those risks, including the arrangements for internal governance and complaint mechanisms" ([[src:eu-ai-act-2024-1689|Art. 27(1)]]). A controller whose processing is likely to result in a high risk must carry out a DPIA ([[src:eu-gdpr-2016-679|Art. 35(1)]]), which "shall contain at least" a systematic description, an assessment of necessity and proportionality, "an assessment of the risks to the rights and freedoms of data subjects", and the measures envisaged ([[src:eu-gdpr-2016-679|Art. 35(7)]]).

*Interpretation:* a standard-based impact assessment can be the *method* for both, and can avoid three parallel documents; it discharges neither unless each statutory element is visibly present, and the necessity-and-proportionality element of Art. 35(7)(b) has no obvious counterpart in a risk-centred method. Week 7's first lesson builds the combined FRIA-DPIA.

## 7. Where the lab's crosswalk stops

The lab's crosswalk (`data/frameworks/crosswalk.json`, a draft view) is built on the same distinctions, and Exercise 3 asks you to respect them:

- **NIST-to-ISO edges** repeat NIST's published crosswalk from AI RMF 1.0 to the ISO/IEC 42001 *final draft*, by clause identifier only (for example MEASURE 2.4 to clauses B.6.2.6 and B.6.2.8). Whether the published standard numbers those clauses the same way was not checked.
- **NIST-to-AI Act edges** are the lab's interpretation, using "addresses", "partially addresses" or "related", never equivalence: for instance, MANAGE 4.1 (post-deployment monitoring plans) "partially addresses" the post-market monitoring system, which must "actively and systematically collect, document and analyse relevant data" on performance to "evaluate the continuous compliance" of the system ([[src:eu-ai-act-2024-1689|Art. 72(2)]]).
- **There are no AI Act-to-ISO edges**, because the ISO text has not been read.

A crosswalk that draws a line from "ISO/IEC 42001 clause X" to "AI Act Art. Y" claims something about a text nobody in the project has read. Do not draw it; describe the gap.

## What could not be read, and why it matters

- **The standards themselves.** ISO/IEC standards and EN 18286 are paid; ISO's catalogue pages answered scripted requests with a Cloudflare challenge. The library records metadata only, and the owner keeps any licensed copy outside the repository.
- **The AI Act's technical documentation annex.** Annex IV, which says what the technical documentation must contain, is **not yet verified in the library** (an agent proposal awaits the owner's sign-off); its content is not stated here, although the QMS and the conformity assessment both depend on it.
- **Confidentiality.** Art. 78, on the confidentiality of information that authorities and bodies obtain, is **not yet verified in the library**. It matters when a provider worries that disclosing its documentation to an authority exposes trade secrets; read it before advising on that point.
- **Case law on standards.** The Court of Justice has considered whether harmonised standards form part of EU law and whether access to them must be free. That case law is not in the library, so its holdings are not stated here; read the judgments before you rely on either proposition.

## Policy debates to keep in view

- **Delegated rule-making.** Harmonised standards are drafted by private standardisation bodies, then given legal effect by the Commission's publication. Supporters: technical detail belongs with experts, and standards can change faster than legislation. Critics: the content of the law is decided where affected people are least represented, which is why Art. 40(3) demands "balanced representation" and Art. 41 lets the Commission step in where standards "insufficiently address fundamental rights concerns". Which side does the EN 18286 story support?
- **Paid law.** A presumption that depends on a document most citizens cannot read without paying is hard to square with the idea that law should be accessible. The counter-argument is that standards bodies must be funded somehow, and that the presumption is optional for providers. Is accessibility owed to the regulated, to the protected, or to both?
- **Management systems for rights.** A management-system standard measures whether an organisation has processes; fundamental-rights law asks what happened to a person. Can process assurance ever stand in for outcome assurance? Take the strongest version of the view that it can: no outcome is reliable without a process that keeps looking for failure.
- **Global standards, EU presumption.** The EU's presumption runs only through European standards. Does building EU compliance on international standards (ISO/IEC) and then re-adopting them as European ones serve interoperability, or import choices made elsewhere into EU law?

## Summary

A standard is voluntary (Reg. 1025/2012 Art. 2(1)); a harmonised standard is a European standard made on a Commission request, and the legal act is the Commission's publication of its reference (Art. 10(6)), which can be restricted or withdrawn (Art. 11(1)). Under AI Act Art. 40(1), conformity with a published harmonised standard presumes conformity with the Section 2 requirements to the extent covered; Art. 41 adds common specifications and Art. 42 two further presumptions (and a third since 2026). EN 18286:2026, published by Implementing Decision (EU) 2026/2274, has offered a presumption since 14 October 2026; whether it presumes conformity with Art. 17 itself or only with the Section 2 requirements its QMS processes cover is an open question of interpretation. Quillmere's QMS duty under Art. 17 applies to QPD Engine from 2 December 2027, must say which standards are applied and how gaps are covered (Art. 17(1)(e)), and is largely deemed fulfilled if Quillmere is a financial institution within Art. 17(4), except for risk management, post-market monitoring and incident reporting. Conformity assessment concerns a system (Art. 3(20)) and, for QPD Engine, is internal control (Art. 43(2)); ISO/IEC 42001 certification concerns an organisation, is not a harmonised standard, and discharges no AI Act obligation by itself. ISO/IEC 42005 can be a method for the FRIA (Art. 27(1)) and the DPIA (GDPR Art. 35(7)), not a substitute for their statutory content.
