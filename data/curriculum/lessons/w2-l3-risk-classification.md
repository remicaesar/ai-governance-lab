---
slug: w2-l3-risk-classification
week: 2
order: 3
title: "Risk classification: prohibited practices, high-risk systems, transparency and general-purpose AI"
track: t2-law
competencies: [LEGAL_ANALYSIS, OPERATIONAL_COMPLIANCE, TECHNICAL_UNDERSTANDING]
estimatedMinutes: 120
prerequisites:
  - "Week 2, Lesson 1 (scope, and the Art. 113 dates as amended)."
  - "Week 2, Lesson 2 (roles, and Art. 25(1)(b) and (c), which turn on Art. 6)."
objectives:
  - "Run a classification in a fixed order — Art. 5 screen, Art. 6(1) and 6(2) with Annex III, the Art. 6(3) derogation and its profiling exception, Art. 50, the general-purpose AI model rules — and say which regimes can apply to the same system at once."
  - "Apply the Art. 6(3) derogation precisely: the significant-risk test, the four conditions, the profiling exception, and the provider's documentation and Art. 49(2) registration duties as simplified by Regulation (EU) 2026/1744 Art. 1(42)."
  - "State who owes the Art. 50(1) and 50(2) transparency duties and from when, including the Art. 111(4) deadline of 2 December 2026 for generative systems already on the market."
  - "Locate the general-purpose AI model rules in Chapter V and separate a model provider's position from that of a provider building an AI system on someone else's model — naming the provisions you still need to verify."
primaryReadings:
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 5(1)(a)-(c); Art. 6(1)-(4); Art. 49(1)-(2); Art. 50(1)-(2); Annex III point 5(b); Art. 111(3)", note: "Official Journal text. Also read Art. 5(1)(d)-(h), Art. 3(52), Art. 3(63), Art. 50(3)-(7), Arts. 51-56 and Art. 80 (not yet verified in the library)." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(7); Art. 1(39)(b); Art. 1(40); Art. 1(42)", note: "The new Art. 5 points, the new Art. 111(4), the new Art. 113 dates and the simplified Art. 49(2) registration. Art. 1(8) (new Art. 6(1a)-(1c)) and Art. 1(20) (new Art. 50(7)) are not yet verified in the library." }
  - { sourceId: eu-ai-act-consolidated, pinpoint: "Art. 111(4); Art. 113", note: "The transitional deadline and the application dates as they now read." }
secondaryReadings:
  - { sourceId: ec-draft-guidelines-high-risk-classification, pinpoint: "Whole document", note: "The Commission's draft Art. 6(5) guidelines of 19 May 2026. Only their existence, title, date and consultation deadline are verified in this library; the draft was not read, and it is not the final text." }
  - { sourceId: ec-guidelines-prohibited-practices, pinpoint: "Whole document", note: "Published on 4 February 2025, before Regulation (EU) 2026/1744 added Art. 5(1)(ba) and (bb). Only title and date are verified here." }
  - { sourceId: ec-gpai-code-of-practice, pinpoint: "Whole document", note: "Verified here: published on 10 July 2025; the Commission and the AI Board have confirmed it as an adequate voluntary tool. Its content was not reviewed." }
provisions:
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 5(1)(a)-(c)", why: "Manipulation, exploitation of vulnerabilities and social scoring: the three prohibitions most likely to touch a consumer-finance system." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(7)", why: "Inserts Art. 5(1)(ba) and (bb) (intimate imagery without consent; child sexual abuse material) and Art. 5(1a)-(1b), applying from 2 December 2026." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 99(3)", why: "Breaching Art. 5 is the top fine tier: up to EUR 35 000 000 or 7 % of worldwide annual turnover, whichever is higher." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 6(1)", why: "The product route: a safety component of, or itself, a product under Annex I legislation that requires third-party conformity assessment." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 6(2)", why: "The use-case route: AI systems referred to in Annex III are high-risk." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 6(3)", why: "The derogation: an Annex III system is not high-risk where it poses no significant risk and meets one of four conditions — but never where it profiles natural persons." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 6(4)", why: "A provider relying on Art. 6(3) must document its assessment before placing on the market and is subject to Art. 49(2) registration." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 49(2)", why: "Registration in the EU database of a system the provider has concluded is not high-risk under Art. 6(3)." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(42)", why: "Deletes Annex VIII, Section B, points 7 and 9: the Art. 49(2) registration no longer includes the summary of grounds or the Member States list." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Annex III point 5(b)", why: "Creditworthiness and credit scoring of natural persons, except AI systems used for the purpose of detecting financial fraud." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Annex III point 4", why: "Employment and workers' management: the second Annex III point you will meet most often in practice." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 50(1)-(2)", why: "Providers' transparency duties: tell people they are interacting with an AI system; mark synthetic outputs as artificially generated." }
  - { sourceId: eu-ai-act-consolidated, pinpoint: "Art. 111(4)", why: "Generative systems placed on the market before 2 August 2026 must comply with Art. 50(2) by 2 December 2026." }
  - { sourceId: eu-ai-act-consolidated, pinpoint: "Art. 113", why: "When each regime applies: Chapter V from 2 August 2025, Annex III high-risk rules from 2 December 2027, the default from 2 August 2026." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 111(3)", why: "General-purpose AI models already on the market before 2 August 2025 have until 2 August 2027." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 25(1)(c)", why: "Repurposing a non-high-risk system, including a general-purpose AI system, so that it becomes high-risk makes the repurposer its provider." }
