---
slug: w7-l3-governance-simulation
week: 7
order: 3
title: "A week of governance at Quillmere: a simulation with injects"
track: t5-compliance
competencies: [OPERATIONAL_COMPLIANCE, LEGAL_ANALYSIS, GOVERNANCE_DESIGN]
estimatedMinutes: 180
prerequisites:
  - "Week 6, Lesson 4 (monitoring, serious incidents, deployer duties, communication plans, deactivation)."
  - "Lessons 7.1 (FRIA and DPIA) and 7.2 (audit, evidence, what authorities may demand)."
objectives:
  - "Handle five governance events in sequence under time pressure, naming for each the legal hook, the clock, who decides and what is recorded."
  - "Recognise when one event changes the analysis of another: an awareness date, a log about to be deleted, a misuse that alters the risk picture."
  - "Answer an applicant who asks for an explanation and a human review, distinguishing GDPR Arts. 12, 15 and 22, AI Act Art. 86 (general application date 2 August 2026) and Art. 26(11) (Annex III Chapter III date 2 December 2027), subject to the Art. 111(2) transition for pre-existing systems; CCD2 Art. 18(8)-(9) operates through national law."
  - "Write to a deployer that uses the system outside its instructions, to a journalist, and to a market surveillance authority, keeping the facts consistent across all three."
  - "Keep a decision log that would let an auditor or an authority reconstruct what was known, decided and done, and when."
primaryReadings:
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 3(49); Art. 9(2); Art. 13(3)(b); Art. 20(1); Art. 21(1)-(2); Art. 26(1), (5), (11)-(12); Art. 73(2), (6); Art. 74(6), (12); Art. 85; Art. 86(1), (3); Art. 87; Art. 99(5)", note: "Official Journal text: the provisions the five injects engage." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 12(3)-(4); Art. 15(1); Art. 22(1)-(4)", note: "Time limits for answering a data subject, the right of access, and automated decisions." }
  - { sourceId: eu-ccd2-2023-2225, pinpoint: "Art. 18(8)-(9)", note: "The consumer's right to human intervention and explanation in an automated creditworthiness assessment. A directive: it reaches Quillmere through Dutch law, which is not in the library." }
secondaryReadings:
  - { sourceId: cjeu-c-203-22, pinpoint: "GDPR Art. 15(1)(h)", note: "What 'meaningful information about the logic involved' requires." }
  - { sourceId: edpb-wp251-automated-decisions, pinpoint: "Chapter IV", note: "Meaningful human involvement: authority and competence to change the decision." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(39)(a)", note: "Art. 111(2) transition for pre-existing high-risk systems; the adopted cut-off reading is interpretation." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(40)", note: "Chapter III application dates; Art. 86 retains the general application date of 2 August 2026." }
