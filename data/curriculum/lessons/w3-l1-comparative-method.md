---
slug: w3-l1-comparative-method
week: 3
order: 1
title: "Comparing AI regulation: method, the EU benchmark and the international instruments"
track: t3-policy
competencies: [RESEARCH_METHODOLOGY, LEGAL_ANALYSIS, POLICY_ANALYSIS]
estimatedMinutes: 100
prerequisites:
  - "Week 1, Lesson 3 (principle, framework, guidance and law; adoption, entry into force and application)."
  - "Week 2, Lessons 1 and 3 (the AI Act's scope, application dates and classification)."
objectives:
  - "Run a functional comparison: fix one system and one decision about one person, then ask of each jurisdiction what triggers the rules, who owes the duty, what the duty is, what the person can demand, who enforces it and from when."
  - "Label every instrument you cite by its nature (law, proposal, guidance or interpretation) and by its status on a stated date, keeping adoption, entry into force and application apart."
  - "Use the EU AI Act as the benchmark of a horizontal, risk-tiered statute without treating it as the norm against which other jurisdictions are 'missing' rules."
  - "Place the OECD Recommendation, the UNESCO Recommendation and the Council of Europe Framework Convention on the binding and non-binding spectrum, and say what this library could and could not verify about each."
primaryReadings:
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 2(1)(c); Art. 3(1); Art. 6(1)-(4); Annex III point 5(b); Art. 86(1)", note: "Official Journal text: the benchmark provisions, read again as a comparatist rather than as an EU adviser." }
  - { sourceId: oecd-ai-principles, pinpoint: "The AI system definition (May 2024 update)", note: "Verified in the library: adoption in May 2019, the May 2024 update and the definition. The rest of the Recommendation was not reviewed here." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(40)", note: "The amended application dates in Art. 113: the 'when' of the benchmark." }
secondaryReadings:
  - { sourceId: unesco-ai-ethics-recommendation, pinpoint: "Whole document", note: "Verified in the library: adopted by UNESCO's 193 Member States in November 2021. Its content was not reviewed here." }
  - { sourceId: coe-framework-convention-ai, pinpoint: "Whole convention and the Treaty Office chart", note: "Not yet verified in the library: coe.int refused scripted and browser access on 1 and 17 November and 10 December 2026. Read the text and the chart of signatures and ratifications yourself." }
  - { sourceId: oecd-ai-observatory, pinpoint: "Country policy pages", note: "An index to national AI policies. Use it to find instruments, then verify each one in its official source." }
  - { sourceId: cjeu-c-634-21, pinpoint: "GDPR Art. 22(1)", note: "The operative part: a credit score can itself be an automated decision where a third party 'draws strongly' on it." }
provisions:
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 3(1)", why: "The EU definition of 'AI system'. Compare it word by word with the OECD definition." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 2(1)(c)", why: "The output route: third-country providers and deployers are covered where the output is used in the Union. Check it first in any comparison that involves an EU user." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 6(2)", why: "The EU's trigger: listed use cases (Annex III), not technique or measured harm." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Annex III point 5(b)", why: "Creditworthiness and credit scoring of natural persons: the use case this week follows through four jurisdictions." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 6(3)", why: "The derogation never applies to an Annex III system that profiles natural persons." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 26(1)", why: "A duty on the deployer, not only on the developer: a structural choice to compare across jurisdictions." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 86(1)", why: "An individual right to an explanation of the AI system's role in a decision." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 99(3)", why: "The top fine tier, for prohibited practices: the benchmark's enforcement ceiling." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(40)", why: "Amends Art. 113: the Annex III high-risk rules apply from 2 December 2027." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 22(1)", why: "The data-protection layer that pre-dates the AI Act: the right not to be subject to a decision based solely on automated processing." }
  - { sourceId: cjeu-c-634-21, pinpoint: "GDPR Art. 22(1)", why: "The Court of Justice applied Art. 22(1) to a credit score that a lender draws strongly on." }
  - { sourceId: coe-framework-convention-ai, pinpoint: "Signature, ratification and entry into force", why: "Not yet verified in this library: coe.int refused access on all three attempts, so whether the convention binds the EU, the UK, the US or Türkiye is not known here. Do not state it until you have checked the Treaty Office chart.", unverifiedShown: true }