socraticQuestions:
  - "Before reading on: Quillmere's three systems are a credit model, a fraud model and a chat assistant built on a vendor's model. Write down, for each, your instinctive classification and the one fact you are least sure of. Keep the note; you will compare it with your wizard screening."
  - "Why does the Regulation classify by intended use (Annex III) rather than by technique or by measured risk? What does that choice make easy for a regulator — and what does it let through?"
  - "Art. 6(3) lets a provider decide for itself that an Annex III system is not high-risk. What stops that becoming a self-certified exit? List every safeguard you can find in the verified text, then say whether 2026/1744 Art. 1(42) weakened them."
  - "The profiling exception in Art. 6(3) is absolute. Why might the legislator distrust any derogation for profiling systems, when the significant-risk test already exists?"
  - "Can one system be high-risk, subject to Art. 50 and built on a general-purpose AI model all at once? Who would owe what?"
exercises:
  - { id: w2-l3-ex1, title: "Classification decision path", prompt: "Draw the classification as a decision path for an Annex III system: Art. 5 screen, Art. 6(1), Art. 6(2) with the specific Annex III point, the profiling exception, the significant-risk test and the four Art. 6(3) conditions, then Art. 6(4) and Art. 49(2). At every node, name the provision and the fact that decides it. Mark the nodes that depend on a provision not yet verified in the library (Art. 3(52) for profiling; Art. 6(1a)-(1c) for safety components)." }
  - { id: w2-l3-ex2, title: "Quillmere: classify the three systems with the wizard", prompt: "Do Exercise 2a in the Compliance Lab (Cases → Quillmere Credit, 'Exercise 2a — Classify the three systems with the wizard'). Run the Risk Assessment Wizard on QPD Engine, QFS Fraud Screen and Quillmere Help Assistant, save each screening with analyst notes, and write your classification for each system with its provision basis. Self-assess against the rubric only after your first draft. The memo in Exercise 2b builds on it." }
  - { id: w2-l3-ex3, title: "Verify Chapter V before you advise on it", prompt: "Read Art. 3(63), Arts. 51-56 and Art. 3(52), none of which is yet verified in the library, in the Official Journal text and compare them with the consolidated text of 27 July 2026 (read with them 2026/1744 Art. 1(21), which amends Art. 56 and is also not yet verified in the library). For each, note who owes what and whether it was amended. Decide whether you are ready to record provision checks on the AI Act record; if so, record them with a note naming the copy read and the date." }
quizId: w2-l3-quiz
---

## The classification question

Lessons 1 and 2 answered *who* is within the Regulation and *in which role*. This lesson answers *under which regime*. The AI Act does not have one "risk level" per system: it has several regimes that can apply to the same system at once —

1. **prohibited practices** (Art. 5);
2. **high-risk systems** (Art. 6 with Annex I and Annex III, and Chapter III);
3. **transparency duties** for certain systems (Art. 50);
4. **general-purpose AI models** (Chapter V);

— and, for everything else, no specific AI Act obligation beyond the general provisions. "Limited risk" and "minimal risk" are commentary labels, not terms the verified text uses. Run the regimes as separate screens, not as a ladder in which a system can sit on only one step.

As before, provisions cited with a link are verified in the library. Several provisions this lesson needs are **not yet verified**: the remaining Art. 5 prohibitions (Art. 5(1)(d)-(h)), the definitions of "profiling" (Art. 3(52)) and "general-purpose AI model" (Art. 3(63)), Art. 50(3)-(7), the whole of Chapter V (Arts. 51-56), Art. 80 and Annex VIII. The lesson names them with that note and does not state their content.

