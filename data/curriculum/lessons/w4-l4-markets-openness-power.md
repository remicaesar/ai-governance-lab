---
slug: w4-l4-markets-openness-power
week: 4
order: 4
title: "Markets, openness and power: competition, open-weight models and compute governance"
track: t3-policy
competencies: [POLICY_ANALYSIS, LEGAL_ANALYSIS, GOVERNANCE_DESIGN]
estimatedMinutes: 135
prerequisites:
  - "Week 4, Lessons 2 and 3 (instrument choice; the AI Office's competence and the general-purpose model toolkit)."
  - "Week 2, Lesson 2 (roles and value chains: provider, deployer, downstream provider)."
objectives:
  - "Analyse concentration in the AI stack (compute, data, models, distribution) and say which layer each AI Act and competition-law instrument reaches."
  - "Explain how the AI Act sorts general-purpose model providers by capability and compute (Arts. 3(63), 51-53, 55, 56), and evaluate a compute threshold as a policy instrument."
  - "Evaluate open-weight versus closed release, using the open-source provisions verified in the library (Art. 2(12), Art. 53(1)-(2), Art. 54(6), Art. 25(4) as amended), distinguishing the duties lifted from the duties retained and the systemic-risk exception."
  - "Explain export controls on compute as AI policy, and connect AI markets to competition law: algorithmic collusion under TFEU Art. 101 and self-preferencing under Art. 102, with Türkiye's Law No. 4054 named with its status."
  - "State the strongest case for and against tightening the open-source carve-out, as each side's proponents would state it."
primaryReadings:
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 2(12); Art. 3(63); Arts. 51-53; Art. 54(6); Art. 55; Art. 56(1)-(3), (7), (9); Art. 74(2); Art. 101", note: "OJ text. Arts. 51, 52, 54 and 55 were verified by an agent on 10 December 2026 (counsel to re-check). Art. 53 was also verified on 10 December 2026 by an agent check, signed off by the owner on 17 December 2026; Art. 101 was verified the same day (agent check, counsel to re-check). Annexes XI and XII remain not yet verified in the library." }
  - { sourceId: eu-ai-act-consolidated, pinpoint: "Art. 25(4); Art. 113", note: "Art. 25(4) as amended in 2026 (it now names 'AI model' among the things a third party supplies) and the application dates. The consolidated text has no legal effect: cite the amending act for the law." }
  - { sourceId: eu-tfeu-competition, pinpoint: "Art. 101; Art. 102", note: "The 2016 consolidated version of the TFEU, verified by an agent on 10 December 2026 (counsel to re-check). The case law that applies these articles to algorithms is not in the library." }
secondaryReadings:
  - { sourceId: ec-gpai-code-of-practice, pinpoint: "Publication date and the Commission's adequacy statement", note: "Published 10 July 2025; the Commission and the AI Board confirmed it as an adequate voluntary tool. The code's content was not reviewed in the library." }
  - { sourceId: ec-guidelines-gpai-scope, pinpoint: "Title, date and status", note: "Non-binding Commission guidelines of 18 July 2025 on the scope of the general-purpose model obligations. Only their title, date and status are verified; they were not read." }
  - { sourceId: us-bis-remote-access-ifr-2026, pinpoint: "Title, dates, status and summary of scope", note: "Interim final rule effective 19 November 2026; comments until 19 January 2027. Its operative amendments to the Export Administration Regulations were not read." }
  - { sourceId: uk-cma-agentic-ai-consumers, pinpoint: "Title, dates and the joint statement's existence", note: "A competition and consumer authority's research on agentic AI. The joint statement of 30 October 2026 was not read." }
  - { sourceId: tr-law-4054, pinpoint: "Agent reading of Madde 4, 6 and 7", note: "UNVERIFIED in this library: agent readings awaiting the owner's sign-off. Cite the Turkish original; label any translation as your own." }
  - { sourceId: tr-rekabet-index, pinpoint: "Authority site", note: "The Turkish Competition Authority. Used only as an index." }