socraticQuestions:
  - "Before reading on: name the single most important difference between the EU and UK approaches to AI regulation. Then write down what kind of source your answer rests on: a statute, a policy paper, a regulator's guidance, or commentary you remember."
  - "A comparison table says 'Türkiye: no AI law'. What exactly would you need to have checked, and on which date, for that cell to be true? What is the difference between 'no AI law' and 'no AI law found by this project'?"
  - "Is the EU AI Act the right benchmark? What would the comparison look like if you took the US credit statutes, or the GDPR, as the baseline instead?"
  - "The OECD definition and Art. 3(1) are almost identical. Does an OECD-aligned definition in another jurisdiction make its law 'equivalent' to the EU's? What else would have to match?"
  - "A treaty binds the States that ratify it, once it is in force for them. Who is bound by the Council of Europe convention today, and how would you find out without relying on a news report?"
exercises:
  - { id: w3-l1-ex1, title: "Nature and status register", prompt: "Build a register of the instruments named in this lesson and in the reading lists of Lessons 2 and 3 (at least twelve). For each, record: the issuing body; its nature (law, proposal, guidance or interpretation, with one sentence of justification); for law, its adoption, entry-into-force and application dates, or for a treaty its signature, ratification and entry into force; its status on 10 December 2026; its library record and that record's verification status; and what you would still need to check. Mark every cell that rests on a record that is not VERIFIED, and every cell you filled from memory rather than from the record." }
  - { id: w3-l1-ex2, title: "Two definitions, word by word", prompt: "Set AI Act Art. 3(1) beside the OECD definition quoted in this lesson. Split each into its elements (system, autonomy, adaptiveness, objectives, inference from input, outputs, influence on environments) and mark where they differ in wording and where they differ in function: is an element a condition of the definition, or a description of variation? Then decide whether any difference changes the answer for QPD Engine, a gradient-boosted credit model. Label every conclusion that is your interpretation." }
  - { id: w3-l1-ex3, title: "Fill three cells of the comparison matrix", prompt: "Open Policy Observatory → Jurisdiction Comparison Matrix. Pick three empty cells (one each for the UK, the US and Türkiye; for example UK transparency, US enforcement and penalties, Türkiye risk classification). For each, add an entry that states one claim, its nature, and the library records it rests on. Remember the matrix rule: a cell can be VERIFIED only if every source it rests on is VERIFIED. If the honest entry is 'nothing identified by this project as of 10 December 2026', write that, and say what you searched." }
quizId: w3-l1-quiz
---

## Why method comes first

Comparative AI regulation is mostly done badly. The usual product is a table with one row per jurisdiction and a cell that says "comprehensive", "principles-based" or "no AI law". Every word in such a cell hides three questions: *what kind of instrument* says so, *as of when*, and *who checked*. This week compares the European Union, the United Kingdom, the United States (federal and selected states) and Türkiye, and it does so as of 10 December 2026. Every statement of law below rests on a library record that is verified for that statement; where it is not, the lesson says so.

This lesson builds the method and the benchmark. Lesson 2 applies it to the UK and the US, and Lesson 3 to Türkiye, ending with one fictional system followed through all four jurisdictions. That synthesis is also the week's assignment: Quillmere Exercise 2c.

A note on sources, as in Week 2. Every provision cited with a link is recorded as **verified** in the library. Instruments that are **not yet verified in the library** are named with that note, and their content is not stated. Some of them were read by an agent while this week was written; the agent's readings are recorded in the library as proposals awaiting the owner's sign-off, which is the project's rule for agent work since December 2026. Exercise 1 of each lesson asks you to do the checking yourself.

## 1. A functional comparison: fix the case, then ask the same questions

A functional comparison starts from a problem rather than from statutes. Fix one system, one decision and one person, and ask the same questions of every jurisdiction. This week's case is fictional: **QPD Engine**, Quillmere Credit's gradient-boosted model that estimates an applicant's probability of default, declines automatically above one threshold and approves below another (the Quillmere case pack, Weeks 1 and 2).

Ask six questions of each jurisdiction:

1. **Trigger.** What brings the system or the actor within a rule: a definition of "AI system", a listed use case, a sector (credit), a type of decision (adverse action), or a category of data (personal data, special categories)?
2. **Duty holder.** Who owes the duty: the developer or provider, the deployer, the creditor, the data controller?
3. **Duty.** What must be done: risk management, documentation, a notice, reasons, an impact assessment, registration?
4. **Individual right.** What can the person demand: not to be subject to the decision, to object, to obtain reasons or an explanation, to have a human review it?
5. **Enforcement.** Who enforces, by what means, with what ceiling?
6. **Time and status.** Does the rule apply on the date of the decision, and what is the instrument's nature?

The answers rarely line up one to one. The EU triggers on a listed use and puts duties on the provider and the deployer; the US credit statutes trigger on an *adverse action* by a *creditor*, whatever technique produced it; Turkish data protection law triggers on the processing of personal data. A comparison that only asks "does jurisdiction X have an AI law?" misses all three.

## 2. Nature and status: four labels, one date

The comparison matrix in the Policy Observatory labels every cell with one of four natures. Use them in your own writing.

- **law**: a binding instrument that has been adopted. Say whether it is in force and whether it applies yet. The AI Act entered into force on 1 August 2024, according to the Commission's page ([[src:ec-ai-act-policy-page|Commission AI Act page]]), but its Annex III high-risk rules apply only from 2 December 2027 ([[src:eu-ai-omnibus-2026-1744|Art. 1(40)]]).
- **proposal**: a text that is not in force, whatever its prospects: a bill in committee, a draft regulation, a proposed policy statement. The Turkish AI bill 2/2234 is the example in Lesson 3.
- **guidance**: a non-binding instrument issued by a public body: a government policy paper, regulator guidance, a recommendation of an international organisation. The UK's 2023 white paper is recorded as a "policy paper and consultation (not legislation)" ([[src:uk-ai-white-paper-2023|Title and date]]).
- **interpretation**: your reading, or anyone else's, including this lesson's. "The UK is diverging from the EU" is an interpretation; the matrix labels it so.

Two traps deserve names.

**Binding on whom?** Some instruments are law for one audience only. The library records a US executive order as an "Executive order (binds federal agencies; not a statute)" ([[src:us-eo-14179|Legal status]]). A treaty binds the States that have ratified it, once it is in force for them. A regulation of the European Union binds operators directly. "Binding" without a subject is not an answer.

**Time has more than one meaning.** Week 1 separated adoption, entry into force and application. Comparative work adds two more patterns. Some statutes apply by reference to the *date of the decision*: Colorado's SB26-189 takes effect on 1 January 2027 and applies to consequential decisions made on or after that date ([[src:us-colorado-sb26-189|Sec. 5]]). Treaties have signature, ratification and entry into force *for each State*. When you write "in force", say in force for whom and from when.