provisions:
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 3(49)", why: "A serious incident includes an incident or malfunctioning that directly or indirectly leads to infringement of Union-law obligations protecting fundamental rights (point (c))." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 72(2)", why: "Post-market monitoring collects and analyses data, including from deployers, to evaluate continuous compliance with Section 2." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 9(2)", why: "Risk management estimates and evaluates risks under conditions of reasonably foreseeable misuse (point (b)) and evaluates risks from post-market monitoring data (point (c))." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 26(5)", why: "Deployers monitor, inform the provider, suspend use where a risk is suspected and report serious incidents first to the provider." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 20(1)", why: "A provider that has reason to consider a system non-conforming immediately corrects, withdraws, disables or recalls it and informs distributors and deployers." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 73(2)", why: "Serious incidents are reported immediately after a causal link or its reasonable likelihood is established, and not later than 15 days after awareness." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 73(6)", why: "No investigation that alters the system in a way that may affect evaluation of the causes before informing the authorities." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 19(1)", why: "Providers keep the logs under their control for at least six months, unless other Union or national law provides otherwise." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 26(1)", why: "Deployers take measures to use high-risk systems in accordance with the instructions for use." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 13(3)(b)", why: "The instructions state the intended purpose and the foreseeable circumstances, including reasonably foreseeable misuse, that may lead to risks to fundamental rights." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 26(11)", why: "Deployers of Annex III systems that make or assist decisions about natural persons inform them that they are subject to the system." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 86(1)", why: "A person subject to a deployer's decision based on an Annex III system's output, with legal or similarly significant adverse effects, may obtain clear and meaningful explanations of the system's role and the main elements of the decision." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 86(3)", why: "Art. 86 applies only to the extent that the right is not otherwise provided for under Union law." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 22(1)", why: "The right not to be subject to a decision based solely on automated processing with legal or similarly significant effects." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 22(3)", why: "Where the contract or consent exception applies: at least the right to obtain human intervention, to express a point of view and to contest the decision." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 15(1)", why: "The right of access, including, for automated decisions under Art. 22, meaningful information about the logic involved and the significance and envisaged consequences (point (h))." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 12(3)", why: "Information on action taken on a request under Arts. 15 to 22 is given without undue delay and within one month, extendable by two further months with reasons." }
  - { sourceId: eu-ccd2-2023-2225, pinpoint: "Art. 18(8)", why: "Where the creditworthiness assessment involves automated processing, Member States ensure a right to human intervention: an explanation, a point of view and a review." }
  - { sourceId: eu-ccd2-2023-2225, pinpoint: "Art. 18(9)", why: "A rejected consumer is informed without delay and, where applicable, of automated processing and of the right to human assessment and to contest." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 87", why: "Directive (EU) 2019/1937 applies to the reporting of infringements of the AI Act and the protection of reporting persons." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 17(1)", why: "The quality management system includes procedures for reporting serious incidents (point (i)) and the handling of communication with authorities, customers and other interested parties (point (j))." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 85", why: "Any natural or legal person with grounds to consider that the Regulation has been infringed may complain to the market surveillance authority." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 74(6)", why: "For high-risk systems used by financial institutions regulated by Union financial services law, the market surveillance authority is the financial supervisor, in so far as the use is directly connected with those services." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 21(1)", why: "On a reasoned request, providers give the information and documentation necessary to demonstrate conformity with Section 2." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 21(2)", why: "On a reasoned request, providers give access to the automatically generated logs under their control." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 26(12)", why: "Deployers cooperate with the relevant competent authorities in any action they take in relation to the system." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 27(3)", why: "The deployer notifies the market surveillance authority of the FRIA's results." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 99(5)", why: "Supplying incorrect, incomplete or misleading information to notified bodies or national competent authorities in reply to a request is subject to fines of up to EUR 7.5 million or 1% of worldwide turnover." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 78", why: "Confidentiality of information authorities obtain (Art. 21(3))." }
socraticQuestions:
  - "Before you start: write down who at Quillmere may suspend QPD Engine, who may speak to the press, and who signs a letter to an authority. If you cannot, what is the first thing your decision log should record?"
  - "On Monday the Model Risk Lead says the R-14 drop is 'probably a mix shift'. What would you need to see before you accepted that, and what do you do with the logs while you wait?"
  - "On Thursday you learn that someone raised R-14 internally on 8 May. Which clock, if any, does that move, and what does it do to what you have already told people?"
  - "Brightcart says 'the AI Act side is yours'. In one sentence each: what is Brightcart's duty, what is Quillmere's, and which of them the contract can change."
  - "The authority asks for logs of decisions from 24 April. On Friday 19 May, which of those logs still exist? Which would still exist on 2 June if you had done nothing on Monday?"
exercises:
  - { id: w7-l3-ex1, title: "The decision log", prompt: "Keep the decision log for the whole simulation in Quillmere Exercise 6 (Cases → fintech credit scoring), saving it after each inject so that each version is kept as a revision. One entry per decision: date and time; what was known, marked established or suspected; the legal hook with its verification status; the clock it starts and its deadline; the decision; who decided, with what authority; what was recorded or preserved; and when it will be reviewed. Write the log before you read Exercise 6's rubric." }
  - { id: w7-l3-ex2, title: "Inject 2: the reply to the applicant", prompt: "Write the reply to the applicant of inject 2 (about 350 words, clear and plain language), and a three-line internal note on the human review you are arranging: who reviews, with what authority and information, and by when. Say in the note which rights you are answering and from which instrument, labelling any reliance on Dutch transposition of CCD2 as not verified in the library. Correct what the website chat told the applicant." }
  - { id: w7-l3-ex3, title: "Inject 3: the notice to Brightcart", prompt: "Write Quillmere's notice to Brightcart (about 400 words): what Quillmere has observed, which uses fall outside the instructions for use and why it matters, what Quillmere requires Brightcart to do and by when, what Quillmere will do itself as provider, and what information it asks for. Add a short internal note on what the misuse changes in Quillmere's own risk management, instructions for use and monitoring." }
  - { id: w7-l3-ex4, title: "Inject 4: the holding statement", prompt: "Write the press holding statement you would propose for 16:00 (no more than 120 words), and an internal note (about 250 words) to the Chief Risk Officer and the Head of Legal on: what the screenshot changes in your incident analysis and decision log; how the employee who raised the concern must be treated; and how the statement stays consistent with what Quillmere tells the authority and the applicant." }
  - { id: w7-l3-ex5, title: "Inject 5: the reply plan to the authority", prompt: "Write a reply plan to the authority's letter: for each of its five requests, what Quillmere holds, who assembles it, what cannot be provided and why, and the date it will be sent. Then draft the covering letter (about 400 words). It must be accurate and complete about what exists and what does not, and it must not argue Quillmere's compliance." }
