---
slug: w2-l2-roles-value-chains
week: 2
order: 2
title: "Roles and value chains: who is the provider, and when does that change?"
track: t2-law
competencies: [LEGAL_ANALYSIS, OPERATIONAL_COMPLIANCE, GOVERNANCE_DESIGN]
estimatedMinutes: 110
prerequisites:
  - "Week 2, Lesson 1 (Art. 2(1) and the provider and deployer definitions)."
objectives:
  - "Identify each operator role the Regulation defines (Art. 3(3)-(8)) and say, per system, which role a person holds."
  - "State the provider's core obligations for a high-risk AI system (Art. 16) and explain why the provider role is the one that matters most."
  - "Apply the three Art. 25(1) triggers that turn a distributor, importer, deployer or other third party into the provider of a high-risk AI system, including substantial modification as defined in Art. 3(23)."
  - "Explain what Art. 25(2) and (4), as replaced by Regulation (EU) 2026/1744, require of the initial provider and of suppliers, and how breaches are now sanctioned (Art. 99(4), point (da), and its fine ceiling)."
primaryReadings:
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 2(1); Art. 3(3)-(8), (23); Art. 16; Art. 25(1), (3), (5); Art. 43(4); Annex IV point 2(f)-(g)", note: "Official Journal text. Art. 25(2) and (4) were replaced in 2026 and Art. 99(4) gained a point (da): read them in the amending act or the consolidated text." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(12); Art. 1(38)(b)", note: "The new Art. 25(2) and (4) and the new Art. 99(4), point (da)." }
  - { sourceId: eu-ai-act-consolidated, pinpoint: "Art. 25(2), (4); Art. 99(4)", note: "The replaced paragraphs as they now read in the consolidated text of 27 July 2026, which has no legal effect: cite the amending act for the law." }
provisions:
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 2(1)", why: "Names every operator role: provider, deployer, importer, distributor, product manufacturer, authorised representative." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 3(3)-(4)", why: "Provider and deployer: roles attach to a person in relation to a specific system." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 3(5)-(8)", why: "Authorised representative, importer, distributor and the umbrella term 'operator'." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 3(23)", why: "'Substantial modification': an unplanned change that affects compliance with the Section 2 requirements or modifies the intended purpose." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 16", why: "The provider's obligations for a high-risk AI system — what a party takes on when Art. 25(1) makes it the provider." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 25(1)", why: "The three circumstances in which a distributor, importer, deployer or other third party becomes the provider." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 25(3)", why: "The product manufacturer as provider of a high-risk safety component under Annex I, Section A legislation." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 25(5)", why: "Paragraphs 2 and 3 are without prejudice to intellectual property, confidential business information and trade secrets." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 43(4)", why: "A substantial modification requires a new conformity assessment; pre-determined changes of a continuously learning system do not count." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Annex IV point 2(f)", why: "Where the Art. 43(4) carve-out is documented: a detailed description of pre-determined changes and of the technical solutions that keep the system compliant through them." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 6(1)-(4)", why: "Art. 25(1)(b) and (c) turn on whether the system is, or becomes, high-risk 'pursuant to Article 6'." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(12)", why: "Replaces Art. 25(2) (the initial provider's cooperation and hand-over duty) and Art. 25(4), first subparagraph ('AI model' added to what a supplier may supply). Cite the current wording here: the AI Act record marks the original Art. 25(2) and (4) as requires update." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(38)(b)", why: "Inserts Art. 99(4), point (da): the Art. 25(2) and (4) obligations are now listed among the infringements subject to fines." }
  - { sourceId: eu-ai-act-consolidated, pinpoint: "Art. 25(2)", why: "The initial provider's cooperation and hand-over duty as it now reads (consolidated text; the AI Act record keeps the replaced original, marked requires update)." }
  - { sourceId: eu-ai-act-consolidated, pinpoint: "Art. 25(4)", why: "The written-agreement duty as it now reads, with 'AI model' among what a third party may supply." }
  - { sourceId: eu-ai-act-consolidated, pinpoint: "Art. 99(4)", why: "The fine tier for operators' obligations, including point (da): up to EUR 15 000 000 or 3 % of total worldwide annual turnover, whichever is higher." }