## 1. Prohibited practices: the first screen

Art. 5 comes first because a prohibited practice cannot be cured by compliance: the practice itself is unlawful. The three prohibitions verified in this library are the ones a consumer-finance system is most likely to touch ([[src:eu-ai-act-2024-1689|Art. 5(1)(a)-(c)]]):

- **(a) manipulation** — an AI system "that deploys subliminal techniques beyond a person's consciousness or purposefully manipulative or deceptive techniques, with the objective, or the effect of materially distorting the behaviour of a person or a group of persons by appreciably impairing their ability to make an informed decision", in a manner that "causes or is reasonably likely to cause" significant harm;
- **(b) exploitation of vulnerabilities** — an AI system that "exploits any of the vulnerabilities of a natural person or a specific group of persons due to their age, disability or a specific social or economic situation", with the objective or effect of materially distorting behaviour, again with significant harm;
- **(c) social scoring** — the evaluation or classification of persons "over a certain period of time based on their social behaviour or known, inferred or predicted personal or personality characteristics", where the social score leads to detrimental treatment "in social contexts that are unrelated to the contexts in which the data was originally generated or collected", or treatment "that is unjustified or disproportionate to their social behaviour or its gravity".

Each prohibition covers "the placing on the market, the putting into service or the use" of the system, so it binds providers and deployers alike. Breaching Art. 5 attracts the top fine tier: "administrative fines of up to EUR 35 000 000 or, if the offender is an undertaking, up to 7 % of its total worldwide annual turnover for the preceding financial year, whichever is higher" ([[src:eu-ai-act-2024-1689|Art. 99(3)]]).

Two points for a credit context. First, point (c) is aimed at scores used *across* contexts; a credit score used for credit is not, on its face, a social score — but a score built from data gathered in another context (social-media activity, say) and used to refuse unrelated services would need a careful look. Second, point (b) names "a specific social or economic situation": a system that targets financially distressed applicants with costlier credit in a way that materially distorts their decisions is the scenario to screen for. Both are **interpretation**: the verified text gives the elements, not the answer for any given design.