quizId: w7-l3-quiz
---

## How this simulation works

This is a practical lesson. You run a week of governance events at Quillmere in the order they arrive. You make decisions with incomplete facts, against clocks, and write the documents that go out. The injects are fictional and are in section 7 of the Quillmere scenario (Cases → fintech credit scoring). Read the setting there first, then one inject at a time. Do not read ahead.

This lesson states the law as of 10 December 2026, applied to fictional events in May 2028. By then Chapter III, Sections 1-3 apply to Annex III systems ([[src:eu-ai-omnibus-2026-1744|Art. 1(40)]]), but a later simulation date alone does not resolve the transition for a pre-existing system. Check placement or first-service dates and significant design changes under Art. 111(2) as replaced by [[src:eu-ai-omnibus-2026-1744|Art. 1(39)(a)]]. The owner-adopted reading uses 2 December 2027 as the Annex III cut-off (interpretation, counsel to re-check; Lesson 2.1). For this role-play, analyse the AI Act duties on the assumption that they apply; record that assumption and the evidence needed to confirm it. Provisions cited with a link are **verified** in the library. GDPR Art. 12 and CCD2 Art. 18(8)-(9) were checked against the Official Journal by an agent on 10 December 2026 (counsel to re-check). [[src:eu-ai-act-2024-1689|Art. 78]] requires confidentiality of information obtained in carrying out tasks under the Act; see Lesson 2.1. Directive (EU) 2019/1937 and the Dutch law transposing the Consumer Credit Directive are **not in the library**. They are named, and their content is not stated.

### Running it with Claude

Ask Claude Code to run the simulation (for example, "run the Week 7 simulation, inject 1"). Claude then plays the people in the injects: the Model Risk Lead, the applicant, Brightcart's manager, the reporter, the authority's case officer and Quillmere's executives. Every turn it plays is labelled **"[Role-play: <role>]"**. The rules it follows:

- It releases an inject only when you ask for it, and answers in role only what that person would know.
- It does not tell you the answer in role. It may push back as the person would ("Is that a yes or a no?").
- When you close an inject, Claude steps out of role. It then gives feedback against Exercise 6's rubric, labelled as its view. The feedback is not a grade, and you decide whether to record it as manual feedback.
- Your documents are yours: Claude does not write them for you.

### Running it alone

Set a timer for 30 minutes per inject and write the outputs in the lesson's exercises. Write the decision log in Exercise 6 as you go. The time limit is the point: real events do not wait for a complete analysis.

## 1. The decision log

The log is the spine of the exercise. It is what lets an auditor (Lesson 7.2) or an authority reconstruct what was known, decided and done, and when. *Good practice, not law:* an entry has nine fields.

| Field | Why it matters |
|---|---|
| Date and time | Clocks run from awareness; the log is your evidence of when that was |
| Facts, marked *established* or *suspected* | Statements to outsiders must match the status of the facts |
| Legal hook, with its verification status | So a later reader knows what you relied on and how firm it was |
| Clock and deadline | Several clocks run at once |
| Decision | Including the decision to wait, and until when |
| Who decided, with what authority | You coordinate; others decide (setting) |
| What was recorded or preserved | Evidence destroyed on Monday cannot be produced on Friday |
| Who was told | Consistency across audiences |
| Next review | A decision to wait is only defensible with a date |

