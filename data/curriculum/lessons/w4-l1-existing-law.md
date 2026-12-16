---
slug: w4-l1-existing-law
week: 4
order: 1
title: "Law already in force: data protection, equal treatment, consumer protection, product liability and copyright as AI regulation"
track: t2-law
competencies: [LEGAL_ANALYSIS, POLICY_ANALYSIS, OPERATIONAL_COMPLIANCE]
estimatedMinutes: 120
prerequisites:
  - "Week 3, Lesson 3 (Law No. 6698, GDPR Art. 22 and the comparative table)."
  - "Week 1, Lesson 2 (proxies and special categories inferred from data)."
objectives:
  - "Apply the GDPR's principles (Art. 5), lawful bases (Art. 6), special-category rule (Art. 9), information duty for indirectly collected data (Art. 14(2)(g)) and data protection by design (Art. 25) to each stage of a credit-scoring pipeline."
  - "Explain how EU equal-treatment law reaches proxy discrimination by a model that never sees the protected characteristic: indirect discrimination, scope and the shifted burden of proof."
  - "Place an AI-driven consumer interface under the UCPD's general clause, and software and AI under the new Product Liability Directive, with the dates that decide which liability regime applies."
  - "Identify the copyright question that training data raises (the text-and-data-mining exception and its opt-out) and where the AI Act refers to it."
  - "Say which of these layers applies today and which AI Act duties only arrive in December 2027, and what follows for an organisation that waits."
primaryReadings:
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 5; Art. 6(1), (4); Art. 9(1)-(2); Art. 14(2)(g); Art. 22(1)-(4); Art. 25(1)-(2); Art. 35(3)", note: "OJ text. Arts. 5, 6, 9 and 25 were verified by an agent on 10 December 2026 (counsel to re-check). Art. 13(2)(f), the counterpart of Art. 14(2)(g) for data collected from the applicant, is not yet verified in the library." }
  - { sourceId: eu-race-equality-2000-43, pinpoint: "Art. 2(1)-(2); Art. 3(1)-(2); Art. 8(1)", note: "OJ text; the consolidated text of 19 June 2026 is unchanged for these articles." }
  - { sourceId: eu-gender-goods-services-2004-113, pinpoint: "Art. 2(b); Art. 3(1); Art. 4(1)", note: "OJ text. Art. 5 (actuarial factors) is not verified in the library." }
  - { sourceId: eu-pld-2024-2853, pinpoint: "Art. 2(1); Art. 4(1); Art. 21", note: "Applies to products placed on the market or put into service after 8 December 2026 (Art. 2(1) as corrected)." }