The remaining prohibitions, Art. 5(1)(d)-(h), are **not yet verified in the library**; read them before relying on them (the wizard's questions on them are a prompt, not their text). Regulation (EU) 2026/1744 added two more: [[src:eu-ai-omnibus-2026-1744|Art. 1(7)]] inserts Art. 5(1)(ba) (non-consensual intimate imagery of an identifiable person) and (bb) (child sexual abuse material), with Art. 5(1a)-(1b) defining when generation or manipulation is caught; they apply from 2 December 2026 ([[src:eu-ai-omnibus-2026-1744|Art. 1(40)]]). The Commission's prohibited-practices guidelines pre-date that amendment.

## 2. High-risk: two routes

[[src:eu-ai-act-2024-1689|Art. 6(1)]] is the **product route**. An AI system is high-risk where both conditions are met: "(a) the AI system is intended to be used as a safety component of a product, or the AI system is itself a product, covered by the Union harmonisation legislation listed in Annex I; (b) the product … is required to undergo a third-party conformity assessment". Regulation (EU) 2026/1744 Art. 1(8) inserts new paragraphs, Art. 6(1a)-(1c), into this route; they, and Annex I itself, are **not yet verified in the library**, so read them before you conclude on the product route.

[[src:eu-ai-act-2024-1689|Art. 6(2)]] is the **use-case route**: "In addition to the high-risk AI systems referred to in paragraph 1, AI systems referred to in Annex III shall be considered to be high-risk." Annex III lists eight areas, each with specific use cases. Classification under Annex III turns on the **intended purpose** described in the specific point, not on the area heading. Two points you will meet constantly:

- [[src:eu-ai-act-2024-1689|Annex III point 5(b)]]: "AI systems intended to be used to evaluate the creditworthiness of natural persons or establish their credit score, with the exception of AI systems used for the purpose of detecting financial fraud";
- [[src:eu-ai-act-2024-1689|Annex III point 4]]: recruitment and selection (point 4(a)), and decisions on work-related relationships, task allocation and monitoring (point 4(b)).

Read point 5(b) closely. It covers *natural persons* only, so a model scoring companies is outside it. Its carve-out is framed by **purpose** ("used for the purpose of detecting financial fraud"), not by technique or by effect. *Interpretation:* a fraud model whose flag ends a credit application still has a fraud-detection purpose; whether it is *also* used to evaluate creditworthiness is a question of fact about what it scores and how its output is used. Exercise 2a puts exactly this question to you.

Annex III itself was not amended by Regulation (EU) 2026/1744. What changed is the date: Chapter III, Sections 1 to 3 apply "2 December 2027 as regards AI systems classified as high-risk pursuant to Article 6(2) and Annex III" and "2 August 2028 as regards AI systems classified as high-risk pursuant to Article 6(1) and Annex I" ([[src:eu-ai-act-consolidated|Art. 113]], third paragraph, point (c), as amended by [[src:eu-ai-omnibus-2026-1744|Art. 1(40)]]). Chapter III, Sections 1 to 3 include the Art. 6 classification rules (other than Art. 6(5), not yet verified in the library) as well as the obligations that follow from them, so on this text a credit-scoring system falls under the Annex III high-risk regime from 2 December 2027. *Interpretation:* a provider should still run the classification now, because the design, data and documentation choices that Chapter III will test are made before that date. For systems already in service before that date, remember the Art. 111(2) cut-off from Lesson 1 (as replaced; the 2 December 2027 reading is labelled interpretation there).

## 3. The Art. 6(3) derogation

[[src:eu-ai-act-2024-1689|Art. 6(3)]] is the only way out of Annex III. Its first subparagraph sets the test:

> "By derogation from paragraph 2, an AI system referred to in Annex III shall not be considered to be high-risk where it does not pose a significant risk of harm to the health, safety or fundamental rights of natural persons, including by not materially influencing the outcome of decision making."

Its second subparagraph says the first applies "where any of the following conditions is fulfilled":

> "(a) the AI system is intended to perform a narrow procedural task;
> (b) the AI system is intended to improve the result of a previously completed human activity;
> (c) the AI system is intended to detect decision-making patterns or deviations from prior decision-making patterns and is not meant to replace or influence the previously completed human assessment, without proper human review; or
> (d) the AI system is intended to perform a preparatory task to an assessment relevant for the purposes of the use cases listed in Annex III."

And its third subparagraph closes the door for one class of systems:

> "Notwithstanding the first subparagraph, an AI system referred to in Annex III shall always be considered to be high-risk where the AI system performs profiling of natural persons."

Work through the structure in this order:

1. **Profiling first.** If the system profiles natural persons, stop: it is high-risk, whatever its role in the decision. The definition of profiling the Regulation uses (Art. 3(52)) is **not yet verified in the library**; read it before you rely on it. *Interpretation:* a model that estimates an individual applicant's probability of default from that person's own data is the paradigm case the exception is written for, but say that your conclusion rests on a definition you have not yet checked.
2. **Then a condition.** At least one of (a) to (d) must be fulfilled. Each is about the system's *intended* role relative to a human assessment.
3. **Then the significant-risk test.** The conditions are where the first subparagraph "shall apply"; on the wording, the system must still not "pose a significant risk of harm", "including by not materially influencing the outcome of decision making". *Interpretation:* whether fulfilling a condition is sufficient on its own, or whether the significant-risk test is a separate hurdle, is debated; the cautious reading treats both as required. A system that approves or declines automatically materially influences the outcome on any reading.

The derogation has a procedural price. Under [[src:eu-ai-act-2024-1689|Art. 6(4)]], "A provider who considers that an AI system referred to in Annex III is not high-risk shall document its assessment before that system is placed on the market or put into service. Such provider shall be subject to the registration obligation set out in Article 49(2). Upon request of national competent authorities, the provider shall provide the documentation of the assessment." And [[src:eu-ai-act-2024-1689|Art. 49(2)]] requires that provider, before placing on the market or putting into service "an AI system for which the provider has concluded that it is not high-risk according to Article 6(3)", to "register themselves and that system in the EU database referred to in Article 71".

**What 2026 changed.** [[src:eu-ai-omnibus-2026-1744|Art. 1(42)]] provides that "in Annex VIII, section B, points 7 and 9 are deleted". Section B is the information submitted under Art. 49(2); according to the library's verified check of that point, point 7 was a short summary of the grounds on which the system is considered not high-risk under Art. 6(3), and point 9 the Member States where it is on the market. Annex VIII itself is **not yet verified in the library**. So the registration remains, but the database no longer shows *why* the provider thinks its system escapes Annex III; the documented assessment under Art. 6(4) still exists and must be produced on request. Read Art. 80 as well, whose heading is "Procedure for dealing with AI systems classified by the provider as non-high-risk in application of Annex III": it is **not yet verified in the library**, and it is where the counterweight to self-assessment sits.

Two governance consequences:

- **The derogation is a documented legal judgement, not a product feature.** The provider needs a dated assessment that walks through profiling, the condition relied on and the significant-risk test, signed off before market placement. That file is the evidence a regulator will ask for.
- **The derogation is the provider's call.** Art. 6(4) speaks of "a provider who considers". A deployer cannot invoke it for a system the provider classified as high-risk; and a deployer that changes the purpose of a system may become the provider under [[src:eu-ai-act-2024-1689|Art. 25(1)(c)]] (Lesson 2).

## 4. Transparency: Art. 50

Art. 50 attaches duties to *functions*, regardless of high-risk status. The two paragraphs verified in this library both bind **providers** ([[src:eu-ai-act-2024-1689|Art. 50(1)-(2)]]):

- **Interaction.** "Providers shall ensure that AI systems intended to interact directly with natural persons are designed and developed in such a way that the natural persons concerned are informed that they are interacting with an AI system, unless this is obvious from the point of view of a natural person who is reasonably well-informed, observant and circumspect, taking into account the circumstances and the context of use." (There is an exception for systems authorised by law to detect, prevent, investigate or prosecute criminal offences.)
- **Synthetic content.** "Providers of AI systems, including general-purpose AI systems, generating synthetic audio, image, video or text content, shall ensure that the outputs of the AI system are marked in a machine-readable format and detectable as artificially generated or manipulated." The paragraph requires technical solutions that are "effective, interoperable, robust and reliable as far as this is technically feasible", and does not apply "to the extent the AI systems perform an assistive function for standard editing or do not substantially alter the input data provided by the deployer or the semantics thereof".

Notice that Art. 50(1) is a **design** duty: the provider must build the disclosure in; a deployer's own disclaimer does not discharge the provider's duty. Art. 50(3)-(7), which include deployers' duties, are **not yet verified in the library**, and Art. 50(7) was replaced by 2026/1744 Art. 1(20), also not yet verified; read them before advising a deployer. The Commission's Art. 50 guidelines of July 2026 are in the library as unverified.

**Timing.** Art. 50 has no special date in Art. 113, so it applies from the default date: the Regulation "shall apply from 2 August 2026" ([[src:eu-ai-act-consolidated|Art. 113]]). For generative systems already on the market, the 2026 amendment added a short transition: "Providers of AI systems, including general-purpose AI systems, generating synthetic audio, image, video or text content, that have been placed on the market before 2 August 2026 shall take the necessary steps in order to comply with Article 50(2) by 2 December 2026" ([[src:eu-ai-act-consolidated|Art. 111(4)]]; inserted by [[src:eu-ai-omnibus-2026-1744|Art. 1(39)(b)]]). That deadline covers Art. 50(2) only; Art. 50(1) has applied since 2 August 2026.

## 5. General-purpose AI models: orientation only

Chapter V regulates general-purpose AI **models**, not systems. Its six articles, Arts. 51-56, are **not yet verified in the library**, and neither is the definition of a general-purpose AI model in Art. 3(63). For orientation only, their headings are: classification of models "with systemic risk" (Art. 51), procedure (Art. 52), obligations for providers of general-purpose AI models (Art. 53), authorised representatives (Art. 54), obligations of providers of models with systemic risk (Art. 55) and codes of practice (Art. 56). This section states only what the verified text says around Chapter V.

- **The regime exists and applies already.** Chapter V applies from 2 August 2025 ([[src:eu-ai-act-consolidated|Art. 113]], third paragraph, point (b), unchanged by the amendment). Providers of general-purpose AI models placed on the market before 2 August 2025 "shall take the necessary steps in order to comply with the obligations laid down in this Regulation by 2 August 2027" ([[src:eu-ai-act-2024-1689|Art. 111(3)]]).
- **Model providers are within scope wherever established.** The Regulation applies to providers "placing on the market … general-purpose AI models in the Union, irrespective of whether those providers are established or located within the Union or in a third country" ([[src:eu-ai-act-2024-1689|Art. 2(1)]], point (a)).
- **A system built on a model is a separate object.** Art. 50(2) applies to providers of AI systems "including general-purpose AI systems". Art. 25(1)(c) makes a party that repurposes "an AI system, including a general-purpose AI system" so that it becomes high-risk the provider of that high-risk system. And since 2026 the written-agreement duty in Art. 25(4) expressly covers a third party that supplies an "AI model" to a high-risk system provider ([[src:eu-ai-omnibus-2026-1744|Art. 1(12)]], Lesson 2).
- **The code of practice is voluntary.** The library verifies that the General-Purpose AI Code of Practice was published on 10 July 2025 and that the Commission and the AI Board have confirmed it as an adequate voluntary tool; its content was not reviewed here.

*Interpretation:* for a deployer that builds a chat assistant on a vendor's model and offers it under its own name, the usual analysis is that the vendor is the provider of the *model* (Chapter V) and the deployer is the provider of the *AI system* built on it (Art. 3(3); Art. 50; possibly Chapter III if the system's purpose is high-risk). Confirm it against Art. 3(63) and Arts. 51-56 before advising — Exercise 3.

