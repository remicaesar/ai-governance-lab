---
slug: w7-l4-checkpoint
week: 7
order: 4
title: "Checkpoint: cumulative review of Weeks 1-6"
track: t5-compliance
competencies: [LEGAL_ANALYSIS, OPERATIONAL_COMPLIANCE, GOVERNANCE_DESIGN, TECHNICAL_UNDERSTANDING, POLICY_ANALYSIS, RESEARCH_METHODOLOGY]
estimatedMinutes: 75
prerequisites:
  - "Weeks 1-6, and the lesson quizzes you have already attempted."
objectives:
  - "Retrieve from memory, without notes, the rules and methods of Weeks 1-6 that later work depends on, and find which of them you no longer hold."
  - "Use your own record (the journal export's missed questions and assessed competencies) to decide what to revise before and after the checkpoint."
  - "Keep an error log that separates a factual error (wrong provision, wrong date) from a defensible interpretation and from a reasoning error."
primaryReadings:
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 6(3); Art. 9(5); Art. 10(2); Art. 25(1); Art. 40(1); Art. 73(5); Art. 74(6); Art. 85", note: "Official Journal text: the provisions the checkpoint returns to." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(40)", note: "The application dates in Art. 113 as amended." }
secondaryReadings:
  - { sourceId: eu-ai-act-consolidated, pinpoint: "Art. 113", note: "A documentation tool without legal effect, used to read amended provisions in one place." }
  - { sourceId: tr-law-6698, pinpoint: "Art. 11(1)(g)", note: "Türkiye's right to object to an adverse result of exclusively automated analysis (Week 3)." }
  - { sourceId: nist-ai-rmf-1-0, pinpoint: "Part 2 §6", note: "AI RMF Profiles (Week 5)." }
  - { sourceId: kleinberg-2016-tradeoffs, pinpoint: "Abstract", note: "The fairness impossibility result (Week 1)." }