The law asks for most of this somewhere. The quality management system must include procedures for "the reporting of a serious incident in accordance with Article 73", for "the handling of communication with national competent authorities, other relevant authorities ... customers or other interested parties", and for record-keeping ([[src:eu-ai-act-2024-1689|Art. 17(1)]], points (i)-(k)). The simulation tests whether those procedures exist in a form that works in a week like this one.

## 2. The clocks

Several clocks may run during the week. Which of them actually start depends on your analysis.

| Clock | Runs from | Limit | Source |
|---|---|---|---|
| Serious-incident report (provider) | Awareness | Immediately after a causal link or its reasonable likelihood is established, and not later than 15 days; 2 days for a widespread infringement | [[src:eu-ai-act-2024-1689|Art. 73(2)]]; Art. 73(3) |
| Deployer's report up the chain | Identification of a serious incident | "immediately", first to the provider | [[src:eu-ai-act-2024-1689|Art. 26(5)]] |
| Answer to a data subject's request | Receipt of the request | "without undue delay and in any event within one month", extendable by two further months with reasons given within the first month | [[src:eu-gdpr-2016-679|Art. 12(3)]] |
| Logs | Their creation | Kept at least six months once the duty applies; Quillmere deletes inputs and outputs after 30 days | [[src:eu-ai-act-2024-1689|Art. 19(1)]] |
| The authority's request | Its letter | Its own deadline (here, ten working days) | The letter |
| The reporter | The email | None in law; a deadline you can decline | none |

Two of these interact in this simulation, and spotting how is part of the exercise.

## 3. The legal toolkit, inject by inject

For each inject, the questions to work through and the provisions in play. The answers are yours to write. Exercise 6's marking guide states the expected analysis, so read it only after you have finished.

### Inject 1: the alert

- Is a 50% fall in one cluster's approval rate an "incident or malfunctioning"? Could it lead "directly or indirectly" to "the infringement of obligations under Union law intended to protect fundamental rights" ([[src:eu-ai-act-2024-1689|Art. 3(49)]], point (c))? What would you need to establish a "causal link ... or the reasonable likelihood of such a link" ([[src:eu-ai-act-2024-1689|Art. 73(2)]])?
- As provider: post-market monitoring exists to evaluate "continuous compliance" ([[src:eu-ai-act-2024-1689|Art. 72(2)]]), and its data feed the risk management system ([[src:eu-ai-act-2024-1689|Art. 9(2)]], point (c)). Does Quillmere have "reason to consider" that the system is not in conformity, which triggers corrective action ([[src:eu-ai-act-2024-1689|Art. 20(1)]])?
- As deployer, for its own lending: does Quillmere have "reason to consider" that use in accordance with the instructions may result in the system presenting a risk, which triggers the duty to suspend ([[src:eu-ai-act-2024-1689|Art. 26(5)]])? A suspension means routing R-14 applications, or all applications, to manual underwriting (Week 6). Does a rollback to 2028.1 count as altering the system before the causes are evaluated ([[src:eu-ai-act-2024-1689|Art. 73(6)]])?
- What must be preserved today, given the 30-day deletion ([[src:eu-ai-act-2024-1689|Art. 19(1)]])?
- Who decides, and by when do you review the "probably a mix shift" hypothesis?

### Inject 2: the applicant

The applicant asks four things: whether a computer decided, for a review by a person, what information was used, and why it went against them. Several instruments answer, with overlaps.