## 6. Putting it together: a screening order

| Step | Question | Verified basis | Typical evidence |
|---|---|---|---|
| 0 | Is it an AI system, within scope, and whose system is it? | Art. 3(1); Art. 2(1); Art. 3(3)-(4) | System description; contracts; who places it on the market |
| 1 | Does any use fall within Art. 5? | Art. 5(1)(a)-(c); 2026/1744 Art. 1(7) | Design documents; targeting rules; data sources |
| 2 | Product route? | Art. 6(1) | Product legislation; conformity route |
| 3 | Use-case route: which specific Annex III point? | Art. 6(2); Annex III points 4, 5(b) | Intended purpose as documented |
| 4 | Profiling? If not, a condition and no significant risk? | Art. 6(3) | Data flows; decision rules; human-review design |
| 5 | If derogation: documented and registered? | Art. 6(4); Art. 49(2); 2026/1744 Art. 1(42) | Dated assessment; registration record |
| 6 | Interaction or synthetic content? | Art. 50(1)-(2); Art. 111(4) | User interface; output pipeline |
| 7 | A general-purpose AI model, or a system built on one? | Art. 2(1)(a); Art. 111(3); Chapter V (not yet verified) | Supply contracts; model documentation |
| 8 | From when? | Art. 113 as amended; Art. 111(3)-(4); Art. 111(2) as replaced by 2026/1744 Art. 1(39)(a) | Placement dates; change logs |