socraticQuestions:
  - "Before reading on: a bank buys a high-risk credit-scoring system and retrains it on its own customers' data. Has the bank become the provider? List the facts you would need, and the provision that tells you which facts matter."
  - "Why does the Regulation load most high-risk obligations on the provider rather than the deployer? Who is better placed to control which risks — and does your answer change for general-purpose AI systems built into a product?"
  - "Art. 25(1)(a) makes a party that puts its name or trademark on a high-risk system the provider, 'without prejudice to contractual arrangements stipulating that the obligations are otherwise allocated'. Can a contract move regulatory obligations? What exactly does that phrase preserve?"
  - "The initial provider can avoid the Art. 25(2) hand-over duty by having 'clearly specified that its AI system is not to be changed into a high-risk AI system'. Is that a sensible incentive, or an invitation to boilerplate?"
  - "Art. 111(2) speaks of 'significant changes in their designs'; Art. 25(1)(b) and Art. 43(4) speak of a 'substantial modification'. Same concept or different? What turns on the answer for a legacy system?"
exercises:
  - { id: w2-l2-ex1, title: "Map a fictional value chain", prompt: "Fictional chain: M, established in the United States, develops a general-purpose AI model. S, established in Ireland, builds a CV-screening system on M's model and sells it under S's name to employers. D, a German reseller, distributes S's system to small firms. E, an employer in Poland, buys the system from D and, without telling S, starts using it also to rank existing employees for promotion. For each of M, S, D and E, state the role each holds in relation to which system or model, the definition in Art. 3(3)-(8) you rely on, and the facts still missing. Flag every step that depends on Annex III or Art. 6 (taught in Lesson 3)." }
  - { id: w2-l2-ex2, title: "Substantial modification memo", prompt: "In 400 words, advise a deployer that plans to (a) retrain a purchased high-risk scoring system quarterly on its own data, and (b) change the score threshold. Using only Art. 25(1)(b), Art. 43(4) and the amended Art. 25(2), explain what would make the deployer the provider, what it would then owe under Art. 16, and what the initial provider would owe it. Apply each limb of the definition in Art. 3(23) to each change, and say which facts in the provider's technical documentation would decide it." }
  - { id: w2-l2-ex3, title: "Importer, distributor or provider?", prompt: "Classify each fictional actor under Art. 3(5)-(8) and Art. 25(1), giving the element that decides it: (1) I, established in France, buys a high-risk system from a Korean provider and is the first to supply it on the Union market under the Korean brand; (2) the same I later sells the system under its own brand (say what the text leaves open); (3) T, established in Spain, resells the system I imported; (4) A, established in Belgium, holds a written mandate from the Korean provider. Then explain why 'operator' (Art. 3(8)) matters for Art. 99(4), point (da)." }
quizId: w2-l2-quiz
---

## Why roles carry the analysis

The AI Act allocates obligations to **persons in roles**, and it does so **per system**. The same company can be the provider of one system, the deployer of another and a distributor of a third. Most of the Regulation's high-risk obligations fall on the provider, so the practical question in nearly every value-chain dispute is: *who is the provider of this system now?*

As in Lesson 1, provisions cited with a link are verified in the library; the role definitions in Art. 3(5)-(8) and the definition of substantial modification in Art. 3(23) were checked on 2026-12-10 (an agent check, counsel to re-check). Where Regulation (EU) 2026/1744 replaced a paragraph, the lesson quotes the amending act and links the consolidated text, never the replaced original.

## 1. The cast

[[src:eu-ai-act-2024-1689|Art. 2(1)]] names the operator roles the Regulation uses: providers, deployers, importers and distributors, product manufacturers placing an AI system on the market or putting it into service "together with their product and under their own name or trademark", and authorised representatives of providers "which are not established in the Union".

The definitions are worth memorising word for word. The two that carry most of the obligations:

- **Provider** — "a natural or legal person, public authority, agency or other body that develops an AI system or a general-purpose AI model or that has an AI system or a general-purpose AI model developed and places it on the market or puts the AI system into service under its own name or trademark, whether for payment or free of charge" ([[src:eu-ai-act-2024-1689|Art. 3(3)]]).
- **Deployer** — a person "using an AI system under its authority except where the AI system is used in the course of a personal non-professional activity" ([[src:eu-ai-act-2024-1689|Art. 3(4)]]).