- **GDPR, which applies now.** The decision was an automatic decline. Was it "based solely on automated processing" with "legal effects" or a similarly significant effect ([[src:eu-gdpr-2016-679|Art. 22(1)]])? If an exception applies, the applicant has "at least the right to obtain human intervention on the part of the controller, to express his or her point of view and to contest the decision" ([[src:eu-gdpr-2016-679|Art. 22(3)]]). The right of access includes "the existence of automated decision-making ... and, at least in those cases, meaningful information about the logic involved, as well as the significance and the envisaged consequences" ([[src:eu-gdpr-2016-679|Art. 15(1)]], point (h)). The Court has held that this means explaining the procedure and principles actually applied to reach the result ([[src:cjeu-c-203-22|GDPR Art. 15(1)(h)]]). Human involvement must come from "someone who has the authority and competence to change the decision" ([[src:edpb-wp251-automated-decisions|Chapter IV]]). The controller answers "without undue delay and in any event within one month of receipt of the request" ([[src:eu-gdpr-2016-679|Art. 12(3)]]).
- **AI Act: distinguish the dates and the transition.** Art. 26(11) is a Chapter III duty, with an Annex III application date of 2 December 2027. Art. 86 is in Chapter IX and retains the general application date of 2 August 2026 (Art. 113 as amended by [[src:eu-ai-omnibus-2026-1744|Art. 1(40)]]). For a pre-existing high-risk system, assess Art. 111(2) as replaced by [[src:eu-ai-omnibus-2026-1744|Art. 1(39)(a)]] before concluding that either duty applies; use the labelled interpretation and role-play assumption above. On that assumption, Quillmere, as deployer, should already have told the applicant they were subject to the system ([[src:eu-ai-act-2024-1689|Art. 26(11)]]). A person subject to a deployer's decision based on an Annex III system's output, with legal or similarly significant adverse effects, "shall have the right to obtain from the deployer clear and meaningful explanations of the role of the AI system in the decision-making procedure and the main elements of the decision taken" ([[src:eu-ai-act-2024-1689|Art. 86(1)]]). That right applies "only to the extent that the right referred to in paragraph 1 is not otherwise provided for under Union law" ([[src:eu-ai-act-2024-1689|Art. 86(3)]]). How Art. 86 relates to GDPR Art. 15(1)(h) is a question to argue and label as interpretation.
- **Consumer credit law, through Dutch transposition.** Where the creditworthiness assessment "involves the use of automated processing of personal data", the directive requires a right to "request and obtain from the creditor a clear and comprehensible explanation", to "express the consumer's own point of view" and to "request a review" ([[src:eu-ccd2-2023-2225|Art. 18(8)]]). A rejected consumer is to be informed "without delay" and, where applicable, of automated processing and of "the right to human assessment and the procedure for contesting the decision" ([[src:eu-ccd2-2023-2225|Art. 18(9)]]). These rights reach Quillmere through Dutch law, which is not in the library. Name it, and do not state its content.
- What do you do about the website chat, which told the applicant the decision "cannot be changed"?

### Inject 3: the partner

- Brightcart is a deployer and must "take appropriate technical and organisational measures to ensure they use such systems in accordance with the instructions for use" ([[src:eu-ai-act-2024-1689|Art. 26(1)]]). Which of its two practices (a 25% approval threshold for loyalty members; nightly credit-limit setting for existing customers) is outside the instructions in the setting, and why does the difference matter?
- Quillmere is the provider. Its risk management must consider risks "under conditions of reasonably foreseeable misuse" (Art. 9(2), point (b)). Its instructions must state "any known or foreseeable circumstance ... under conditions of reasonably foreseeable misuse, which may lead to risks to ... fundamental rights" ([[src:eu-ai-act-2024-1689|Art. 13(3)(b)]]). Was this misuse foreseeable? What changes in the instructions, the monitoring and the contract?
- "The AI Act side is yours." Which of Brightcart's duties (Art. 26, and its own FRIA under Art. 27, Lesson 7.1) can a contract move to Quillmere? *Interpretation:* duties the Regulation places on a deployer stay with the deployer, whatever the contract says about cost and cooperation.

### Inject 4: the reporter

- The screenshot says the concern was raised on Monday 8 May. If Quillmere was aware of the R-14 drop then, what is the awareness date for any Art. 73 period, and what does your log now need to say?
- The person who shared the message may be reporting a possible infringement. "Directive (EU) 2019/1937 shall apply to the reporting of infringements of this Regulation and the protection of persons reporting such infringements" ([[src:eu-ai-act-2024-1689|Art. 87]]). The directive is not in the library, so do not state its content. Ask what a governance function must not do, and who should advise on it.
- A holding statement has no legal hook of its own. It must not contradict what Quillmere tells the authority or the applicant, and must not state as established what your log records as suspected. What can be said truthfully at 16:00?

### Inject 5: the authority