The Compliance Lab's Risk Assessment Wizard follows roughly this order. It gives a **screening indication**, not a classification: where your analysis and the wizard differ, record why in the analyst notes. That disagreement is often the most valuable line in the file.

## Policy debates to keep in view

- **Lists versus principles.** Annex III fixes high-risk uses in a list that the Commission can amend. Lists give certainty and are easy to supervise; critics argue they are always a step behind new uses, while a principles-based test (as in the UK approach studied in Week 3) adapts but leaves operators guessing. Which failure is worse for affected persons?
- **Self-assessment and the 2026 simplification.** Art. 6(3) relies on the provider's own judgement, checked by documentation, registration and market surveillance. Removing the summary of grounds from the public database reduces burden — or reduces the public's ability to spot misclassification. The amending regulation presents it as simplification (recital 22, as recorded in the library's check of Art. 1(42)); make the strongest case for each side.
- **Is profiling the right bright line?** The absolute profiling exception treats every individualised assessment as significant. Supporters see it as the core of the fundamental-rights concern; critics note that it removes nuance for low-impact uses. Should the line instead depend on the effect on the person?
- **Transparency as a regulatory tool.** Art. 50 assumes that telling people they deal with an AI system, and marking synthetic content, helps them. When does disclosure protect, and when does it only shift responsibility to the person informed?

## Summary

Classification is a set of separate screens. Art. 5 prohibits practices outright, with the top fine tier (Art. 99(3)), and two new points apply from 2 December 2026. Art. 6 makes a system high-risk through the product route (Art. 6(1), Annex I) or the use-case route (Art. 6(2), Annex III); for credit, Annex III point 5(b) covers creditworthiness and credit scoring of natural persons and excludes systems used to detect financial fraud. The Art. 6(3) derogation needs a condition and no significant risk, never applies to profiling, and costs the provider a documented assessment and an Art. 49(2) registration — lighter since 2026/1744 Art. 1(42) removed the summary of grounds. Art. 50(1) and (2) bind providers of interactive and generative systems from 2 August 2026, with 2 December 2026 for generative systems already on the market (Art. 111(4)). Chapter V governs general-purpose AI models from 2 August 2025; its articles are not yet verified in this library, so verify them before you advise on them.