Notice what the provider definition combines: **development** (doing it or having it done) **plus** a market act (placing on the market or putting into service) **under its own name or trademark**. Commissioning a system from a developer does not stop you being the provider if you put it on the market under your name.

The other four ([[src:eu-ai-act-2024-1689|Art. 3(5)-(8)]]):

- **Authorised representative** — "a natural or legal person located or established in the Union who has received and accepted a written mandate from a provider of an AI system or a general-purpose AI model to, respectively, perform and carry out on its behalf the obligations and procedures established by this Regulation" (Art. 3(5)).
- **Importer** — "a natural or legal person located or established in the Union that places on the market an AI system that bears the name or trademark of a natural or legal person established in a third country" (Art. 3(6)).
- **Distributor** — "a natural or legal person in the supply chain, other than the provider or the importer, that makes an AI system available on the Union market" (Art. 3(7)).
- **Operator** — "a provider, product manufacturer, deployer, authorised representative, importer or distributor" (Art. 3(8)).

Three things follow from the text. First, the **importer** is defined by two facts together: Union establishment and placing on the market a system that carries a *third-country* name. A Union company that buys from a Korean developer and is the first to supply the system on the Union market under the Korean brand is an importer. If it supplies the system under its own name instead, the system no longer "bears the name or trademark" of a third-country person, so the importer definition does not fit — but the text does not cleanly say what it is instead: Art. 3(3) makes a provider of a person that develops the system or "has" it developed, and Art. 25(1)(a) speaks of rebranding a high-risk system "already placed on the market or put into service". *Interpretation:* the safer course for a Union company selling a third-country system under its own brand is to assume it carries the provider's obligations. Second, the **distributor** is residual: anyone in the supply chain who makes the system available, "other than the provider or the importer". Third, **operator** is an umbrella with no obligations of its own; it matters where a provision addresses operators collectively — as Art. 99(4), point (da), now does ("obligations of providers and operators pursuant to Article 25(2) and (4)"). Importers' and distributors' own obligations (Arts. 23 and 24) are not yet verified in the library, so this lesson does not state them.

## 2. What the provider owes: Art. 16

For high-risk systems, [[src:eu-ai-act-2024-1689|Art. 16]] is the provider's checklist. It opens: "Providers of high-risk AI systems shall:" and lists twelve points. Among them, providers shall:

- "(a) ensure that their high-risk AI systems are compliant with the requirements set out in Section 2";
- "(c) have a quality management system in place which complies with Article 17";
- "(f) ensure that the high-risk AI system undergoes the relevant conformity assessment procedure as referred to in Article 43, prior to its being placed on the market or put into service";
- "(i) comply with the registration obligations referred to in Article 49(1)";
- "(k) upon a reasoned request of a national competent authority, demonstrate the conformity of the high-risk AI system with the requirements set out in Section 2".

The other points cover identification on the system, documentation and logs, the EU declaration of conformity, CE marking, corrective action and accessibility. Read Art. 16 as the bill a party picks up when the Regulation makes it the provider. That is why the role-shifting rule in Art. 25 matters so much.

## 3. Becoming the provider: Art. 25(1)

[[src:eu-ai-act-2024-1689|Art. 25(1)]] provides that "Any distributor, importer, deployer or other third-party shall be considered to be a provider of a high-risk AI system for the purposes of this Regulation and shall be subject to the obligations of the provider under Article 16, in any of the following circumstances":

> "(a) they put their name or trademark on a high-risk AI system already placed on the market or put into service, without prejudice to contractual arrangements stipulating that the obligations are otherwise allocated;
> (b) they make a substantial modification to a high-risk AI system that has already been placed on the market or has already been put into service in such a way that it remains a high-risk AI system pursuant to Article 6;
> (c) they modify the intended purpose of an AI system, including a general-purpose AI system, which has not been classified as high-risk and has already been placed on the market or put into service in such a way that the AI system concerned becomes a high-risk AI system in accordance with Article 6."

Work through the structure:

| Trigger | Starting point | What the party does | Result required |
|---|---|---|---|
| (a) Rebranding | A high-risk system already on the market or in service | Puts its own name or trademark on it | — |
| (b) Substantial modification | A high-risk system already on the market or in service | Makes a substantial modification | The system *remains* high-risk under Art. 6 |
| (c) Change of purpose | A system *not* classified as high-risk (including a general-purpose AI system) already on the market or in service | Modifies its intended purpose | The system *becomes* high-risk under Art. 6 |

Three points of analysis:

1. **Who can trigger it.** "Any distributor, importer, deployer or other third-party" — the list is open-ended. A deployer that never intends to sell anything can still become the provider.
2. **The contractual proviso is limited to point (a).** Only the rebranding trigger is "without prejudice to contractual arrangements stipulating that the obligations are otherwise allocated". *Interpretation:* the safer reading is that the proviso preserves private allocation between the parties without disapplying the Regulation as against the authorities; the text does not say so expressly, so treat this as an open question.
3. **Points (b) and (c) depend on classification.** Both turn on Art. 6 ([[src:eu-ai-act-2024-1689|Art. 6(1)-(4)]]); you cannot finish a value-chain analysis without the classification analysis in Lesson 3. Point (c) is the route by which repurposing a general-purpose system can create a new provider of a high-risk system.

## 4. Substantial modification

Start with the definition. A **substantial modification** is "a change to an AI system after its placing on the market or putting into service which is not foreseen or planned in the initial conformity assessment carried out by the provider and as a result of which the compliance of the AI system with the requirements set out in Chapter III, Section 2 is affected or results in a modification to the intended purpose for which the AI system has been assessed" ([[src:eu-ai-act-2024-1689|Art. 3(23)]]).

Break it into elements and you have a test:

1. **Timing:** a change *after* placing on the market or putting into service. Changes before market entry are design iterations, handled by the initial conformity assessment.
2. **Unplanned:** the change is "not foreseen or planned in the initial conformity assessment carried out by the provider". This is the hook for the pre-determination carve-out below.
3. **Effect — either limb:** (a) compliance with the Chapter III, Section 2 requirements "is affected", or (b) the change "results in a modification to the intended purpose for which the AI system has been assessed".

The definition says nothing about *who* makes the change. A provider that changes its own system can make a substantial modification too (and must then reassess conformity under Art. 43(4)); what Art. 25(1)(b) adds is that a substantial modification by *someone else* moves the provider role to them. *Interpretation:* "affected" is not limited to a change for the worse; a retraining that improves accuracy still changes the evidence on which the Section 2 assessment rested, and the cautious reading treats it as affecting compliance unless the change was planned and documented.

What the rest of the verified text adds:

- Under [[src:eu-ai-act-2024-1689|Art. 25(1)(b)]], a substantial modification of a high-risk system, which remains high-risk, makes the modifier the provider.
- Under [[src:eu-ai-act-2024-1689|Art. 43(4)]], "High-risk AI systems that have already been subject to a conformity assessment procedure shall undergo a new conformity assessment procedure in the event of a substantial modification, regardless of whether the modified system is intended to be further distributed or continues to be used by the current deployer."
- The same paragraph carves out planned learning: "For high-risk AI systems that continue to learn after being placed on the market or put into service, changes to the high-risk AI system and its performance that have been pre-determined by the provider at the moment of the initial conformity assessment and are part of the information contained in the technical documentation referred to in point 2(f) of Annex IV, shall not constitute a substantial modification."

Two governance consequences follow directly from that text:

- **"Continues to be used by the current deployer" closes the in-house loophole.** A deployer that modifies a system for its own use only still triggers a new conformity assessment.
- **The pre-determination carve-out is a documentation question.** Art. 43(4) and the "not foreseen or planned" element of Art. 3(23) point the same way: whether a quarterly retraining is a substantial modification depends on whether the initial provider pre-determined that change and documented it. Annex IV says what that documentation is: "where applicable, a detailed description of pre-determined changes to the AI system and its performance, together with all the relevant information related to the technical solutions adopted to ensure continuous compliance of the AI system with the relevant requirements set out in Chapter III, Section 2" ([[src:eu-ai-act-2024-1689|Annex IV point 2(f)]]), and the validation and testing record must include "test logs and all test reports dated and signed by the responsible persons, including with regard to pre-determined changes as referred to under point (f)" (point 2(g)). So the envelope is not a sentence in a product sheet: it is a described change, the technical means of staying compliant through it, and dated, signed tests that cover it. A deployer that retrains outside that envelope has no such protection. This is where legal analysis meets ML operations: version control, change logs and the provider's technical documentation become evidence.