provisions:
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 3(63)", why: "A general-purpose AI model: significant generality, competent at a wide range of distinct tasks, integrable into a variety of downstream systems." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 51(1)", why: "Systemic risk: high impact capabilities, or a Commission decision that a model has equivalent capabilities or impact, having regard to Annex XIII." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 51(2)", why: "The presumption: training computation greater than 10^25 floating point operations." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 51(3)", why: "The Commission amends the thresholds by delegated act, in light of algorithmic improvements or hardware efficiency." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 52(1)-(3)", why: "Notification within two weeks; the provider may argue that its model, exceptionally, presents no systemic risk; the Commission may reject the arguments." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 52(4)", why: "Designation ex officio or after a qualified alert from the scientific panel." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 55(1)", why: "Duties of providers of models with systemic risk: evaluation and adversarial testing, systemic-risk mitigation, serious-incident reporting, cybersecurity." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 55(2)", why: "Codes of practice demonstrate compliance until a harmonised standard is published; otherwise, alternative adequate means assessed by the Commission." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 56(1)-(3)", why: "The AI Office facilitates codes of practice covering at least Arts. 53 and 55; providers and authorities may be invited, others may support." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 56(9)", why: "Codes ready by 2 May 2025; if none is adequate by 2 August 2025, the Commission may adopt common rules by implementing act." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 2(12)", why: "AI systems released under free and open-source licences are outside the Regulation unless placed on the market or put into service as high-risk, or under Art. 5 or Art. 50." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 54(6)", why: "The authorised-representative duty does not apply to open models with public weights, architecture and usage information, unless they present systemic risks." }
  - { sourceId: eu-ai-act-consolidated, pinpoint: "Art. 25(4)", why: "A high-risk provider and a third-party supplier, now including of an AI model, agree in writing on the information and access needed; the open-source exemption excludes general-purpose models." }
  - { sourceId: eu-ai-act-consolidated, pinpoint: "Art. 113", why: "Chapter V (general-purpose models) applies from 2 August 2025, with the exception of Art. 101." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 74(2)", why: "Market surveillance authorities report to competition authorities what they learn that may be of interest for competition law." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 90(1)", why: "The scientific panel's qualified alert, one route to designation (Lesson 3)." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(31)", why: "The AI Office's exclusive competence over AI systems built on a provider's own general-purpose model: vertical integration as a supervisory criterion (Lesson 3)." }
  - { sourceId: eu-tfeu-competition, pinpoint: "Art. 101(1)", why: "Agreements, decisions and concerted practices that have as their object or effect the restriction of competition, including fixing prices or trading conditions." }
  - { sourceId: eu-tfeu-competition, pinpoint: "Art. 101(3)", why: "The exemption: efficiency or technical progress, a fair share for consumers, no non-indispensable restriction, no elimination of competition." }
  - { sourceId: eu-tfeu-competition, pinpoint: "Art. 102", why: "Abuse of a dominant position, including limiting markets or technical development and applying dissimilar conditions to equivalent transactions." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 53(1)-(2)", why: "Four duties; a qualifying open release lifts only the authority and downstream documentation duties (points (a)-(b)), never copyright policy or training-content summary (points (c)-(d)); no exemption for systemic-risk models." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Annex XIII", why: "The criteria for designating a model with systemic risk. Not yet verified in this library: read it before stating them.", unverifiedShown: true }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 101", why: "Commission fines on model providers: up to EUR 15 million or 3% of worldwide turnover, whichever is higher; separate from TFEU Art. 101 (Lesson 3)." }
  - { sourceId: tr-law-4054, pinpoint: "Art. 4", why: "Agreements, concerted practices and decisions restricting competition. Not yet verified in this library: an agent reading awaits the owner's sign-off.", unverifiedShown: true }
  - { sourceId: tr-law-4054, pinpoint: "Art. 6", why: "Abuse of a dominant position. Not yet verified in this library: an agent reading awaits the owner's sign-off.", unverifiedShown: true }
socraticQuestions:
  - "Does the Art. 53(2) carve-out reward openness, or shift compliance costs to downstream providers? Answer before you read the provision, then again after."
  - "Draw the AI stack for Tidewren's agent: chips, compute, the model, the API, the app, the user. At which layer is market power most durable, and which law reaches that layer?"
  - "The AI Act presumes systemic risk above a compute threshold. What does training compute measure, what does it miss, and what happens to the rule as algorithms get more efficient?"
  - "Quillmere licenses QPD Engine's scores and recommended thresholds to competing retail lenders. When does a shared model become a shared price? Which facts would you need before using the words 'concerted practice'?"
  - "A model provider that also sells its own agent changes its API terms in a way that disadvantages Tidewren. Is that a competition problem, a contract problem, or an AI Act problem? Which body would see it first?"
exercises:
  - { id: w4-l4-ex1, title: "Steelman position paper on the Art. 53(2) open-source carve-out", prompt: "Read the verified Art. 53(1)-(2) in the Official Journal (CELEX 32024R1689). Start with a four-duty table showing what a qualifying open release lifts, what it retains, and what changes if the model has systemic risk. Then: (1) write the strongest case for tightening the carve-out (about 300 words), as its most capable proponent would state it; (2) write the strongest case for loosening it (about 300 words), likewise; (3) write your own position (600 words). Use the verified provisions that frame the question: Art. 2(12) (open-source AI systems), Art. 54(6) (the definition of an open release by licence and public weights, and the systemic-risk exception), Art. 25(4) as amended (the open-source exemption from written agreements excludes general-purpose models) and Art. 51(2) (the compute presumption). Address who bears the compliance cost that a carve-out removes from the model provider: the downstream provider, the deployer or nobody. The rubric criterion that carries most weight: states the opposing view as its proponents would." }
  - { id: w4-l4-ex2, title: "Competition-law issue spotting: a shared model and a self-preferencing provider", prompt: "Two hypotheticals, each in about 500 words. (a) Quillmere licenses QPD Engine's probability-of-default scores and recommended thresholds to three competing retail lenders in the same Member State, each of which adopts the thresholds unchanged and prices loans by score band. Analyse under TFEU Art. 101(1) and (3): agreement, decision or concerted practice; object or effect; the relevance of each lender's knowledge that the others use the same thresholds; and what an Art. 101(3) argument would need to show. (b) The vendor of the general-purpose model Tidewren uses launches its own bill-paying agent and then limits the tool-use rate for third-party payment apps. Analyse under Art. 102: the facts you would need to establish dominance and in which market, and which of points (b) and (c) of the second paragraph the conduct might fall under. For both, label every proposition that rests on case law as interpretation (the library holds none), and name Law No. 4054 Arts. 4 and 6 as the Turkish counterparts with their status." }
  - { id: w4-l4-ex3, title: "Designing a compute-based rule", prompt: "Compare two uses of compute as a regulatory lever: the AI Act's presumption of high-impact capabilities above 10^25 floating point operations of training compute (Art. 51(2)), corrected by delegated act (Art. 51(3)) and by notification and rebuttal (Art. 52(1)-(3)); and the US Bureau of Industry and Security's interim final rule on remote access to advanced semiconductors (effective 19 November 2026), as far as the library's record summarises it. For each: what it gates (obligations or access), whom it binds, how many enforcement points it needs, how it ages, and its error in each direction. Then propose one change to Art. 51 and justify it in a 300-word memorandum, stating the strongest objection to your change. Do not describe the BIS rule's operative provisions: the library has not read them." }
  - { id: w4-l4-ex4, title: "Corvane: what to demand from an embedding-model supplier", prompt: "Corvane's Rank (an Annex III point 4 system, Week 2) ranks candidates over text embeddings from a third-party general-purpose model. Assume Corvane is Rank's provider. Under Art. 25(4) as amended, list the information, capabilities, technical access and assistance Corvane needs from the model supplier to meet its own provider duties, and say whether your answer changes if the supplier releases the model openly with public weights. Draft three contract clauses (model change notice, documentation, incident cooperation). Then apply Art. 53(1)(b) and (2): compare an ordinary proprietary model, a qualifying open model without systemic risk, and an open model with systemic risk. Distinguish the supplier's downstream-information duty from the written-agreement duty under Art. 25(4), and explain what Corvane loses if it cannot switch supplier." }
quizId: w4-l4-quiz
---

## Who holds the power in AI markets, and which law reaches it

This lesson states the law as of 10 December 2026. Lessons 2 and 3 asked how the AI Act chose its instruments and who enforces them. This lesson asks a different question: **where is market power in AI, and does any of these instruments reach it?** It reads the AI Act's rules on general-purpose models as market regulation, sets the open-weight debate against the provisions the library has verified, treats export controls on compute as AI policy, and connects AI markets to the competition law you already practise.

The library holds no market-share data, no market studies and no competition case law on AI. This lesson therefore states no figure about concentration and no holding. Its claims about markets are labelled interpretation, and Exercise 2 asks you to say which facts would turn them into findings.

## 1. The AI stack and where power sits

Draw any AI product as a stack of layers:

| Layer | What is scarce | Tidewren's case | Quillmere's case |
|---|---|---|---|
| Chips and compute | Advanced semiconductors; data-centre capacity | Bought indirectly, through the model vendor | Not needed at scale: gradient-boosted trees train cheaply |
| Data | Large, varied, lawfully usable data | None of its own for training | 2019-2025 loan outcomes: proprietary and decisive |
| Models | Capital to train at the frontier; talent | A vendor's general-purpose model, which "changes without notice" | Built in-house |
| Distribution | Access to users; platforms; APIs | Depends on the vendor's API terms and on the payment partner | Two retail partners use its scores |

*Interpretation:* market power in AI is plausibly most durable at the layers with high fixed costs and economies of scale (compute and frontier models) and where data feed back into product quality. It also matters at the points of access to users. Tidewren illustrates **dependence**: its product rests on a model whose version, price and terms it does not control. Quillmere illustrates the opposite: a firm whose advantage is its data, not its model. Neither case lets you assume that the same firm is powerful at every layer. That is a question of fact, market by market.

Which instruments reach which layer?

- **Compute**: export controls (section 4) and, indirectly, the AI Act's compute presumption (section 2).
- **Models**: the AI Act's general-purpose model rules (Chapter V), enforced by the Commission through the AI Office (Lesson 3).
- **Distribution and conduct**: competition law (section 5) and, for AI systems built by integrated providers, the AI Office's competence under the new Art. 75(1) ([[src:eu-ai-omnibus-2026-1744|Art. 1(31)]]; Lesson 3).
- **Data**: data protection and copyright (Lesson 1).

## 2. How the AI Act sorts model providers

A "general-purpose AI model" is "an AI model, including where such an AI model is trained with a large amount of data using self-supervision at scale, that displays significant generality and is capable of competently performing a wide range of distinct tasks regardless of the way the model is placed on the market and that can be integrated into a variety of downstream systems or applications" ([[src:eu-ai-act-2024-1689|Art. 3(63)]]). Models used for research, development or prototyping before they are placed on the market are excluded. Chapter V, which governs these models, has applied since 2 August 2025, with the exception of Art. 101 ([[src:eu-ai-act-consolidated|Art. 113]], point (b)).

**Two tiers.** Art. 53(1) requires four things from providers of general-purpose AI models ([[src:eu-ai-act-2024-1689|Art. 53(1)]]; paraphrase):

| Point | Duty | Audience |
|---|---|---|
| (a) | Keep technical documentation current, including training, testing and evaluation; supply it on request | AI Office and national competent authorities |
| (b) | Keep information current and make it available so integrators understand capabilities and limitations and meet their own duties, while protecting intellectual property and trade secrets | Downstream AI-system providers |
| (c) | Maintain a Union copyright-law policy, identifying and complying with rights reservations under Directive (EU) 2019/790 Art. 4(3) | Model provider's compliance process |
| (d) | Publish a sufficiently detailed training-content summary using the AI Office's template | Public |

Points (a) and (b) refer to Annexes XI and XII respectively. Those annexes are **not yet verified in the library**. The duties above follow from Art. 53(1) itself; this lesson does not describe the annexes' contents. Section 3 applies the exception for qualifying open releases. Providers of models **with systemic risk** have further duties. They must "perform model evaluation in accordance with standardised protocols and tools reflecting the state of the art, including conducting and documenting adversarial testing"; "assess and mitigate possible systemic risks at Union level"; "keep track of, document, and report, without undue delay" serious incidents to the AI Office; and "ensure an adequate level of cybersecurity protection" for the model and its physical infrastructure ([[src:eu-ai-act-2024-1689|Art. 55(1)]]).

**The sorting rule.** A model has systemic risk if "it has high impact capabilities evaluated on the basis of appropriate technical tools and methodologies, including indicators and benchmarks", or if the Commission decides it has equivalent capabilities or impact "having regard to the criteria set out in Annex XIII" ([[src:eu-ai-act-2024-1689|Art. 51(1)]]). Annex XIII is **not yet verified in the library**. The operative shortcut is a presumption: high impact capabilities are presumed "when the cumulative amount of computation used for its training measured in floating point operations is greater than" 10^25 ([[src:eu-ai-act-2024-1689|Art. 51(2)]]). The Commission adopts delegated acts "to amend the thresholds" in light of "algorithmic improvements or increased hardware efficiency" ([[src:eu-ai-act-2024-1689|Art. 51(3)]]).

**The procedure.** A provider whose model meets the condition must notify the Commission "without delay and in any event within two weeks" ([[src:eu-ai-act-2024-1689|Art. 52(1)-(3)]]). It may argue that "exceptionally, although it meets that requirement", the model "does not present, due to its specific characteristics, systemic risks". The Commission rejects arguments that are "not sufficiently substantiated". The Commission may also designate a model "ex officio or following a qualified alert from the scientific panel" ([[src:eu-ai-act-2024-1689|Art. 52(4)]]; [[src:eu-ai-act-2024-1689|Art. 90(1)]]).

### A compute threshold as an instrument

Compare this with Lesson 2. For high-risk systems the AI Act classifies by **use**; for models it classifies by **capability**, with **compute** as the measurable proxy. *Interpretation:* the choice solves the information problem of Lesson 2 differently. Training compute is known to the provider, verifiable in principle and fixed before release, so a threshold is cheap to apply. Its weaknesses are the mirror image:

- **It measures input, not risk.** A model trained with more compute is not necessarily more dangerous in a given use, and a smaller model can be capable enough to matter.
- **It ages.** As training becomes more efficient, the same capability needs less compute, so a fixed threshold catches fewer of the models it was aimed at. Art. 51(3) is the correction, and its speed is the delegated-act cycle.
- **It interacts with market structure.** Only firms that can afford frontier training cross the threshold, so the heaviest duties fall on the largest providers. One view: that is proportionate, since they create the systemic risk. Another view: fixed compliance costs are easier to bear at scale, so rules aimed at the largest firms can entrench them.

The rebuttal in Art. 52(2)-(3) and designation under Art. 52(4) correct the threshold's errors in both directions. They do so case by case and at the Commission's initiative, so the AI Office's capacity sets their reach (Lesson 3).

### Codes of practice: co-regulation at the model layer

The AI Office "shall encourage and facilitate the drawing up of codes of practice at Union level", which should "cover at least the obligations provided for in Articles 53 and 55" ([[src:eu-ai-act-2024-1689|Art. 56(1)-(3)]]). Providers of models with systemic risk "may rely on codes of practice within the meaning of Article 56 to demonstrate compliance" with Art. 55(1) "until a harmonised standard is published". Those who neither adhere to an approved code nor comply with a harmonised standard "shall demonstrate alternative adequate means of compliance for assessment by the Commission" ([[src:eu-ai-act-2024-1689|Art. 55(2)]]). Codes were due "at the latest by 2 May 2025". If none could be finalised or found adequate by 2 August 2025, the Commission could adopt common rules by implementing act ([[src:eu-ai-act-2024-1689|Art. 56(9)]]).

The General-Purpose AI Code of Practice was published on 10 July 2025, and the Commission and the AI Board have confirmed it as "an adequate voluntary tool" ([[src:ec-gpai-code-of-practice|Publication date and the Commission's adequacy statement]]). The library has not reviewed the code's content. The Commission's guidelines on the scope of the obligations, of 18 July 2025, are non-binding, and only their title, date and status are verified ([[src:ec-guidelines-gpai-scope|Title, date and status]]).

*Interpretation:* a code drafted with the participation of the providers it binds is the classic co-regulation trade. Rules arrive faster, and the industry's knowledge shapes them, at the risk that the most powerful participants shape them most. Art. 56(3) lets "downstream providers and independent experts" support the process. Whether they had equal weight is a question about the process, not the text. Recall Tidewren's statement: "The vendor signed the General-Purpose AI Code of Practice, so we can rely on that." The code concerns the vendor's duties as a model provider. It does not discharge Tidewren's own duties as provider or deployer of its system (Week 2).

## 3. Openness: open-weight release and the carve-outs

"Open source" in the AI Act is not one exemption but several, each with its own limits. Four are verified in the library — three that frame the debate, and the carve-out itself:

1. **AI systems.** The Regulation "does not apply to AI systems released under free and open-source licences, unless they are placed on the market or put into service as high-risk AI systems or as an AI system that falls under Article 5 or 50" ([[src:eu-ai-act-2024-1689|Art. 2(12)]]). The exemption ends where the risk-based rules begin.
2. **Models: the authorised representative.** Providers established outside the Union must appoint an authorised representative in the Union before placing a model on the market. That duty "shall not apply to providers of general-purpose AI models that are released under a free and open-source licence that allows for the access, usage, modification, and distribution of the model, and whose parameters, including the weights, the information on the model architecture, and the information on model usage, are made publicly available, unless the general-purpose AI models present systemic risks" ([[src:eu-ai-act-2024-1689|Art. 54(6)]]). This is the Act's working definition of an open release: a licence plus public weights, architecture and usage information.
3. **The value chain.** A provider of a high-risk system and "the third party that supplies an AI system, AI model, tools, services, components, or processes" used in it must, "by written agreement, specify the necessary information, capabilities, technical access and other assistance" the provider needs to comply. This "shall not apply to third parties making accessible to the public tools, services, processes, or components, other than general-purpose AI models, under a free and open-source licence" ([[src:eu-ai-act-consolidated|Art. 25(4)]], as amended in 2026). A general-purpose model released openly therefore stays inside the written-agreement duty.

The fourth exemption is the one the policy debate is about. [[src:eu-ai-act-2024-1689|Art. 53(2)]] lifts **only points (a) and (b)** of Art. 53(1) for an AI model released under a free and open-source licence permitting access, usage, modification and distribution, with public parameters including weights, architecture and usage information. **Points (c) and (d) remain:** the copyright policy and public training-content summary. Public weights under a restrictive licence do not meet the licence condition. The exception does not apply to general-purpose models with systemic risks, so they retain all four duties as well as Art. 55 duties.

| Release | Authority documentation (a) | Downstream information (b) | Copyright policy (c) | Public summary (d) |
|---|---|---|---|---|
| Proprietary GPAI model | Required | Required | Required | Required |
| Qualifying open release, without systemic risk | Exempt | Exempt | Required | Required |
| Qualifying open release, with systemic risk | Required | Required | Required | Required |

*Interpretation:* this is an information-allocation choice, not a blanket deregulation of open models. Read Art. 53(2) alongside Art. 25(4): the exemption from the model provider's own documentation duties does not remove the written agreement needed when it supplies a model for incorporation in a high-risk system. Do not infer that the public summary reconstructs the downstream documentation that point (b) would otherwise supply. Exercise 1 asks whether that allocation is justified.

### The diagnostic question

Does the carve-out reward openness, or shift compliance costs downstream? *Interpretation*, on the verified provisions alone:

- **The systemic-risk line runs through all of them.** Art. 54(6) withdraws its exemption for models with systemic risk, and Art. 55's duties apply whatever the licence. At the frontier, openness buys no exemption from the duties that address systemic risk.
- **The value chain keeps open models in.** Art. 25(4) excludes general-purpose models from its open-source exemption. A high-risk provider building on an open model can still demand, by contract, the information it needs.
- **Releasing the weights moves information outward and control away.** Once the weights are public, a downstream provider can inspect, test and fine-tune the model. That is information a closed API never gives. The original provider also loses the ability to monitor use, withdraw the model or push a fix. A carve-out from documentation duties is defensible if public weights supply the information itself. It is not defensible if downstream providers need documentation they cannot reconstruct from the weights.

### The strongest version of each side

- **For a broad carve-out:** "Open weights are the most complete disclosure there is. Requiring documentation from a provider who has already published the model taxes the only release strategy that lets researchers, start-ups and authorities test a model independently. The carve-out stops at systemic risk, which is where the safety case lies. Narrowing it would hand the market to the few firms that can afford closed-model compliance, and leave the EU dependent on them."
- **Against it:** "Weights are not documentation. A downstream provider in a high-risk use needs to know what the model was trained on, how it was evaluated and where it fails, and none of that can be read off the parameters. The carve-out moves that cost to the firm least able to bear it: the small provider who built on the open model. Once released, an open model cannot be recalled, so any risk below the systemic-risk line is unmanageable after the fact."

## 4. Compute governance and export controls

Compute is the one input to frontier AI that is physical, concentrated and countable. That makes it a lever for two different policies:

- **Gating obligations.** The AI Act uses training compute to presume systemic risk (Art. 51(2)). It regulates the *model*, wherever the chips came from.
- **Gating access.** Export controls regulate the *chips and the compute* themselves. The US Bureau of Industry and Security's interim final rule *Addressing Remote Access to Advanced Semiconductors* took effect on 19 November 2026, with comments invited until 19 January 2027 ([[src:us-bis-remote-access-ifr-2026|Title, dates, status and summary of scope]]). As the library records its summary, the rule restricts exports, reexports and in-country transfers to overseas data centres that remotely supply significant volumes of compute to companies headquartered in Country Group D:5 or Macau. It also imposes customer due-diligence duties on data centres, foreign foundries and chip exporters. The rule's operative amendments to the Export Administration Regulations were not read, so this lesson goes no further than that summary.

*Interpretation:* the two levers differ in their enforcement points. An export control acts at a few chokepoints (exporters, foundries, data-centre operators) and needs no cooperation from the model developer. A capability rule acts on every provider and depends on self-notification and on the AI Office's capacity. The remote-access rule shows how export controls adapt when compute is rented rather than bought: the chip never moves, so the control follows the service. Both levers share the weakness of section 2. Compute is a proxy, and efficiency gains erode it.

## 5. Competition law: collusion, self-preferencing and market power

You know this law. The question here is what changes when the conduct runs through a model.

### Art. 101: when a shared model becomes a shared price

Art. 101(1) prohibits "all agreements between undertakings, decisions by associations of undertakings and concerted practices which may affect trade between Member States and which have as their object or effect the prevention, restriction or distortion of competition within the internal market", in particular those which "directly or indirectly fix purchase or selling prices or any other trading conditions" ([[src:eu-tfeu-competition|Art. 101(1)]]). Such agreements "shall be automatically void" (Art. 101(2)). Paragraph 1 may be declared inapplicable where the arrangement contributes to improving production or distribution or to "promoting technical or economic progress, while allowing consumers a fair share of the resulting benefit", without restrictions that are not indispensable and without the possibility of eliminating competition ([[src:eu-tfeu-competition|Art. 101(3)]]).

*Interpretation:* three patterns are discussed in the literature on algorithmic collusion, none of which this library documents with a source:

1. **The algorithm as a tool of an agreement.** Firms agree, and software implements the agreement. The agreement is the infringement; the algorithm is evidence.
2. **The shared supplier (hub and spoke).** Competitors each adopt the same third party's model, prices or thresholds. Whether that is a concerted practice depends on what each knew about the others and whether they coordinated through the hub. Quillmere's licensing of QPD Engine's scores and thresholds to competing lenders is a candidate (Exercise 2).
3. **Tacit coordination by learning algorithms.** Pricing algorithms that learn to avoid price competition without any communication. Whether Art. 101 reaches outcomes without an agreement or concerted practice is the hard question. *Interpretation:* the text requires one of the three forms of coordination, so pure tacit coordination may fall outside it. That gap is the policy argument for other instruments.

### Art. 102: self-preferencing and dependence

"Any abuse by one or more undertakings of a dominant position within the internal market or in a substantial part of it shall be prohibited as incompatible with the internal market in so far as it may affect trade between Member States" ([[src:eu-tfeu-competition|Art. 102]]). The illustrative list includes "limiting production, markets or technical development to the prejudice of consumers" (point (b)) and "applying dissimilar conditions to equivalent transactions with other trading parties, thereby placing them at a competitive disadvantage" (point (c)).

*Interpretation:* the vertically integrated model provider is the AI market's paradigm case. It supplies a model to downstream apps through an API, and it competes with them through its own app. Changes to API access, rate limits, pricing or model versions can favour its own product. Whether that is abuse needs the usual steps: a relevant market, dominance in it, and conduct that falls within Art. 102. The library holds no decision that has taken those steps for AI, so each is an open question of fact. Tidewren's dependence on a vendor model whose "model version changes without notice" is the starting point for Exercise 2(b).

### Where the AI Act meets competition law

The AI Act does not regulate competition, but it connects to it at two points:

- **Information flow.** Market surveillance authorities "shall report annually to the Commission and relevant national competition authorities any information identified in the course of market surveillance activities that may be of potential interest for the application of Union law on competition rules" ([[src:eu-ai-act-2024-1689|Art. 74(2)]]).
- **Vertical integration as a supervisory criterion.** Since 2026, the AI Office supervises AI systems built on a provider's own general-purpose model (Lesson 3). The line the legislator drew for supervision is the same line a competition lawyer draws for self-preferencing.

### Türkiye and the UK

Türkiye's Law No. 4054 has a prohibition of restrictive agreements and concerted practices (Art. 4) and of abuse of a dominant position (Art. 6), enforced by the Rekabet Kurumu ([[src:tr-rekabet-index|Authority site]]). The library holds agent readings of Arts. 4, 6 and 7 that are **not yet verified in the library**: compare their structure with Arts. 101 and 102 TFEU in the Turkish original before relying on any parallel. In the UK, the Competition and Markets Authority's research on agentic AI and consumers is verified for its dates only, and the Digital Regulation Cooperation Forum's joint statement of 30 October 2026 was not read ([[src:uk-cma-agentic-ai-consumers|Title, dates and the joint statement's existence]]).

## Policy debates to keep in view

- **Concentration as safety or as risk?** One view: a few well-resourced frontier providers are easier to supervise, and the AI Act's systemic-risk tier assumes exactly that. The other: concentration creates single points of failure and dependence, and supervision that relies on a few providers' cooperation is captured by design. Which view does the compute presumption embody?
- **Open release: public good or uncontrolled risk?** State the strongest version of the side you reject, using only what the verified provisions say about systemic risk and the value chain.
- **Ex ante rules for gatekeepers?** Competition law acts after the fact and market by market. Should AI markets have ex ante conduct rules for integrated model providers? The library does not hold the EU's existing ex ante digital-markets rules, so make the argument from first principles and name what you would need to read.

## Summary

As of 10 December 2026, the AI Act regulates general-purpose models by capability. Art. 53(1) requires authority documentation, downstream information, a copyright policy and a public training-content summary. A qualifying open release lifts only the first two duties, and none for models with systemic risk (Art. 53(2)). Providers of models with systemic risk, presumed above 10^25 floating point operations of training compute (Art. 51(2), amendable under Art. 51(3)) and subject to notification, rebuttal and designation (Art. 52), must also evaluate, mitigate, report incidents and secure the model (Art. 55(1)), and may rely on codes of practice until a harmonised standard exists (Arts. 55(2), 56). Chapter V has applied since 2 August 2025; Commission fines under Art. 101 apply from 2 August 2026 (Art. 113; Lesson 3). Openness earns limited exemptions: open-source AI systems fall outside the Regulation unless high-risk or under Art. 5 or 50 (Art. 2(12)); open models with public weights need no authorised representative unless they present systemic risk (Art. 54(6)); general-purpose models stay inside the written-agreement duty of the value chain (Art. 25(4) as amended). Export controls use compute to gate access rather than obligations. Competition law reaches AI markets through Art. 101 TFEU (collusion, including through a shared supplier) and Art. 102 TFEU (abuse, including self-preferencing by integrated providers). Law No. 4054 is the Turkish counterpart, not yet verified in the library.