secondaryReadings:
  - { sourceId: eu-ucpd-2005-29, pinpoint: "Art. 5(1)-(4)", note: "The general clause, verified. Arts. 6 and 7 (misleading actions and omissions), amended in 2019 and 2024, are not yet verified in the library." }
  - { sourceId: eu-dsm-copyright-2019-790, pinpoint: "Art. 2(2); Art. 3(1); Art. 4(1)-(3)", note: "The text-and-data-mining exceptions and the rightholder's reservation." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(2); Art. 1(6)", note: "The new AI Act Art. 2(7) (the AI Act does not affect the GDPR) and the inserted Art. 4a (special categories for bias detection)." }
  - { sourceId: edpb-opinion-28-2024, pinpoint: "Whole opinion", note: "The EDPB on data protection and AI models. Check its record's badge for what was verified before relying on its content." }
provisions:
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 5(1)(b)-(d)", why: "Purpose limitation, data minimisation and accuracy: the principles a 240-feature model has to justify, feature by feature." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 5(2)", why: "Accountability: the controller must be able to demonstrate compliance, which is a documentation duty in all but name." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 6(1)", why: "Processing is lawful only on one of six bases; legitimate interests (point (f)) are unavailable to public authorities performing their tasks." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 6(4)", why: "The compatibility test when data collected for one purpose, such as a loan decision, is reused for another, such as retraining." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 4(4)", why: "Profiling: automated evaluation of personal aspects, including economic situation and reliability; distinguish profiling from solely automated decisions (Week 2)." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 53(1)(c)", why: "The model provider must maintain a copyright policy, including identifying and complying with text-and-data-mining rights reservations." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 53(2)", why: "The open-source exception leaves the copyright-policy duty in place." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 9(1)", why: "Processing of data 'revealing' a special category, or 'data concerning health', is prohibited." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 9(2)", why: "The exceptions, points (a)-(j); none is written for creditworthiness assessment." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 14(2)(g)", why: "For data not obtained from the data subject: the existence of automated decision-making and meaningful information about the logic involved." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 22(1)-(4)", why: "The right not to be subject to a solely automated decision, with its exceptions and safeguards (taught in Week 3)." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 25(1)-(2)", why: "Data protection by design and by default: obligations at the design stage, before any decision is made." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 35(3)", why: "A DPIA is required in particular for systematic and extensive automated evaluation on which decisions with legal or similar effects are based." }
  - { sourceId: eu-race-equality-2000-43, pinpoint: "Art. 2(2)(b)", why: "Indirect discrimination: an apparently neutral criterion that puts persons of a racial or ethnic origin at a particular disadvantage, unless objectively justified." }
  - { sourceId: eu-race-equality-2000-43, pinpoint: "Art. 3(1)", why: "Scope: employment and recruitment, social protection, social advantages, and goods and services available to the public, including housing." }
  - { sourceId: eu-race-equality-2000-43, pinpoint: "Art. 3(2)", why: "Difference of treatment based on nationality is outside the Directive." }
  - { sourceId: eu-race-equality-2000-43, pinpoint: "Art. 8(1)", why: "Once facts are established from which discrimination may be presumed, the respondent must prove there was no breach." }
  - { sourceId: eu-gender-goods-services-2004-113, pinpoint: "Art. 2(b)", why: "Indirect sex discrimination, defined in the same terms." }
  - { sourceId: eu-gender-goods-services-2004-113, pinpoint: "Art. 3(1)", why: "Scope: goods and services available to the public, offered outside private and family life." }
  - { sourceId: eu-gender-goods-services-2004-113, pinpoint: "Art. 4(1)", why: "No direct and no indirect discrimination based on sex." }
  - { sourceId: eu-ucpd-2005-29, pinpoint: "Art. 5(2)", why: "A commercial practice is unfair if it is contrary to professional diligence and materially distorts the average consumer's economic behaviour." }
  - { sourceId: eu-ucpd-2005-29, pinpoint: "Art. 5(3)", why: "The vulnerable-group test: assessment from the perspective of the average member of a clearly identifiable vulnerable group." }
  - { sourceId: eu-pld-2024-2853, pinpoint: "Art. 4(1)", why: "'Product' includes software." }
  - { sourceId: eu-pld-2024-2853, pinpoint: "Art. 2(1)", why: "The Directive applies to products placed on the market or put into service after 8 December 2026 (as corrected)." }
  - { sourceId: eu-pld-2024-2853, pinpoint: "Art. 21", why: "Directive 85/374/EEC is repealed from 9 December 2026 but continues to apply to products placed on the market or put into service before that date." }
  - { sourceId: eu-dsm-copyright-2019-790, pinpoint: "Art. 2(2)", why: "The definition of text and data mining: any automated analytical technique generating patterns, trends and correlations." }
  - { sourceId: eu-dsm-copyright-2019-790, pinpoint: "Art. 4(1)", why: "The general exception for reproductions and extractions of lawfully accessible works for text and data mining." }
  - { sourceId: eu-dsm-copyright-2019-790, pinpoint: "Art. 4(3)", why: "The exception applies only where the rightholder has not expressly reserved the use, for online content by machine-readable means." }
  - { sourceId: eu-ai-act-2024-1689, pinpoint: "Art. 2(9)", why: "The AI Act is without prejudice to Union consumer protection and product safety law." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(2)", why: "The new AI Act Art. 2(7): without prejudice to Arts. 4a and 59, the AI Act shall not affect the GDPR." }
  - { sourceId: eu-ai-omnibus-2026-1744, pinpoint: "Art. 1(6)", why: "Inserts AI Act Art. 4a: providers of high-risk systems may exceptionally process special categories for bias detection and correction, under listed conditions." }
  - { sourceId: eu-gdpr-2016-679, pinpoint: "Art. 13(2)(f)", why: "The information duty on automated decision-making when data are collected from the data subject. Not yet verified in this library: an agent proposal of 4 December 2026 awaits sign-off.", unverifiedShown: true }
  - { sourceId: eu-ucpd-2005-29, pinpoint: "Art. 6", why: "Misleading actions, as amended by Directive (EU) 2024/825. Not yet verified in this library: the amending acts were not read.", unverifiedShown: true }
  - { sourceId: eu-ucpd-2005-29, pinpoint: "Art. 7", why: "Misleading omissions, including the ranking information inserted by Directive (EU) 2019/2161. Not yet verified in this library.", unverifiedShown: true }
  - { sourceId: eu-pld-2024-2853, pinpoint: "Art. 7", why: "Defectiveness, with circumstances that include a product's ability to continue to learn. Not yet verified in this library (agent proposal of 4 December 2026).", unverifiedShown: true }
  - { sourceId: eu-pld-2024-2853, pinpoint: "Art. 10", why: "The burden of proof and its presumptions. Not yet verified in this library (agent proposal of 4 December 2026).", unverifiedShown: true }
  - { sourceId: eu-gender-goods-services-2004-113, pinpoint: "Art. 5", why: "Sex as an actuarial factor in insurance and related financial services. Not yet verified in this library: the consolidated text still prints Art. 5(2), which an agent reading records as declared invalid.", unverifiedShown: true }
socraticQuestions:
  - "Quillmere never asks for health data. Its third-party categoriser labels some bank transactions 'healthcare'. Which rule is engaged, and at which step of the pipeline: collection, labelling, feature engineering, scoring or retraining?"
  - "Before reading on: list the bodies of EU law, other than the AI Act, that you would expect to reach a credit-scoring model today. For each, say whether it regulates the system, the decision, the data or the harm."
  - "A model never receives ethnic origin as an input but uses postcode aggregates. What would a claimant have to show to make the lender explain itself, and what would the lender then have to prove?"
  - "The AI Act's high-risk duties for credit scoring apply from 2 December 2027. Name three things the law already requires of Quillmere today that an organisation 'waiting for the AI Act' would miss."
  - "Is it better policy to regulate AI through these general regimes, adjusted at the edges, or through a horizontal AI statute? State the strongest version of the view you reject."
exercises:
  - { id: w4-l1-ex1, title: "Quillmere: the GDPR walk through the pipeline", prompt: "Take QPD Engine stage by stage: open-banking collection, the third-party transaction categoriser, feature engineering (some 240 features, including device metadata and postcode aggregates), scoring and thresholds, the decline email, and quarterly retraining. For each stage, name the GDPR provision engaged (Arts. 5, 6, 9, 14(2)(g), 22, 25 or 35(3)), the controller's duty, and the fact you would need to know to finish the analysis. Then answer the diagnostic question on the 'healthcare' label in no more than 300 words, saying what 'revealing' and 'data concerning health' in Art. 9(1) would have to mean for the label to fall inside the prohibition, and labelling that reading as interpretation. Note where AI Act Art. 4a (inserted by Regulation (EU) 2026/1744 Art. 1(6)) would and would not help." }
  - { id: w4-l1-ex2, title: "Corvane: an existing-law issue list before December 2027", prompt: "Corvane's Head of Legal Operations writes: 'None of the AI Act applies to us before December 2027.' Assume that is true of the high-risk duties for Rank and Interview Insight, and draft the issue list of law that applies today: the GDPR (lawful basis for ranking, special categories inferred from video, the information duty, Art. 22 for the automatic rejections, the DPIA trigger in Art. 35(3)); indirect discrimination in recruitment under Directive 2000/43/EC (Art. 2(2)(b), Art. 3(1)(a), Art. 8(1)), naming the national transposing law as the instrument that binds Corvane; and what the Directive does not cover (Art. 3(2)). For each issue give the provision, the fact that triggers it and the evidence Corvane would need. Mark every instrument you could not verify, including the sex-discrimination rules for employment, which Directive 2004/113/EC excludes (Art. 3(4)) and which the library does not hold." }
  - { id: w4-l1-ex3, title: "Tidewren: a consumer-protection and product-liability view of the September incident", prompt: "In September 2026 Tidewren's agent added a fraudster's account as a payee after a prompt-injection email, and the user approved a EUR 212 payment without seeing the account number. (1) Is the approval screen, which shows payee name and amount but not the account number, a commercial practice that could be unfair under UCPD Art. 5(2)? Apply professional diligence and material distortion to the facts, and say whether Art. 5(3) changes the benchmark consumer. Name Arts. 6 and 7 as not yet verified. (2) Which product liability regime would govern a claim about this incident, given PLD Art. 2(1) and Art. 21, and when was the agent 'placed on the market or put into service'? (3) Even if the new Directive applied, what would you need to read before saying that a mistaken payment is compensable damage, or that the agent was defective (Art. 7, not yet verified)? Conclude with the two changes to the product that most reduce Tidewren's exposure under existing law." }
  - { id: w4-l1-ex4, title: "Training data and the opt-out", prompt: "Corvane's Rank uses text embeddings from a third-party general-purpose model; Quillmere's help assistant is built on a vendor's model. For one of them, write a short note (400 words) on the copyright question its vendor faced when training: is training 'text and data mining' within Directive (EU) 2019/790 Art. 2(2); which exception could apply (Art. 3 or Art. 4); and what an express reservation under Art. 4(3) does. Then apply AI Act Art. 53(1)(c): whose copyright policy must identify and comply with those reservations, and why does that model-provider duty matter to a downstream system provider?" }
quizId: w4-l1-quiz
---

## Why this lesson comes first

This lesson states the law as of 10 December 2026. The benchmark plan for Week 4 made this lesson conditional: write it only if Week 3 had not already taught the law that reaches AI systems before any AI-specific rule does. Week 3 covered part of that ground. It taught Türkiye's Law No. 6698 from its verified articles, GDPR Art. 22 beside Art. 11(1)(g), the US credit statutes (ECOA, Regulation B, the FCRA), the FTC Act's prohibition of deceptive practices, and the Consumer Credit Directive's exclusion of special categories from creditworthiness assessment (Art. 18(3)). This lesson does not repeat any of that.

It covers the EU layers Week 3 left out:

1. the **GDPR beyond Art. 22**: principles, lawful basis, special categories, information and design duties;
2. **equal-treatment law** and how indirect discrimination reaches proxies;
3. **consumer protection**: the general clause of the Unfair Commercial Practices Directive (UCPD);
4. **product liability** under the new Product Liability Directive (PLD);
5. **copyright** and the text-and-data-mining exceptions that govern training data.

Each of these applies **now**. The AI Act's high-risk rules for credit scoring apply from 2 December 2027 (Regulation (EU) 2026/1744 Art. 1(40), taught in Week 2). The AI Act also says expressly that it leaves these regimes in place. It "is without prejudice to the rules laid down by other Union legal acts related to consumer protection and product safety" ([[src:eu-ai-act-2024-1689|Art. 2(9)]]). Since the 2026 amendment it also provides that, "without prejudice to Articles 4a and 59 of this Regulation, this Regulation shall not affect Regulation (EU) 2016/679" ([[src:eu-ai-omnibus-2026-1744|Art. 1(2)]]). An organisation "waiting for the AI Act" is already subject to everything below.

**A note on directives.** Three of the instruments here are directives (2000/43/EC, 2004/113/EC and the UCPD), and so are the PLD and the copyright directive. A directive binds the Member State, and private parties are bound by the national transposing law, which this library does not hold. This lesson teaches the EU standard from the verified directive text. An advice to a real client would cite the national law.

## 1. The GDPR along the pipeline

Use QPD Engine as the running example. Week 1 described it: open-banking data the applicant consents to share, a third-party categoriser that labels each transaction, some 240 features, gradient-boosted trees, thresholds at 4% and 18%, automated declines and quarterly retraining.

### Principles that bite at design time

[[src:eu-gdpr-2016-679|Art. 5(1)(b)-(d)]] requires personal data to be "collected for specified, explicit and legitimate purposes and not further processed in a manner that is incompatible with those purposes" (purpose limitation). It requires them to be "adequate, relevant and limited to what is necessary in relation to the purposes for which they are processed" (data minimisation), and "accurate and, where necessary, kept up to date" (accuracy). Art. 5(2) adds that the controller "shall be responsible for, and be able to demonstrate compliance with, paragraph 1" ([[src:eu-gdpr-2016-679|Art. 5(2)]]).

Read those words against a feature list. Data minimisation asks whether each of 240 features is *necessary* for estimating default, not whether it improves the model's accuracy. *Interpretation:* "it adds 0.3 points of AUC" is an argument about relevance. Whether it shows necessity is the question a supervisory authority would press, especially for device metadata and postcode aggregates, which carry little information about the person's own conduct. Accountability turns the analysis into a documentation duty: a feature you cannot justify in writing is a feature you cannot defend.

[[src:eu-gdpr-2016-679|Art. 25(1)-(2)]] moves these principles to the drawing board. The controller must, "both at the time of the determination of the means for processing and at the time of the processing itself", implement measures "designed to implement data-protection principles, such as data minimisation, in an effective manner". It must also ensure "by default" that "only personal data which are necessary for each specific purpose of the processing are processed". This is the GDPR's own design obligation. It has applied since 2018, nine years before the AI Act's data governance duty for high-risk systems (Art. 10, taught in Week 6).

### Lawful basis, and the retraining problem

Processing "shall be lawful only if and to the extent that at least one of the following applies" ([[src:eu-gdpr-2016-679|Art. 6(1)]]). For a loan application, the natural candidate is point (b): processing "necessary for the performance of a contract to which the data subject is party or in order to take steps at the request of the data subject prior to entering into a contract". Point (f), legitimate interests, "shall not apply to processing carried out by public authorities in the performance of their tasks". That matters for Velderhaven, the fictional municipality in this week's assignment.

*Interpretation:* point (b) covers scoring the applicant who asked for the loan. It does not obviously cover using that applicant's data to retrain QPD Engine for future applicants. Retraining is a further purpose. Under Art. 6(4), the compatibility assessment is required unless that further processing is based on the data subject’s consent or on Union or Member State law constituting a necessary and proportionate measure in a democratic society to safeguard the objectives referred to in Art. 23(1). Choosing another Art. 6(1) basis, such as legitimate interests, does not by itself remove that assessment. [[src:eu-gdpr-2016-679|Art. 6(4)]] lists what the controller must take into account: the link between the purposes, the context of collection, "the nature of the personal data, in particular whether special categories of personal data are processed", the consequences for data subjects, and safeguards "which may include encryption or pseudonymisation". The same question arises in Türkiye, where Week 3 noted that retraining needs its own Art. 5 condition.

### Special categories by inference

[[src:eu-gdpr-2016-679|Art. 9(1)]] prohibits "processing of personal data revealing racial or ethnic origin, political opinions, religious or philosophical beliefs, or trade union membership". It also prohibits processing of genetic data, biometric data for unique identification, "data concerning health" and data concerning sex life or sexual orientation. [[src:eu-gdpr-2016-679|Art. 9(2)]] lifts the prohibition only in the cases listed in points (a)-(j), among them explicit consent (a) and substantial public interest on the basis of Union or Member State law (g). None of them is written for creditworthiness.

Return to the diagnostic question. Quillmere never asks for health data, but the categoriser labels transactions "healthcare" and "donations". *Interpretation:* the prohibition is framed by what data *reveal* or *concern*, not by what the controller asked for. A label that says a person pays a clinic, or gives to a religious or political organisation, is at least arguably data revealing or concerning a special category. Its use in feature engineering would then be processing that needs an Art. 9(2) exception. Whether an inference counts as "revealing" has been argued before the Court of Justice. This library holds no such judgment, so this lesson states no holding, and Exercise 1 asks you to say what the words would have to mean.

The 2026 amendment of the AI Act adds a narrow permission. A provider of a high-risk system "may exceptionally process special categories of personal data", but only "to the extent strictly necessary to ensure bias detection and correction" and on listed conditions: no other data would do, technical limits on re-use, no transmission to other parties, deletion once the bias is corrected ([[src:eu-ai-omnibus-2026-1744|Art. 1(6)]], inserting Art. 4a). It is a permission to *detect and correct* bias. It does not let the model use a health label to *score*.

### Information and the DPIA

QPD Engine draws on bureau data and categorised transactions that Quillmere does not collect from the applicant directly. For such data, the controller must provide "the existence of automated decision-making, including profiling, referred to in Article 22(1) and (4) and, at least in those cases, meaningful information about the logic involved, as well as the significance and the envisaged consequences of such processing for the data subject" ([[src:eu-gdpr-2016-679|Art. 14(2)(g)]]). The parallel duty for data collected from the applicant, Art. 13(2)(f), is **not yet verified in the library**; Exercise 1 asks you to read it.

Quillmere's decline email ("your application did not meet our lending criteria") is tested against Art. 22(1)-(4) in Week 3. Here, test it against the content of the information duty for indirectly obtained data. Read the verified timing rules in [[src:eu-gdpr-2016-679|Art. 14(3)]] before assessing when Quillmere must supply that information.

Finally, a DPIA is required "in particular" for "a systematic and extensive evaluation of personal aspects relating to natural persons which is based on automated processing, including profiling, and on which decisions are based that produce legal effects concerning the natural person or similarly significantly affect the natural person" ([[src:eu-gdpr-2016-679|Art. 35(3)]], point (a)). A credit-scoring model fits those words closely. Profiling includes automated processing of personal data to evaluate personal aspects, notably economic situation or reliability ([[src:eu-gdpr-2016-679|Art. 4(4)]], verified on 10 December 2026, counsel to re-check). *Interpretation:* QPD Engine evaluates those aspects, so its processing is profiling; the significant decisions based on that evaluation engage the DPIA trigger. Profiling alone does not establish that a decision is solely automated (Week 2, Lesson 3).

| Pipeline stage | Provision engaged | What it requires (from the text) | Fact that decides it |
|---|---|---|---|
| Collection (bureau, open banking) | Art. 6(1)(b); Art. 14(2)(g) | A lawful basis; information on automated decision-making | Which data come from third parties |
| Categorisation | Art. 9(1)-(2) | No processing of data revealing a special category without an exception | What the labels reveal about the person |
| Feature engineering | Art. 5(1)(c)-(d); Art. 25 | Necessity, accuracy, design measures | Justification per feature |
| Scoring and thresholds | Art. 22(1)-(4) (Week 3); Art. 35(3) | Safeguards for solely automated decisions; a DPIA | Whether underwriters really decide |
| Retraining | Art. 6(4) | Compatibility of the further purpose | Purpose stated at collection |

## 2. Equal treatment: proxies and the burden of proof

Week 1 showed how a model learns a protected characteristic it was never given. EU equal-treatment law was written for that kind of case, long before machine learning.

[[src:eu-race-equality-2000-43|Art. 2(2)(b)]] provides that indirect discrimination "shall be taken to occur where an apparently neutral provision, criterion or practice would put persons of a racial or ethnic origin at a particular disadvantage compared with other persons, unless that provision, criterion or practice is objectively justified by a legitimate aim and the means of achieving that aim are appropriate and necessary". Directive 2004/113/EC uses the same structure for sex ([[src:eu-gender-goods-services-2004-113|Art. 2(b)]]) and prohibits both direct and indirect discrimination ([[src:eu-gender-goods-services-2004-113|Art. 4(1)]]).

**Scope.** Directive 2000/43/EC applies "to all persons, as regards both the public and private sectors, including public bodies". Its fields include conditions for access to employment, "including selection criteria and recruitment conditions" (point (a)); "social protection, including social security and healthcare" (point (e)); "social advantages" (point (f)); and "access to and supply of goods and services which are available to the public, including housing" (point (h)) ([[src:eu-race-equality-2000-43|Art. 3(1)]]). That covers Corvane's screening, Velderhaven's benefits and, *on the natural reading (interpretation)*, consumer credit offered to the public. Directive 2004/113/EC covers goods and services available to the public and offered outside private and family life ([[src:eu-gender-goods-services-2004-113|Art. 3(1)]]), but "shall not apply to matters of employment and occupation" (Art. 3(4)).

**A boundary.** Directive 2000/43/EC "does not cover difference of treatment based on nationality" ([[src:eu-race-equality-2000-43|Art. 3(2)]]). Velderhaven's project board wrote that "nationality is not an input, so the models cannot discriminate on nationality". The statement is wrong on the technical point, since language of correspondence and postcode can carry it. It is also incomplete on the legal one. Nationality discrimination as such falls outside this Directive, while a proxy for nationality may also be a proxy for ethnic origin, which falls inside it. *Interpretation:* which ground a disparity tracks is a factual question about the data, and the answer decides which instrument applies.

**The burden of proof.** When persons "establish, before a court or other competent authority, facts from which it may be presumed that there has been direct or indirect discrimination, it shall be for the respondent to prove that there has been no breach of the principle of equal treatment" ([[src:eu-race-equality-2000-43|Art. 8(1)]]). *Interpretation:* for a scoring model, statistical evidence of disparate outcomes by a proxy-linked group is the obvious way to establish such facts. The lender then needs evidence of its own: that the criterion pursues a legitimate aim, and that using the model is appropriate and necessary. That evidence is the monitoring QPD Engine does not have. Its file records "no monitoring by age, sex, nationality or postcode cluster". The legal duty sits in the burden of proof; the governance consequence is a monitoring programme.

Directive 2004/113/EC's Art. 5 on sex as an actuarial factor in insurance and related financial services is **not yet verified in the library**, and an agent reading records that part of it was declared invalid. Do not rely on Art. 5 for pricing models until it has been read and verified.

## 3. Consumer protection: the UCPD's general clause

"Unfair commercial practices shall be prohibited" ([[src:eu-ucpd-2005-29|Art. 5(1)]]). A practice is unfair if "(a) it is contrary to the requirements of professional diligence" and "(b) it materially distorts or is likely to materially distort the economic behaviour with regard to the product of the average consumer whom it reaches or to whom it is addressed" ([[src:eu-ucpd-2005-29|Art. 5(2)]]). Where a practice is likely to distort the behaviour "only of a clearly identifiable group of consumers who are particularly vulnerable to the practice or the underlying product because of their mental or physical infirmity, age or credulity", it is assessed from the perspective of the average member of that group ([[src:eu-ucpd-2005-29|Art. 5(3)]]). Art. 5(4) adds that practices are unfair in particular when misleading (Arts. 6 and 7) or aggressive (Arts. 8 and 9).

The specific rules on misleading actions and omissions (Arts. 6 and 7) were amended in 2019 and 2024, and are **not yet verified in the library**: this lesson does not state them. The general clause is enough to frame the AI questions:

- **Interface design.** Tidewren's approval screen shows the payee name and amount but not the account number, so a user cannot catch a changed account. *Interpretation:* an interface that predictably leads users to approve payments they would not approve with full information is a candidate for material distortion. Whether it falls short of professional diligence depends on what a diligent trader in the sector would show.
- **Claims about AI.** A hypothetical marketing line such as "the assistant pays your bills safely" would be a claim about a product's characteristics. In the US, Week 3 placed such claims under the FTC Act's prohibition of deceptive practices. In the EU, this general clause, and the unverified Arts. 6 and 7, are the starting points.
- **Vulnerability.** *Interpretation:* an agent marketed to people who find household admin difficult may reach a group the trader can foresee is "particularly vulnerable to the practice". Art. 5(3) then moves the benchmark from the average consumer to the average member of that group.

## 4. Product liability: software is a product, and dates decide the regime

The new PLD makes the point the old Directive left open: "'product' means all movables, even if integrated into, or inter-connected with, another movable or an immovable; it includes electricity, digital manufacturing files, raw materials and software" ([[src:eu-pld-2024-2853|Art. 4(1)]]). An AI system supplied as software is a product.

Time decides which regime applies. The Directive "shall apply to products placed on the market or put into service after 8 December 2026" ([[src:eu-pld-2024-2853|Art. 2(1)]], as corrected by the corrigendum of 7 May 2026). Directive 85/374/EEC is repealed with effect from 9 December 2026 but continues to apply to products placed on the market or put into service before that date ([[src:eu-pld-2024-2853|Art. 21]]). Member States had to transpose by 9 December 2026 (Art. 22(1)). As of 10 December 2026, then, a claim about a product placed on the market in September 2026 is governed by the old Directive, which this library does not hold.

Two articles that matter most for AI are **not yet verified in the library**, and this lesson does not state their content. Art. 7 governs defectiveness; an agent proposal records that its circumstances include a product's ability to continue to learn. Art. 10 governs the burden of proof and its presumptions. Read them before advising.

*Interpretation:* the PLD compensates defined categories of damage, and the article that defines them is not verified here either. Before treating Tidewren's EUR 212 payment as a product-liability question, check whether a mistaken payment is compensable damage at all. If it is not, contract and payment-services law, which the library does not hold, carry the case.

## 5. Copyright: training data and the opt-out

Training a model on text is, on the Directive's own terms, a candidate for "text and data mining": "any automated analytical technique aimed at analysing text and data in digital form in order to generate information which includes but is not limited to patterns, trends and correlations" ([[src:eu-dsm-copyright-2019-790|Art. 2(2)]]). Two exceptions follow:

- Art. 3 allows research organisations and cultural heritage institutions to mine, "for the purposes of scientific research", works "to which they have lawful access" ([[src:eu-dsm-copyright-2019-790|Art. 3(1)]]).
- Art. 4 gives everyone else an exception "for reproductions and extractions of lawfully accessible works and other subject matter for the purposes of text and data mining" ([[src:eu-dsm-copyright-2019-790|Art. 4(1)]]). It applies only "on condition that the use of works and other subject matter referred to in that paragraph has not been expressly reserved by their rightholders in an appropriate manner, such as machine-readable means in the case of content made publicly available online" ([[src:eu-dsm-copyright-2019-790|Art. 4(3)]]).

*Interpretation:* whether training is text and data mining at all, and whether the outputs of a trained model reproduce works, are contested. The text settles neither. What the text does settle is the commercial opt-out: online content carrying a machine-readable reservation is outside the Art. 4 exception.

The AI Act ties its general-purpose model rules to this provision. The model provider must maintain a policy to comply with Union copyright law and identify and comply with rights reservations under Art. 4(3) ([[src:eu-ai-act-2024-1689|Art. 53(1)(c)]]). The open-source exception does not remove that duty ([[src:eu-ai-act-2024-1689|Art. 53(2)]]; Lesson 4). *Interpretation:* Corvane or Quillmere should establish who performed the training, whose policy addresses the reservations, and how the contract allocates warranties and claims. A vendor duty does not settle the downstream firm's own copyright exposure.

## 6. What applies today, and what waits for 2027

| Layer | Instrument (status in the library) | Duty holder | Applies |
|---|---|---|---|
| Data protection | GDPR Arts. 5, 6, 9, 14(2)(g), 22, 25, 35(3) (verified) | Controller | Since 25 May 2018 |
| Equal treatment | Directives 2000/43/EC, 2004/113/EC (verified articles; national law binds) | Employer, provider of goods or services, public body | Since transposition |
| Consumer protection | UCPD Art. 5 (verified); Arts. 6-7 (not yet verified) | Trader | Since transposition |
| Product liability | PLD Arts. 2(1), 4(1), 21 (verified); Arts. 7, 10 (not yet verified) | Manufacturer and others in the chain | Products placed on the market after 8 December 2026 |
| Copyright | Directive (EU) 2019/790 Arts. 2(2), 3, 4 (verified) | Whoever mines | Since transposition (deadline 7 June 2021) |
| AI Act, high-risk | Chapter III (Week 2) | Provider, deployer | 2 December 2027 (Annex III) |

## Policy debates to keep in view

- **General law or AI law?** One view: data protection, equal treatment, consumer and product law already reach every harm in this lesson, and they are enforced by bodies with long experience. A horizontal AI statute adds cost and overlap. The other view: these regimes are triggered by individual harm and individual complaint, so they reach systems late. Some of them cannot see harms spread thinly across many people, which no one person can prove. And none says who must test a model before it is sold. Write the strongest version of the view you reject.
- **The burden of proof as regulation.** Art. 8(1) of Directive 2000/43/EC regulates without prescribing anything: it simply tells the respondent what it will have to prove. Is shifting the burden a better instrument for algorithmic discrimination than an ex ante audit duty? Who bears the cost of each, and who gathers the evidence?
- **Opt-out copyright.** The Art. 4(3) reservation makes training lawful by default and lets rightholders refuse. Who gains from an opt-out rather than an opt-in rule? Is a machine-readable reservation a realistic tool for individual authors, as opposed to large publishers?

## Summary

As of 10 December 2026, the law already in force reaches AI systems at every stage. The GDPR imposes purpose limitation, minimisation and accuracy (Art. 5), a lawful basis (Art. 6, with a compatibility test for retraining in Art. 6(4)), a prohibition on processing data revealing special categories (Art. 9), information on automated decision-making (Art. 14(2)(g); Art. 13(2)(f) not yet verified), design duties (Art. 25) and a DPIA for automated evaluation (Art. 35(3)). Equal-treatment directives reach proxies through indirect discrimination and shift the burden of proof once facts are established (Directive 2000/43/EC Arts. 2(2)(b), 3, 8(1); Directive 2004/113/EC Arts. 2(b), 3, 4). The UCPD's general clause (Art. 5) frames AI-driven interfaces and claims. The new PLD treats software as a product for products placed on the market after 8 December 2026, while the old Directive governs earlier ones. The copyright directive's Art. 4(3) opt-out governs training data. Week 3 covered Law No. 6698, GDPR Art. 22 and the US statutes; this lesson covered the EU layers it left out. Lessons 2 to 4 turn from what the law is to how it was chosen, who enforces it and what it does to markets.