- Who sent it? For high-risk systems used by financial institutions regulated by Union financial services law, the market surveillance authority is the financial supervisor, "in so far as the placing on the market, putting into service, or the use of the AI system is in direct connection with the provision of those financial services" ([[src:eu-ai-act-2024-1689|Art. 74(6)]]). Quillmere's licence status, still open in the file, decides which authority this is.
- The complaint: "any natural or legal person having grounds to consider that there has been an infringement of the provisions of this Regulation may submit complaints to the relevant market surveillance authority" ([[src:eu-ai-act-2024-1689|Art. 85]]).
- The requests. As provider, on a reasoned request, Quillmere gives "all the information and documentation necessary to demonstrate the conformity of the high-risk AI system with the requirements set out in Section 2" ([[src:eu-ai-act-2024-1689|Art. 21(1)]]) and access to the logs it controls ([[src:eu-ai-act-2024-1689|Art. 21(2)]]). As deployer it "shall cooperate" ([[src:eu-ai-act-2024-1689|Art. 26(12)]]). The FRIA's results should already have been notified ([[src:eu-ai-act-2024-1689|Art. 27(3)]]). Which of the five items exist? Which exist only in part?
- Accuracy is not optional: "the supply of incorrect, incomplete or misleading information to notified bodies or national competent authorities in reply to a request" is subject to fines of up to EUR 7.5 million or 1% of worldwide turnover ([[src:eu-ai-act-2024-1689|Art. 99(5)]]). How do you say that a log no longer exists, or that the FRIA was never notified?
- The information the authority obtains is protected under [[src:eu-ai-act-2024-1689|Art. 78]] (Art. 21(3)); see Lesson 2.1 for the confidentiality obligations.

## 4. After the week: the debrief

When the five injects are done, step back. *Good practice, not law:* a debrief answers five questions, and the answers go into Exercise 6.

1. **What did you know, and when?** Rebuild the timeline from your log, not from memory.
2. **Which decision would you change, and why?** Time pressure changes answers. Say whether the change was defensible.
3. **Where did one inject change another?** The screenshot and the awareness date. The authority's request and the logs you did or did not preserve. The partner's misuse and the R-14 analysis.
4. **Which control failed first?** Compare it with the control you predicted would fail first in Week 6's reflection.
5. **What goes back into the governance system?** Updates to the risk register, the FRIA (Art. 27(2)), the DPIA (GDPR Art. 35(11)), the instructions for use, the partner contracts, the retention settings and the escalation matrix.

## Policy debates to keep in view

- **Speed against accuracy.** The law wants early reports and accurate ones (Art. 73(2), (5); Art. 99(5)). At three days, a report built on suspected facts can mislead. At fifteen, it can come too late for the people affected. Which error is worse for an authority, and for applicants?
- **Explanation rights in layers.** GDPR Arts. 15 and 22, AI Act Art. 86 and the credit directive's Art. 18(8) all speak to the same applicant. Is the overlap a guarantee or a muddle? Present the strongest case for Art. 86(3)'s subsidiarity rule, and the strongest case against it.
- **Internal dissent.** An organisation that punishes internal warnings learns about its incidents from the press. What would a governance design that rewards early warnings look like, and what would it cost?

## Summary

A governance week tests whether procedures exist in a form that works under time pressure. The decision log records what was known (established or suspected), the legal hook, the clock, the decision, who decided, what was preserved and who was told. For a drift alert, the questions are whether there is a serious incident under Art. 3(49)(c) and a causal link (Art. 73(2)); corrective action as provider (Art. 20(1)); suspension as deployer (Art. 26(5)); the bar on altering the system before informing the authority (Art. 73(6)); and preserving logs that would otherwise be deleted (Art. 19(1)). An applicant's request engages GDPR Arts. 22(1), 22(3) and 15(1)(h) (with C-203/22), answered within one month (Art. 12(3)). It also engages AI Act Arts. 26(11) and 86(1), subject to Art. 86(3), and the credit directive's Art. 18(8)-(9) through national law. A deployer using the system outside its instructions breaches its own duty (Art. 26(1)). The provider revisits reasonably foreseeable misuse (Arts. 9(2)(b), 13(3)(b)). A whistleblower is protected under the regime Art. 87 applies. An authority acting on a complaint (Art. 85) is identified through Art. 74(6). It receives documentation and logs (Arts. 21(1)-(2), 26(12)) and must receive accurate and complete information (Art. 99(5)).