provisions:
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 6(3)", why: "The Art. 6(3) derogation, and the rule that an Annex III system that performs profiling of natural persons is always high-risk (Week 2)." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 25(1)", why: "The three circumstances in which a distributor, importer, deployer or other third party becomes the provider (Week 2)." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(40)", why: "Chapter III, Sections 1-3 apply to Annex III systems from 2 December 2027 and to Annex I systems from 2 August 2028 (Weeks 1, 2 and 6)." }
  - { sourceId: tr-law-6698, pinpoint: "Art. 11(1)(g)", why: "The data subject's right to object to an adverse result arising exclusively from automated analysis (Week 3)." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 74(6)", why: "For financial institutions regulated by Union financial services law, the financial supervisor is the market surveillance authority for directly connected uses (the enforcement architecture of the Week 4 outline)." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 85", why: "Any person with grounds to consider that the Regulation has been infringed may complain to the market surveillance authority." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 22(1)", why: "The GDPR's rule on solely automated decisions, which applies now (Weeks 1, 3 and 6)." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 40(1)", why: "Conformity with harmonised standards whose references are published creates a presumption of conformity with Section 2, to the extent the standards cover it (Week 5)." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 9(5)", why: "Residual risk must be judged to be acceptable (Weeks 5 and 6)." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 17(1)", why: "The accountability framework (point (m)) names who makes that judgement (Week 6)." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 73(5)", why: "An incomplete initial serious-incident report may be followed by a complete one (Week 6)." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 10(2)", why: "Data governance includes examination in view of possible biases and measures to detect, prevent and mitigate them (Weeks 1 and 6)." }
  - { sourceId: eu-ai-act-consolidated, pinpoint: "Art. 113", why: "The consolidated text shows Art. 113 as amended; it is a documentation tool without legal effect, so the amending act is cited (research method, Weeks 1-3)." }
socraticQuestions:
  - "Before you open anything: write from memory the application dates of the AI Act that matter to QPD Engine, and the provision that sets each. Then check them."
  - "Which of your answers in Weeks 1-6 would you now change, and is that because the law changed, because you learned more, or because you were wrong?"
  - "Pick the competency the journal export shows as your weakest. Name one question you missed in it and say why you missed it: a fact, a reading, or a step of reasoning."
  - "When you are unsure whether a provision is verified in the library, what do you do before you rely on it in written work?"
exercises:
  - { id: w7-l4-ex1, title: "Before the checkpoint: your own review list", prompt: "Run `npm run journal:export` (or ask Claude Code to) and read the generated journal. Copy into this answer every lesson marked BELOW PASS MARK, every 'missed:' line, and every assessed competency below 70%. For each missed question, write the answer from memory first, then check it in the lesson and note whether your error was a fact, a reading of the text or a step of reasoning. Re-attempt the lesson quizzes for your two weakest competencies before you take the checkpoint." }
  - { id: w7-l4-ex2, title: "After the checkpoint: the error log", prompt: "For each checkpoint question you missed, record: the week it comes from; the provision or source; what you answered and why; the correct answer and why; and whether the error was factual, interpretive or in reasoning. Set yourself a date about a week from now to re-attempt the checkpoint and the lesson quizzes behind your misses, and record the date here." }
  - { id: w7-l4-ex3, title: "Explain it to a colleague", prompt: "Choose the three checkpoint items you found hardest. For each, write a 150-word explanation for a colleague who did not take the course: the rule, the source with its pinpoint and its verification status in the library, and one example from the Quillmere case. Do not use the quiz's wording." }
quizId: w7-l4-quiz
---

## Why a checkpoint now

Week 7 asks you to use, under time pressure, everything Weeks 1 to 6 taught. Before the simulation is the right time to find out which of it you still hold. The checkpoint is a fixed set of fifteen questions, drawn from every written week and mixing topics on purpose. It tests retrieval: answer from memory first, then check. Interleaving and retrieval practice are broad findings of the learning-science literature. The library does not hold a source for them, so treat that as the course's working assumption, not a cited claim.

This lesson states the law as of 10 December 2026. Every provision the checkpoint cites is **verified** in the library. Week 4's lessons were being written when this checkpoint was set, so it reaches Week 4's topics (the enforcement architecture) only through verified provisions of the AI Act, not through Week 4's own text.

## 1. Weight the review to your own record

The checkpoint is the same for every learner. Your review should not be. The app does not yet schedule spaced re-attempts of missed questions: that is a planned feature (`docs/ROADMAP.md`). Until then, weight the review yourself:

1. **Export your record.** `npm run journal:export` writes the journal. For each lesson it shows your latest quiz score and marks those **below the pass mark**. It lists the questions you missed, as "missed:" lines, and shows your **assessed** competencies. Assessed competency uses only the latest attempt of each quiz, so a retake replaces the earlier evidence rather than adding to it. Competencies below 70% are the ones the app treats as needing revision.
2. **Revise in order of weakness.** Start with the competencies below 70%, then the lessons below the pass mark, then individual missed questions (Exercise 1).
3. **Take the checkpoint without notes.** Then read every explanation, including those for questions you got right by luck.
4. **Log the errors** (Exercise 2). Separate three kinds: a **factual error** (wrong provision, wrong date), a **defensible interpretation** that differs from the expected answer (argue it in the log), and a **reasoning error** (right facts, wrong step).
5. **Come back in about a week** and re-attempt, on a date you set and record.

## 2. What the checkpoint covers

| Item | Week | Competency | Source |
|---|---|---|---|
| 1 | 1 | Technical understanding | Kleinberg et al., fairness conditions ([[src:kleinberg-2016-tradeoffs|Abstract]]) |
| 2 | 2 | Legal analysis | Art. 6(3), profiling ([[src:eu-ai-act-2024-1689|Art. 6(3)]]) |
| 3 | 2 | Legal analysis | Art. 25(1), becoming the provider ([[src:eu-ai-act-2024-1689|Art. 25(1)]]) |
| 4 | 1, 2, 6 | Operational compliance | Application dates ([[src:eu-ai-omnibus-2026-1744|Art. 1(40)]]) |
| 5 | 3 | Legal analysis | Law No. 6698 ([[src:tr-law-6698|Art. 11(1)(g)]]) |
| 6 | 3 | Research methodology | Stating the status of an unverified foreign rule |
| 7 | 4 (outline) | Operational compliance | Which authority ([[src:eu-ai-act-2024-1689|Art. 74(6)]]) |
| 8 | 4 (outline) | Policy analysis | The deferral as an instrument choice, against [[src:eu-gdpr-2016-679|Art. 22(1)]] |
| 9 | 4 (outline) | Policy analysis | Law and argument about complaints ([[src:eu-ai-act-2024-1689|Art. 85]]) |
| 10 | 5 | Governance design | AI RMF Profiles ([[src:nist-ai-rmf-1-0|Part 2 §6]]) |
| 11 | 5 | Legal analysis | Presumption of conformity ([[src:eu-ai-act-2024-1689|Art. 40(1)]]) |
| 12 | 6 | Operational compliance | Incomplete initial reports ([[src:eu-ai-act-2024-1689|Art. 73(5)]]) |
| 13 | 5, 6 | Governance design | Accepting residual risk ([[src:eu-ai-act-2024-1689|Art. 9(5)]]; [[src:eu-ai-act-2024-1689|Art. 17(1)]]) |
| 14 | 1, 6 | Technical understanding | Proxies and bias examination ([[src:eu-ai-act-2024-1689|Art. 10(2)]]) |
| 15 | 1-3 | Research methodology | Citing amended law ([[src:eu-ai-act-consolidated|Art. 113]]) |

Items 6 and 15 test method rather than rules: what you may say about a source given its status in the library, and which text you cite for amended law. They carry the project's verification rule into every later week.

## 3. After the checkpoint

A score is evidence about retrieval on one day, not a verdict. The record keeps your latest attempt per quiz, so a later retake replaces this one in your assessed competencies. Your self-ratings are kept separately and never merged with the assessed scores. If the checkpoint shows a competency well below the rest, say so in your study-session journal entry. The weekly progress review can then plan around it.

## Summary

The checkpoint is fifteen fixed, interleaved questions across Weeks 1-6, every one tied to a verified source or to the project's source method. Weight your review to your own record before and after it: the journal export lists lessons below the pass mark, missed questions and assessed competencies (latest attempt per quiz; below 70% means revise). Take it from memory, log each error as factual, interpretive or in reasoning, and re-attempt in about a week. The app does not yet schedule spaced revision for you (planned in `docs/ROADMAP.md`).
