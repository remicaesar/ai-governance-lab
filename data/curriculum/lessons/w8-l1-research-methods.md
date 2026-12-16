---
slug: w8-l1-research-methods
week: 8
order: 1
title: "Research methods for AI law and policy: choosing a method that fits the question"
track: t7-specialization
competencies: [RESEARCH_METHODOLOGY, LEGAL_ANALYSIS, POLICY_ANALYSIS, TECHNICAL_UNDERSTANDING]
estimatedMinutes: 120
prerequisites:
  - "Weeks 1-7, and in particular Week 2, Lesson 3 (the Art. 6(3) derogation) and Week 3, Lesson 1 (the six comparative questions)."
  - "A candidate capstone topic, chosen provisionally from the Week 8 list or your own."
objectives:
  - "Distinguish six methods (doctrinal, comparative functional, socio-legal and empirical, law and economics and regulatory impact analysis, normative, computational) by the question each answers, the evidence it uses and what would show its conclusion to be wrong."
  - "Match a research question to a method, say what that method cannot establish, and decide when a second method is needed."
  - "Apply the rules of inference to an empirical claim about AI regulation, separating description from causal attribution."
  - "Read the Commission's 2021 impact assessment of the AI Act as a worked regulatory-design analysis (baseline, options, criteria, preferred option) and say what an independent researcher would test."
  - "Use the AI Act's evaluation-and-review clause (Art. 112) to find the research questions the Union legislator will have to answer, and the evidence each needs."
primaryReadings:
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 6(3)-(4); Art. 80; Art. 99(3); Art. 112(1)-(13)", note: "Official Journal text, verified in the library (Art. 112 by an agent check on 10 December 2026, counsel to re-check; unchanged by Regulation (EU) 2026/1744). Art. 6(3) is your doctrinal example; Art. 112 is the legislator's own research agenda." }
  - { sourceId: epstein-king-2002-rules-of-inference, pinpoint: "Abstract", note: "The rules of inference adapted to legal scholarship. Verified for its identification and abstract only: read the article itself before you rely on any rule it states." }
  - { sourceId: michaels-2006-functional-method, pinpoint: "Abstract", note: "What the functional method of comparative law can and cannot do. Verified for its identification and abstract only." }
  - { sourceId: ec-ai-act-impact-assessment-2021, pinpoint: "Options, criteria and preferred option", note: "Part 1 of SWD(2021) 84: baseline, five options, four criteria, preferred option 3+. Verified for those points only; no cost figure in it is relied on." }