**Absence is a claim too.** "No horizontal AI statute identified by this project" (the matrix's wording for the UK and the US) is a statement about a search. "There is no AI statute" is a statement about the world. The first can be verified by saying what was searched and when; the second needs the same, and more. Source availability is part of the answer: this project could not read the Council of Europe's treaty pages, the UK Information Commissioner's guidance, the Colorado legislature's site by script, or the Turkish Digital Transformation Office's strategy page, and EUR-Lex refuses scripted requests (`docs/SOURCE_POLICY.md`). Record a failed fetch as a failed fetch, not as an empty result.

## 3. The EU as benchmark: a horizontal, risk-tiered statute

The EU is the natural benchmark because it is the only one of the four with a horizontal AI statute, and because Week 2 verified its key provisions. Use it as a reference point, not as a norm: "the UK has no equivalent of Art. 6" is a description; "the UK is behind" is a judgement that needs an argument.

**Definition.** The AI Act regulates an "AI system", which [[src:eu-ai-act-2024-1689|Art. 3(1)]] defines as:

> "a machine-based system that is designed to operate with varying levels of autonomy and that may exhibit adaptiveness after deployment, and that, for explicit or implicit objectives, infers, from the input it receives, how to generate outputs such as predictions, content, recommendations, or decisions that can influence physical or virtual environments"

**Reach.** The Regulation reaches outside the Union by the market route and by the output route: providers and deployers in a third country are covered "where the output produced by the AI system is used in the Union" ([[src:eu-ai-act-2024-1689|Art. 2(1)(c)]]). In a four-jurisdiction comparison this works both ways. A US or Turkish developer whose scores are used by an EU lender may be within the AI Act; an EU provider licensing its system to lenders outside the Union raises the opposite question (Lesson 3).

**Trigger by listed use.** High-risk status arises through listed use cases ([[src:eu-ai-act-2024-1689|Art. 6(2)]]); for credit, [[src:eu-ai-act-2024-1689|Annex III point 5(b)]] lists "AI systems intended to be used to evaluate the creditworthiness of natural persons or establish their credit score, with the exception of AI systems used for the purpose of detecting financial fraud". The derogation in Art. 6(3) cannot rescue a profiling system: "an AI system referred to in Annex III shall always be considered to be high-risk where the AI system performs profiling of natural persons" ([[src:eu-ai-act-2024-1689|Art. 6(3)]]).

**Duties on more than one actor.** The provider carries the design duties; the deployer has its own: "Deployers of high-risk AI systems shall take appropriate technical and organisational measures to ensure they use such systems in accordance with the instructions for use accompanying the systems" ([[src:eu-ai-act-2024-1689|Art. 26(1)]]).

**An individual right.** An affected person subject to a deployer's decision taken on the basis of the output of an Annex III high-risk system (other than point 2), which produces legal effects or similarly significantly affects them "in a way that they consider to have an adverse impact on their health, safety or fundamental rights", has "the right to obtain from the deployer clear and meaningful explanations of the role of the AI system in the decision-making procedure and the main elements of the decision taken" ([[src:eu-ai-act-2024-1689|Art. 86(1)]]).

**Enforcement ceiling.** Breaching the prohibitions attracts "administrative fines of up to EUR 35 000 000 or, if the offender is an undertaking, up to 7 % of its total worldwide annual turnover for the preceding financial year, whichever is higher" ([[src:eu-ai-act-2024-1689|Art. 99(3)]]).

**Time.** For an Annex III credit-scoring system, Chapter III, Sections 1 to 3 apply from 2 December 2027 (Art. 113, third paragraph, point (c), as amended by [[src:eu-ai-omnibus-2026-1744|Art. 1(40)]]).

**The older layer.** Long before the AI Act, the GDPR gave the data subject "the right not to be subject to a decision based solely on automated processing, including profiling, which produces legal effects concerning him or her or similarly significantly affects him or her" ([[src:eu-gdpr-2016-679|Art. 22(1)]]). The Court of Justice has held that the automated establishment of a probability value by a credit information agency is such a decision where a third party "draws strongly" on it ([[src:cjeu-c-634-21|GDPR Art. 22(1)]]; operative part). On the verified record, the EU, the US and Türkiye each have *some* rule on automated decisions; the UK's rule (UK GDPR Arts. 22A-22D) is not yet verified in the library. That layer is the first place to look when a jurisdiction has no AI statute.

## 4. The international instruments

Three instruments sit above the national systems. They differ in nature more than in subject.

### OECD Recommendation on AI (guidance)

The OECD Council Recommendation on Artificial Intelligence (OECD/LEGAL/0449) is non-binding. It was adopted in May 2019 and updated in May 2024 ([[src:oecd-ai-principles|Adoption and update]]). Its definition reads:

> "An AI system is a machine-based system that, for explicit or implicit objectives, infers, from the input it receives, how to generate outputs such as predictions, content, recommendations, or decisions that can influence physical or virtual environments. Different AI systems vary in their levels of autonomy and adaptiveness after deployment."

Set it beside Art. 3(1). The core clause, from "for explicit or implicit objectives" to "physical or virtual environments", is word for word the same. The difference is where autonomy and adaptiveness sit. In the AI Act they are part of the definition: the system "is designed to operate with varying levels of autonomy" and "may exhibit adaptiveness after deployment". In the OECD text they are a separate sentence describing how systems vary. *Interpretation:* the AI Act's wording gives autonomy a slightly firmer place as a design feature, while neither text sets a minimum level of autonomy, so the difference is unlikely to change the answer for an ordinary scoring model. The near-identity supports cross-border interoperability of the core concept. The matrix records that reading as an interpretation, which is what it is: identical definitions do not make the obligations attached to them equivalent.

### UNESCO Recommendation on the Ethics of AI (guidance)

The UNESCO Recommendation is non-binding. The library records its adoption by UNESCO's 193 Member States in November 2021 ([[src:unesco-ai-ethics-recommendation|Adoption]]); its content has not been reviewed here. Its importance for comparison is breadth of endorsement, not enforceability.

### Council of Europe Framework Convention (law for its parties, status unknown here)

The Council of Europe Framework Convention on Artificial Intelligence and Human Rights, Democracy and the Rule of Law (CETS No. 225) is a treaty. A treaty is law for the States and organisations that ratify it, from its entry into force for them. Its signature, ratification and entry-into-force status is **not yet verified in the library**: coe.int refused access on 1 and 17 November 2026 and again on 10 December 2026, when both a script and a browser session were blocked. This lesson therefore does not say who has signed or ratified it, whether it is in force, or what it requires. Do not fill the gap from a news report. Read the convention and the Treaty Office chart yourself, then record a manual check on the library record.

## 5. Patterns to carry into Lessons 2 and 3

The following axes are analytical framing, which is **interpretation**: they organise the comparison, they are not legal categories.

| Axis | One end | The other end | Where to look |
|---|---|---|---|
| Scope | Horizontal statute for AI systems (EU) | Sector and decision rules that apply whatever the technique (US credit law) | Trigger question |
| Method | Rules with listed triggers and duties (EU, Colorado) | Principles applied by existing regulators (UK) | Duty question |
| Timing of control | Before the market (EU conformity and registration) | After the decision (adverse-action reasons, objection rights) | Duty and right questions |
| Centre of gravity | Statute | Executive policy and agency practice (US federal) | Nature question |
| Level | One legislature (EU, UK, Türkiye) | Federal and state layers in tension (US) | Enforcement and nature questions |

**Outside this week's four.** The library also holds records for Korea's AI Basic Act and its Enforcement Decree and for China's measures on labelling AI-generated content. All three are **not yet verified in the library**, so they are named here only as comparators to look up, not compared.

Two cautions. First, the axes are not rankings. Second, every jurisdiction sits at more than one point: the EU also has after-the-decision rights (GDPR Art. 22, AI Act Art. 86), and the US also has before-the-market rules in some states.

## Policy debates to keep in view

- **Convergence on words, divergence on duties.** The OECD and EU definitions are nearly identical, yet the obligations attached to them differ sharply between jurisdictions. Is definitional convergence a real step towards interoperability, or a surface agreement that hides the hard choices?
- **The benchmark problem.** Comparing everyone with the EU rewards jurisdictions for looking like the EU. Take the strongest version of the opposite view: rules on decisions (reasons for adverse action, objection rights) may protect a credit applicant better than rules on systems, because they bite whatever the technique. What would a comparison built on that view emphasise?
- **Hard law above the State.** A treaty can bind where national politics will not legislate. It can also bind only those who choose to join, and only as far as they implement it. What does a framework convention add to the OECD and UNESCO instruments, and what can it not add?

## Summary

Compare functionally: fix one system and one decision, then ask about trigger, duty holder, duty, right, enforcement and time in every jurisdiction. Label every instrument as law, proposal, guidance or interpretation, and state its status on a date. Absence is a claim about a search, and a failed fetch is a gap, not a result. The EU is a useful benchmark because its provisions are verified and explicit: an AI-system definition (Art. 3(1)), an output route (Art. 2(1)(c)), listed use cases (Art. 6(2), Annex III point 5(b)) with no derogation for profiling (Art. 6(3)), deployer duties (Art. 26(1)), an explanation right (Art. 86(1)), a fine ceiling (Art. 99(3)) and dates (Art. 113 as amended). Underneath sits the GDPR's Art. 22(1). The OECD and UNESCO instruments are non-binding; the Council of Europe convention is a treaty whose status this library could not verify.