Keep the Lesson 1 question open: Art. 111(2) uses a different phrase, "significant changes in their designs", for legacy systems. Art. 3(23) defines "substantial modification" by reference to the initial conformity assessment, which a legacy system placed on the market before Chapter III applied never had. *Interpretation:* that is a textual reason to think the legislator needed a different concept for legacy systems, and not to read the two as identical; the verified text does not settle how "significant" a design change must be.

## 5. What happens to the initial provider: Art. 25(2) as replaced

Art. 25(2) was replaced by [[src:eu-ai-omnibus-2026-1744|Art. 1(12)]], point (a). The AI Act record in this library therefore marks the original Art. 25(2) as **requires update**; the current wording is verified on the consolidated text ([[src:eu-ai-act-consolidated|Art. 25(2)]]). The amending regulation reads:

> "2. Where the circumstances referred to in paragraph 1 occur, the provider that initially placed the AI system on the market or put it into service shall no longer be considered to be a provider of that specific AI system for the purposes of this Regulation.
> That initial provider shall closely cooperate with new providers and shall make available the necessary information and provide the reasonably expected technical access and other assistance that are required for the fulfilment of the obligations set out in this Regulation, in particular with regard to compliance with the conformity assessment of high-risk AI systems.
> In particular, the obligation laid down in the second subparagraph shall include, where relevant for the purposes specified therein, the following:
> (a) making available of technical documentation sufficient to assess compliance with the requirements laid down in Article 16;
> (b) informing the new providers about known limitations and failure modes; and
> (c) providing the new providers with targeted technical access, including for testing and validation.
> This paragraph shall not apply in cases where the initial provider has clearly specified that its AI system is not to be changed into a high-risk AI system and therefore does not fall under the obligation to cooperate with the new providers and hand over the documentation."

What changed in 2026: the first sentence and the general cooperation duty were kept; the amendment adds the third subparagraph, which spells out a minimum hand-over (documentation sufficient to assess compliance with Art. 16, known limitations and failure modes, targeted technical access for testing and validation), and the opt-out now refers to the obligation "to cooperate with the new providers and hand over the documentation".

Read the opt-out with care. It applies where the initial provider "has clearly specified that its AI system is not to be changed into a high-risk AI system" — on its terms, the scenario of Art. 25(1)(c). *Interpretation:* whether such a statement can also switch off the duty in a substantial-modification case under point (b), where the system was already high-risk, is not obvious from the words; treat any contrary assumption as needing counsel's view.

And the intellectual-property limit still applies: "Paragraphs 2 and 3 are without prejudice to the need to observe and protect intellectual property rights, confidential business information and trade secrets in accordance with Union and national law" ([[src:eu-ai-act-2024-1689|Art. 25(5)]]).

## 6. Product manufacturers: Art. 25(3)

For high-risk AI systems that are safety components of products covered by the Union harmonisation legislation listed in Section A of Annex I — toys, recreational craft, lifts, radio and pressure equipment, personal protective equipment, medical and in vitro diagnostic devices and others ([[src:eu-ai-act-consolidated|Annex I]]; machinery moved to Section B in 2026, Lesson 3) — "the product manufacturer shall be considered to be the provider of the high-risk AI system, and shall be subject to the obligations under Article 16" where the system is placed on the market together with the product under the manufacturer's name or trademark, or is put into service under that name or trademark after the product has been placed on the market ([[src:eu-ai-act-2024-1689|Art. 25(3)]]). The logic mirrors the rebranding trigger: the name on the product carries the provider's obligations.

## 7. Suppliers and written agreements: Art. 25(4) as replaced

The first subparagraph of Art. 25(4) was replaced by [[src:eu-ai-omnibus-2026-1744|Art. 1(12)]], point (b). It now reads ([[src:eu-ai-act-consolidated|Art. 25(4)]]):