secondaryReadings:
  - { sourceId: schrepel-2021-computational-antitrust, pinpoint: "Abstract", note: "Computational antitrust as a research programme (your specialisation track). Verified for its identification and abstract only." }
  - { sourceId: kleinberg-2016-tradeoffs, pinpoint: "Abstract", note: "A mathematical result that forces a normative choice (Week 1, Lesson 2)." }
  - { sourceId: hutchinson-duncan-2012-doctrinal, pinpoint: "Metadata", note: "On doctrinal method. UNVERIFIED: both fetches were blocked on 10 December 2026 and its metadata are unconfirmed; check it by hand before you cite it." }
  - { sourceId: cjeu-c-634-21, pinpoint: "GDPR Art. 22(1)", note: "The operative part, for the empirical exercise on credit scoring." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(40)", note: "The amended application dates: the Annex III rules apply from 2 December 2027." }
provisions:
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 6(3)", why: "The doctrinal example: an Annex III system is not high-risk if it poses no significant risk and meets one of four conditions, but always is where it profiles natural persons." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 6(4)", why: "A provider relying on Art. 6(3) documents its assessment before placing on the market and registers under Art. 49(2): the data an empirical study of self-assessment would need." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 80(1)", why: "Market surveillance evaluation of systems classified as non-high-risk under Art. 6(3): the institutional check a regulatory-design study would test." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 80(7)", why: "Fines for misclassification 'in order to circumvent' Chapter III, Section 2: the deterrence variable in a law-and-economics study." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 99(3)", why: "The top fine tier, for Art. 5: up to EUR 35 000 000 or 7 % of worldwide annual turnover, whichever is higher." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 112(1)", why: "An annual assessment of the need to amend the Annex III list and the Art. 5 prohibitions." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 112(2)", why: "By 2 August 2028 and every four years: Annex III headings, the Art. 50 list and the effectiveness of supervision and governance." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 112(3)", why: "By 2 August 2029 and every four years: a public evaluation of the Regulation, including the structure of enforcement and a possible Union agency." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 112(4)", why: "What the reports must examine: authorities' resources, penalties applied, harmonised standards, and market entry including SMEs." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 112(11)", why: "The AI Office is to develop 'an objective and participative methodology for the evaluation of risk levels'." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 4(4)", why: "The definition of profiling that AI Act Art. 3(52) adopts: what the Art. 6(3) profiling exception brings in from the GDPR." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 22(1)", why: "The comparative example: the right not to be subject to a decision based solely on automated processing." }
  - { sourceId: tr-law-6698, pinpoint: "Art. 11(1)(g)", why: "The Turkish comparator: a right to object to a result against the person from exclusively automated analysis." }
  - { sourceId: cjeu-c-634-21, pinpoint: "GDPR Art. 22(1)", why: "A credit score drawn on strongly by a lender is itself an automated decision: the event an empirical study would try to trace." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(40)", why: "Annex III rules apply from 2 December 2027: a study of their effects cannot observe them before then." }
  - { sourceId: tr-law-4054, pinpoint: "Art. 4", why: "Not yet verified in this library (agent reading awaiting the owner's sign-off): the Turkish prohibition of anticompetitive agreements, which an algorithmic-collusion study would need. Do not state its content until you have read and recorded it.", unverifiedShown: true }
socraticQuestions:
  - "Before reading on: write your provisional capstone question in one sentence. Is it a question about what the law is, what it does, what it should be, how it compares, what it costs, or what patterns its text shows? Could it be more than one?"
  - "A colleague writes: 'Since the AI Act, lenders have stopped relying on automated declines.' What would you need to see before you believed that sentence, and what else could explain the same observation?"
  - "The Commission compared five options and preferred one. Who chose the criteria, and what would an option look like that scores well on criteria the Commission did not use?"
  - "Doctrinal analysis tells you that Art. 6(3) can never exempt a profiling system. Does it tell you whether the derogation works? What kind of evidence would?"
  - "Kleinberg and colleagues prove that some fairness conditions cannot all hold at once. Does the theorem tell a legislator which one to require? If not, what does?"
exercises:
  - { id: w8-l1-ex1, title: "One question, six methods", prompt: "Take your provisional capstone question. Rewrite it six times, once for each method in this lesson, so that each version is answerable by that method alone (for example, for Art. 6(3): 'What does Art. 6(3) require?' (doctrinal); 'Do providers who self-exempt under Art. 6(3) differ from those who do not?' (empirical)). For each version, state in two lines the evidence you would need, where in the library or outside it that evidence is, and one finding that would show your answer wrong. Then choose the version, or the combination of two, you will pursue, and justify the choice in 200 words against the strongest alternative." }
  - { id: w8-l1-ex2, title: "Reading an impact assessment as a researcher", prompt: "Read sections 5, 7.1 and 8 of Part 1 of the Commission's impact assessment of the AI Act (SWD(2021) 84). In about 600 words: (a) state the baseline and the five options in your own words; (b) identify one assumption on which the choice of option 3+ depends and say what evidence, available now or after the Art. 112 reports, would test it; (c) say what changed between the preferred option and the Regulation as amended in 2026 (use only verified provisions, for example Art. 6(3) and 2026/1744 Art. 1(40)); and (d) name one criterion the Commission did not use that a different discipline would insist on. Label every claim about the document's reasoning as your reading of it, and do not cite any figure from the document: the library has not verified them." }
  - { id: w8-l1-ex3, title: "Art. 112 as a research agenda", prompt: "Draft a one-page research plan that would help the Commission meet one duty in Art. 112 (choose among paragraphs 2, 3, 4 and 11). State the duty with its date, the research question it implies, the method you would use, the data you would need and who holds them (Art. 112(8) gives the Commission a right to information that a private researcher does not have), the main threat to a valid inference, and what a negative finding would mean. Mark every interpretation of Art. 112 as interpretation." }
quizId: w8-l1-quiz
---

## Why method comes first

Week 8 is the capstone. You will frame a question, map the literature, write a working paper or policy brief of 4,000 to 6,000 words, have it reviewed, and defend it. This lesson comes first because the most common failure of a capstone is not bad writing or missing sources: it is a mismatch between the question and the method. A paper asks whether the AI Act *works* and answers with a close reading of what it *says*. Another asks what Art. 6(3) *means* and answers with interviews. Each answers a question it did not ask.

You are legally trained, so doctrinal method is your home ground; this lesson does not teach you to read a statute. It sets doctrinal analysis beside five other methods, so that you can say which one your question needs, what it cannot show, and when you need two.

Everything below is stated as of 10 December 2026. The provisions used as examples are verified in the library. AI Act Art. 112 (evaluation and review) was read verbatim in the Official Journal and the consolidated text by an agent on 10 December 2026 and recorded as verified, counsel to re-check; Regulation (EU) 2026/1744 does not amend it. GDPR Art. 4(4), the definition of profiling, was verified the same way that day (counsel to re-check). The methods literature cited here is verified for identification and abstract only: the library records what each work *says it does*, not the detail of its argument, so read a work before you rely on more than its abstract. One reading on doctrinal method, Hutchinson and Duncan's article in the Deakin Law Review, is **not yet verified in the library**: both copies the agent tried were blocked on 10 December 2026, and even its metadata are unconfirmed. It is listed because a failed fetch is a fact worth recording, not because it can be cited.

## 1. Six methods, six kinds of claim

A research method is defined less by its tools than by the kind of claim it can support. The table is this lab's teaching map, which is **interpretation**: methodologists draw the lines differently, and most good papers combine two methods.

| Method | The question it answers | Evidence | A typical claim | What would show it wrong |
|---|---|---|---|---|
| Doctrinal | What is the law? | Authoritative texts: legislation, case law, travaux, read with the accepted canons of interpretation | "Art. 6(3) cannot exempt a system that profiles natural persons." | A text, judgment or canon you missed or misread |
| Comparative functional | How do legal systems answer the same problem? | Texts and practice of several systems, organised around a shared problem | "The GDPR prohibits, Türkiye lets the person object." | A functional equivalent outside the provisions compared |
| Socio-legal and empirical | What does the law do in the world? | Observation: data, documents, interviews, cases, surveys | "Self-exemptions under Art. 6(3) cluster in sectors with weak supervision." | Better data, a confounder, a measurement error |
| Law and economics; regulatory impact analysis | What are a rule's costs, benefits and incentives, and for whom? | Models, prices, behavioural evidence, cost estimates | "The Art. 80(7) fine deters misclassification only if detection is likely." | A wrong assumption about behaviour or detection |
| Normative | What should the law be? | Arguments from principle and consequence, tested against cases | "Credit scoring should be judged by error-rate balance, not calibration." | A stronger argument, or an unacceptable implication |
| Computational | What patterns appear across many legal texts, decisions or market data? | Machine-readable corpora, simulations, code | "Duties in Chapter III fall mainly on providers, and few on deployers." | A coding or measurement error; an unrepresentative corpus |

Two warnings run through the rest of the lesson. First, a method answers only its own kind of question: a doctrinal finding is not evidence of effect, and an empirical finding is not evidence of what the law requires. Second, the Research Studio's stage guidance tells you to "avoid questions whose answer is a lookup". "When do the Annex III rules apply?" is a lookup: 2 December 2027 ([[src:eu-ai-omnibus-2026-1744|Art. 1(40)]]). "Why did the Union legislator postpone them, and what did the postponement cost?" is a question.

## 2. Doctrinal method: what the law is

Doctrinal research states and systematises the law from authoritative sources and argues for the best reading where the sources leave room. Its discipline is the one you already practise: read the whole provision, its context and its purpose; distinguish the text from commentary; give the date the law is current to; say where your reading is contestable.

**Worked example: Art. 6(3).** The derogation's first subparagraph reads: "By derogation from paragraph 2, an AI system referred to in Annex III shall not be considered to be high-risk where it does not pose a significant risk of harm to the health, safety or fundamental rights of natural persons, including by not materially influencing the outcome of decision making" ([[src:eu-ai-act-2024-1689|Art. 6(3)]]). Four conditions follow, and the third subparagraph closes the door: "Notwithstanding the first subparagraph, an AI system referred to in Annex III shall always be considered to be high-risk where the AI system performs profiling of natural persons." The provider "shall document its assessment before that system is placed on the market or put into service" and is subject to registration ([[src:eu-ai-act-2024-1689|Art. 6(4)]]). A market surveillance authority with "sufficient reason to consider" that a self-exempted system is high-risk "shall carry out an evaluation" ([[src:eu-ai-act-2024-1689|Art. 80(1)]]), and a provider that misclassified "in order to circumvent the application of requirements in Chapter III, Section 2" is subject to fines ([[src:eu-ai-act-2024-1689|Art. 80(7)]]).

A doctrinal paper on Art. 6(3) can establish a great deal: the order of the tests, whether a condition is sufficient without the significant-risk test (a reading Week 2 labelled as debated), what "profiling" brings in from the GDPR (Art. 3(52) adopts its definition: "'profiling' means any form of automated processing of personal data consisting of the use of personal data to evaluate certain personal aspects relating to a natural person" ([[src:eu-gdpr-2016-679|Art. 4(4)]]), which needs no decision and no legal effect), and how Art. 80(7)'s purpose element would be proved. What it cannot establish is whether self-assessment *works*: how many providers self-exempt, whether authorities ever evaluate them, whether the threat of a fine changes behaviour. Those are empirical and economic questions. The capstone topic "Art. 6(3) self-assessment as regulatory design" needs doctrinal analysis to define its object and a second method to answer its question.

**Two doctrinal traps in AI law.** The first is commentary that predates an amendment: much writing on the AI Act describes Art. 113's original dates, which Regulation (EU) 2026/1744 changed. Cite the amended text, and cite a replaced paragraph through the amending provision, as the earlier weeks do. The second is soft law presented as law: Commission guidelines, codes of practice and draft guidance have legal effects only where an instrument gives them one (Art. 80(1) makes the Commission's guidelines part of the evaluation; *interpretation:* that does not make them binding on a court). Label each source by its nature, as the Policy Observatory does: law, proposal, guidance, interpretation.

## 3. Comparative functional method: how systems answer one problem

Week 3 taught a functional comparison: fix one system, one decision and one person, then ask six questions of each jurisdiction (trigger, duty holder, duty, individual right, enforcement, time and status). Michaels's account of the method is a useful corrective to over-confidence in it. On the library's verified record of his abstract, "the functional method" is "a trifold misnomer: There is not one ("the") functional method but many, not all methods so called are functional at all, and some projects claiming adherence to it do not even follow any recognizable method"; and it "is strong as a tool for understanding, comparing, and critiquing different laws, but a weak tool for evaluating and unifying laws" ([[src:michaels-2006-functional-method|Abstract]]).

That last sentence matters for a capstone. Set GDPR Art. 22(1), "the right not to be subject to a decision based solely on automated processing, including profiling, which produces legal effects concerning him or her or similarly significantly affects him or her" ([[src:eu-gdpr-2016-679|Art. 22(1)]]), beside Law No. 6698's right "to object to the occurrence of a result against the person through the analysis of the processed data exclusively by means of automated systems" (unofficial translation of [[src:tr-law-6698|Art. 11(1)(g)]], quoted in Turkish in Week 3). A functional comparison shows a difference in *form*: a qualified prohibition the controller must design around, against a remedy the person must invoke. It does not, on its own, tell you which is *better*. To argue that Türkiye should adopt the EU model, or the reverse, you need a normative criterion (what should an automated-decision rule achieve?) and, ideally, empirical evidence of how each rule operates. The capstone topic "Türkiye's AI bill against Law 6698 Art. 11(1)(g) and the EU model" is comparative in its first half and normative in its second; say so in your method section.

**What comparison adds that doctrine does not.** It exposes the choices a single system hides. The EU triggers on a listed use, the US credit statutes on an adverse action by a creditor, Turkish data protection law on processing; a comparatist sees that each trigger allocates the burden of noticing the AI to a different actor. *Interpretation:* that observation is often the most original contribution a comparative AI paper can make, because the instruments themselves rarely explain their own trigger choice.

## 4. Socio-legal and empirical method: what the law does

Empirical legal research learns about the world from observation. Epstein and King's critique of empirical work in law reviews is blunt: on the abstract recorded in the library, law professors "appear to have been proceeding with little awareness of, much less compliance with, many of the rules of inference", so that "readers learn considerably less accurate information about the empirical world than the studies' stridently stated, but overly confident, conclusions suggest"; the article "adapts the rules of inference used in the natural and social sciences to the special needs, theories, and data in legal scholarship" ([[src:epstein-king-2002-rules-of-inference|Abstract]]). The rules themselves are in the body of the article, which the library has not verified; read it. What follows is standard social-science method, stated as **general knowledge**, not as Epstein and King's text.

**Descriptive and causal inference.** A descriptive claim says what is the case ("most Art. 49(2) registrations claim condition (d)"). A causal claim says what produced it ("the 2026 deletion of the summary of grounds increased self-exemptions"). Causal claims need a counterfactual: what would have happened without the rule? A before-and-after comparison is not a counterfactual if anything else changed at the same time.

**Worked example: credit scoring after C-634/21.** The Court held that the automated establishment of a probability value by a credit information agency is a decision under GDPR Art. 22(1) where a third party "draws strongly" on it ([[src:cjeu-c-634-21|GDPR Art. 22(1)]]). Suppose you want to know whether lenders changed practice afterwards. Ask the four questions of any causal design.

1. **What is the outcome, and can it be measured?** "Reliance on scores" is not observable; the share of applications decided without human review, or the rate of human overrides, might be, if lenders disclose it. Measurement validity is usually the weakest link in empirical AI-law work.
2. **What else changed?** The Consumer Credit Directive's new rules, supervisory guidance, interest-rate movements, and lenders' own model upgrades all moved in the same period. Each is a rival explanation.
3. **Who is in the sample, and why?** Lenders that publish their decision processes are not a random sample of lenders. Neither are the decisions that reach a court or a data protection authority.
4. **What would a null result mean?** No change in practice could mean the judgment had no effect, that lenders already complied, or that the measure cannot detect the change.

The same discipline applies to the AI Act itself, with a further constraint: the Annex III rules apply only from 2 December 2027 ([[src:eu-ai-omnibus-2026-1744|Art. 1(40)]]), so a paper written today can study anticipation, compliance preparation and the debate, not the rules' effects. Say that in the paper; it is a limitation, not a weakness.

**Qualitative methods count.** Interviews with compliance officers, documentary analysis of published Art. 6(4) assessments if any are released, and case studies of single authorities are empirical methods with their own standards (sampling, coding, saturation, reflexivity). They are well suited to a 6,000-word capstone; a regression on data you do not have is not.

## 5. Law and economics and regulatory impact analysis: costs, incentives and options

Economic analysis asks how a rule changes behaviour and who bears its costs and benefits. Regulatory impact analysis applies that question to a choice among policy options. The best worked example in the library is the Commission's own impact assessment of the AI Act ([[src:ec-ai-act-impact-assessment-2021|Commission impact assessment]]), dated 21 April 2021 (SWD(2021) 84 final). Its structure is the standard one.

- **Baseline.** Under the baseline "there would be no specific legislation at European level comprehensively addressing the issues related to AI".
- **Options.** Option 1, "EU legislative instrument setting up a voluntary labelling scheme"; Option 2, "A sectoral, ‘ad-hoc’ approach"; Option 3, a "Horizontal EU legislative instrument establishing mandatory requirements for high-risk AI applications"; Option 3+, the same plus "co-regulation through codes of conduct for non-high risk applications"; Option 4, mandatory requirements "for all AI applications, irrespective of the risk they pose".
- **Criteria.** Effectiveness in achieving the specific objectives; efficiency, defined as the "cost-benefit ratio of each policy options in achieving the specific objectives"; coherence with other policy objectives and initiatives; and proportionality.
- **Preferred option.** In its words, "the preferred option is option 3+, a regulatory framework for high-risk AI applications with the possibility for all non-high-risk AI applications to follow a code of conduct."

The library verified those points and nothing else in the document: none of its cost figures is relied on here. Read it as a researcher, not as an authority.

- **An impact assessment argues for a choice.** It is written by the institution proposing the measure. *Interpretation:* that does not make it wrong, but it makes it a source to test rather than to cite as a finding. Ask which options were discarded early, which criteria were weighted, and whether the comparison is ordinal (better or worse than the baseline) or quantified.
- **The design has moved.** The 2026 amendments postponed the Annex III dates ([[src:eu-ai-omnibus-2026-1744|Art. 1(40)]]) and lightened the Art. 49(2) registration of self-exempted systems (Week 2). A capstone can ask whether the assumptions behind option 3+ held up, using the record of what the legislator later changed.
- **Incentives in the text.** Economic analysis reads penalties as prices discounted by the probability of detection. The top fine tier, for Art. 5, is "up to EUR 35 000 000 or, if the offender is an undertaking, up to 7 % of its total worldwide annual turnover for the preceding financial year, whichever is higher" ([[src:eu-ai-act-2024-1689|Art. 99(3)]]). *Interpretation:* for misclassification under Art. 6(3), the deterrent is the Art. 80(7) fine multiplied by the probability that an authority with "sufficient reason" evaluates the system and can prove the purpose to circumvent. A model of that probability, informed by the resources Art. 112(4)(a) asks the Commission to report on, is a law-and-economics capstone.

## 6. Normative method: what the law should be

Normative research argues for what the law ought to be, from principles (rights, equality, autonomy, democratic legitimacy) or from consequences (welfare, harm reduction), and tests its conclusions against hard cases. It is the method most legal scholarship uses without naming it.

Its discipline is threefold. State your criterion before you apply it. Show what follows from it in cases where it gives an unattractive answer. And meet the strongest version of the opposing view, which is why every rubric in Week 8 has a criterion for the strongest objection.

A normative paper must also respect what other methods have established. Kleinberg, Mullainathan and Raghavan prove that, except in highly constrained special cases, no method satisfies three natural fairness conditions for risk scores at once ([[src:kleinberg-2016-tradeoffs|Abstract]]). The theorem does not tell a legislator which condition to require; that is a normative choice. But a normative paper that demands all three for credit scoring is demanding the impossible, and an examiner will say so. *Interpretation:* the most useful normative work in AI law sits exactly here, where technical results narrow the options and the law must choose among the ones that remain.

## 7. Computational method: patterns at scale

Computational legal research uses code to study law and markets at a scale no reader can manage: text-as-data on statutes and decisions, network analysis of citations, simulations of algorithmic behaviour. Schrepel's article defines one branch: on its verified abstract, "Computational antitrust is a new domain of legal informatics which seeks to develop computational methods for the automation of antitrust procedures and the improvement of antitrust analysis", and the article "sets out a research agenda for the years ahead" ([[src:schrepel-2021-computational-antitrust|Abstract]]). It is the method of your specialisation track.

**Worked example: algorithmic collusion.** A capstone on "algorithmic collusion, the AI Act and competition law" might simulate pricing agents in a stylised market and ask whether they reach supra-competitive prices without communication, then ask whether the competition rules reach that outcome. On the legal half, the EU's Art. 101 TFEU is verified in the library ([[src:eu-tfeu-competition|Art. 101]], agent check, counsel to re-check; the case law applying it to algorithms is not in the library), whereas Turkish Law No. 4054's prohibition of anticompetitive agreements (Art. 4) is an agent reading **not yet verified in the library**. Verify Law No. 4054 and the competition case law you rely on before you write that half.

**Three disciplines for computational work.** (1) *Measurement validity:* a pattern in the text is only as good as the coding that found it. A regular expression that reads every "YYYY/NNN" string as a decision number will invent decisions; test it on a hand-coded sample and report precision and recall. (2) *Representativeness:* the lab's own corpus holds only selected AI Act and GDPR provisions, so a count over it says nothing about the whole Regulation. (3) *Reproducibility:* publish the code, the corpus version and its hash, as the lab's corpus does. These are general standards of computational research, stated as **general knowledge**.

## 8. Choosing, combining and stating limits

Choose the method by the question, then check feasibility: data you can obtain, sources the library holds or can verify, and 4,000 to 6,000 words. A combination of two methods is common and usually stronger: doctrinal analysis to define the object, plus empirical, comparative, economic or normative analysis to answer the question. Three methods in 6,000 words is usually too many.

Your method section should say, in this order: the question; the method or methods and why they fit; the sources and data, with the date the law is current to; what the method cannot show; and how you dealt with sources you could not verify. The last point is unusual outside this lab and is part of its standard: a paper that names its unverified sources, as each lesson does, is more credible than one that hides them.

## 9. The legislator's own research agenda: Art. 112

The AI Act tells you which questions the Union will have to answer. Art. 112 is headed "Evaluation and review". The Commission "shall assess the need for amendment of the list set out in Annex III and of the list of prohibited AI practices laid down in Article 5, once a year" ([[src:eu-ai-act-2024-1689|Art. 112(1)]]). "By 2 August 2028 and every four years thereafter" it evaluates and reports on, among other things, "amendments enhancing the effectiveness of the supervision and governance system" ([[src:eu-ai-act-2024-1689|Art. 112(2)]]). "By 2 August 2029 and every four years thereafter" it reports on the evaluation and review of the Regulation, including "an assessment with regard to the structure of enforcement and the possible need for a Union agency to resolve any identified shortcomings", and "The reports shall be made public" ([[src:eu-ai-act-2024-1689|Art. 112(3)]]). The paragraph 2 reports "shall pay specific attention to" four matters ([[src:eu-ai-act-2024-1689|Art. 112(4)]]):

> "(a) the status of the financial, technical and human resources of the national competent authorities in order to effectively perform the tasks assigned to them under this Regulation;
> (b) the state of penalties, in particular administrative fines as referred to in Article 99(1), applied by Member States for infringements of this Regulation;
> (c) adopted harmonised standards and common specifications developed to support this Regulation;
> (d) the number of undertakings that enter the market after the entry into application of this Regulation, and how many of them are SMEs."

And "the AI Office shall undertake to develop an objective and participative methodology for the evaluation of risk levels" for adding systems to the Annex III, Art. 5 and Art. 50 lists ([[src:eu-ai-act-2024-1689|Art. 112(11)]]).

Read as a researcher, each item is a question with a method attached. *Interpretation:*

| Art. 112 item | Research question | Method | Main threat to inference |
|---|---|---|---|
| 112(4)(a) resources | Do authorities have the staff and budget their tasks need? | Empirical (documents, surveys) | Self-reported data; incomparable national structures |
| 112(4)(b) penalties | Are fines imposed, and do they deter? | Empirical and law and economics | Few cases; detection unobserved |
| 112(4)(c) standards | Do harmonised standards cover the requirements? | Doctrinal and comparative (standards as metadata only) | Paywalled texts; presumption is partial |
| 112(4)(d) market entry | Did the Regulation deter entry, especially by SMEs? | Economic (counterfactual) | Many simultaneous causes |
| 112(3) enforcement structure | Is decentralised enforcement adequate, or is a Union agency needed? | Comparative institutional and normative | Too early: Annex III applies from December 2027 |
| 112(11) risk methodology | How should new high-risk uses be identified? | Normative and computational | Criteria choice; data on harms |

A capstone that answers one of these questions well, with its limits stated, is a contribution the Commission's own evaluators could use. Note what Art. 112(8) gives them and not you: the Board, Member States and authorities must provide the Commission with information on request. Your data will be what is published.

## Policy debates to keep in view

- **Is doctrinal research research?** Critics argue that systematising texts generates no new knowledge about the world; defenders reply that authoritative interpretation is knowledge of a normative system, and that without it empirical work does not know what it is measuring. State the strongest version of the critique, then say what your own paper's doctrinal part adds.
- **Evidence and urgency.** AI law is made faster than evidence accumulates. Is a precautionary rule without evidence of harm legitimate, and is an evaluation clause like Art. 112 a sufficient answer to the charge of legislating blind?
- **Who funds the research?** Much empirical work on AI governance uses industry data and industry funding. What disclosure and independence standards should a researcher, or a legislator relying on research, insist on?

## Summary

A method is defined by the kind of claim it supports. Doctrinal analysis states the law (Art. 6(3) cannot exempt a profiling system); comparative functional analysis shows how systems answer one problem (GDPR Art. 22(1) prohibits, Law No. 6698 Art. 11(1)(g) lets the person object), but on Michaels's account it is weak at evaluating which answer is better; empirical analysis shows what the law does, and Epstein and King's critique is that legal scholarship has often ignored the rules of inference; law and economics and impact analysis compare options by costs, incentives and criteria, as the Commission's 2021 impact assessment did in preferring option 3+; normative analysis argues for what the law should be, within the limits technical results set; computational analysis finds patterns at scale, and stands or falls on measurement, representativeness and reproducibility. Most capstones need two methods: doctrine to define the object and another to answer the question. State what your method cannot show, including what cannot yet be observed before the Annex III rules apply on 2 December 2027. Art. 112 is the legislator's research agenda: annual assessment of the Annex III and Art. 5 lists, reports from 2 August 2028 on governance, resources, penalties, standards and market entry, a public evaluation from 2 August 2029, and a risk-level methodology for the AI Office.