> "4. The provider of a high-risk AI system and the third party that supplies an AI system, AI model, tools, services, components, or processes that are used or integrated in a high-risk AI system shall, by written agreement, specify the necessary information, capabilities, technical access and other assistance based on the generally acknowledged state of the art, in order to enable the provider of the high-risk AI system to fully comply with the obligations set out in this Regulation. This paragraph shall not apply to third parties making accessible to the public tools, services, processes, or components, other than general-purpose AI models, under a free and open-source licence."

The change is two words: **"AI model"** now appears in the list of what a third party may supply. A model supplier to a high-risk system provider is therefore expressly within the written-agreement duty. Note the shape of the open-source exception: it covers tools, services, processes and components "other than general-purpose AI models" made accessible to the public under a free and open-source licence.

This is a duty on **both** parties ("shall, by written agreement, specify"). For a governance designer, the practical artefact is a contract schedule: information, capabilities, technical access and assistance, tied to "the generally acknowledged state of the art".

## 8. Enforcement: the new point (da)

[[src:eu-ai-omnibus-2026-1744|Art. 1(38)(b)]] inserts in Art. 99(4) a new point (da): "obligations of providers and operators pursuant to Article 25(2) and (4)". The cooperation and hand-over duty and the written-agreement duty are now listed infringements in the Art. 99(4) tier. That tier, as it now reads ([[src:eu-ai-act-consolidated|Art. 99(4)]]), is "administrative fines of up to EUR 15 000 000 or, if the offender is an undertaking, up to 3 % of its total worldwide annual turnover for the preceding financial year, whichever is higher". Its list runs from the obligations of providers under Art. 16 (point (a)), through authorised representatives, importers and distributors (points (b)-(d)), the new point (da) and deployers under Art. 26 (point (e)), to notified bodies (point (f)) and "transparency obligations for providers and deployers pursuant to Article 50" (point (g)). Compare the Art. 5 tier in Lesson 3 (EUR 35 000 000 or 7 %). The AI Act record still marks its original Art. 99(4) as **requires update**, because it lacks point (da). The figures are ceilings ("up to"), not tariffs; how they are applied in a given case is outside this lesson.

## Policy debates to keep in view

- **Who should carry provider obligations in a modular value chain?** The Regulation puts them on whoever puts its name on the system or changes it substantially. Critics argue that downstream modifiers often lack the information to comply; the 2026 hand-over duty is the legislator's answer. Is a duty to cooperate a substitute for access to the model itself?
- **Contract versus regulation.** Art. 25(4) makes contracts the vehicle for compliance information. That is flexible, but it leaves smaller deployers to negotiate with dominant model suppliers. Are voluntary model terms enough, or should the content of the agreement be fixed by law?
- **Open source.** The written-agreement duty does not reach most open-source components, but it does reach general-purpose AI models even when they are released openly. Is that line principled — capability and systemic importance — or a compromise?
- **Trade secrets versus safety.** Art. 25(5) protects intellectual property and trade secrets. Where should the line fall when the information withheld is exactly what a new provider needs to assess known failure modes?

## Summary

Roles attach to persons per system. The provider role carries the Art. 16 obligations, and Art. 25(1) moves that role to a distributor, importer, deployer or other third party that rebrands a high-risk system, substantially modifies it (and it stays high-risk), or repurposes a non-high-risk system so that it becomes high-risk. A substantial modification also requires a new conformity assessment, even for in-house use, unless the change was pre-determined and documented (Art. 43(4)). A substantial modification is an unplanned post-market change that affects compliance with the Section 2 requirements or modifies the intended purpose (Art. 3(23)). Importers (Union-established, placing a third-country-branded system on the market) and distributors (everyone else in the supply chain who makes it available) are defined in Art. 3(6)-(7); a Union company that puts its own name on the system should, on the cautious reading (interpretation), assume it is the provider. Since 2026 the initial provider must hand over documentation, known limitations and failure modes and targeted technical access (Art. 25(2) as replaced), model suppliers are expressly within the written-agreement duty (Art. 25(4) as replaced), and both duties are listed in Art. 99(4), point (da), in the tier of up to EUR 15 000 000 or 3 % of worldwide annual turnover.
