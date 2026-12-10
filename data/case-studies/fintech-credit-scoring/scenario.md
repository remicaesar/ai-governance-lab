---
id: fintech-credit-scoring
title: "Quillmere Credit (fictional): an AI creditworthiness system in EU consumer lending"
status: example
fictional: true
asOf: "2026-11-01"
order: 1
summary: "A Dutch consumer lender's credit-scoring model, fraud screen and chat assistant: Annex III point 5(b), GDPR Article 22 and CCD2. The running case of the eight-week intensive (Weeks 1, 2, 3, 5, 6 and 7)."
---

> **Fictional scenario.** Quillmere Credit, its products, staff and data are invented for teaching. Nothing here describes a real company. Nothing in this case study is a statement that any organisation is or is not legally compliant, and no checklist here is a certification.

## 1. The organisation

**Quillmere Credit B.V.** (fictional) is a consumer lender established in the Netherlands, founded in 2019, with about 140 staff. It offers unsecured instalment loans of EUR 500 to EUR 15,000 to consumers in the Netherlands, Belgium and Germany through its app and website. It also licenses its score, through an API, to two retail partners that offer point-of-sale instalment credit.

Its regulatory licence position is **deliberately left unclear** in this case: the file you have been given does not say whether Quillmere is a credit institution, a non-bank consumer-credit lender, or something else under national law. That fact matters (see Exercise 1).

## 2. The system: "QPD Engine"

| Element | Description |
|---|---|
| Purpose | Estimate each applicant's probability of default (PD) over 12 months and support the approve / decline / price decision. |
| Model | Gradient-boosted decision trees, trained in-house on 2019–2025 Quillmere loan outcomes, credit-bureau data and open-banking transaction data the applicant consents to share. Retrained quarterly. |
| Features | ~240 features, including income and expense aggregates derived from categorised bank transactions, bureau history, employment status, device and session metadata, and postcode-level aggregates. |
| Transaction categoriser | A third-party categorisation model labels each bank transaction (e.g. "rent", "gambling", "healthcare", "donations"). Quillmere does not know how it was trained. |
| Decision rule | PD < 4%: automatic approval. PD > 18%: automatic decline. Between: queued for an underwriter. Pricing tiers are set by PD band. |
| Human review | Six underwriters review the middle band. Their screen shows the PD, a band colour and the "top 5 reason codes" from a post-hoc explanation tool. Median review time: 3 minutes. Underwriters may override; overrides are logged but not analysed. |
| Applicant communication | Declined applicants receive an automated email stating "your application did not meet our lending criteria". A generative-AI chat assistant on the website answers questions about the decision; it is built on a general-purpose model accessed through a vendor API. |
| Fraud screening | A separate vendor model flags suspected fraud before scoring. Flagged applications are declined automatically. |
| Partners | Two retail partners call the score API at checkout and make their own credit decisions using Quillmere's PD and thresholds Quillmere recommends. |
| Monitoring | Monthly dashboard of approval rate and default rate. No monitoring by age, sex, nationality or postcode cluster. |
| Logs | Application-level logs kept 90 days; model inputs and outputs kept 30 days. |

## 3. Initial risk analysis (prepared by Quillmere's two-person compliance team)

> This internal note is part of the case. It contains gaps and errors on purpose. Do not treat it as correct.

1. "QPD Engine is just statistics, not AI — gradient boosting is a classic technique."
2. "We only *deploy* our own model, so the AI Act provider obligations do not apply to us."
3. "The high-risk rules for credit scoring were postponed, so we have nothing to do until 2028."
4. "Underwriters review every case in the middle band, so GDPR Article 22 does not apply."
5. "The chatbot is just customer service; no AI Act issue."
6. "We do not use special-category data because we never ask for it."
7. "Fraud screening is exempt from everything."

## 4. Facts you may need to request

The file is incomplete. Good analysis identifies which missing facts change the legal answer, for example: Quillmere's licence status; whether partners use the PD unchanged; whether underwriters can see all inputs; how often they override; whether automatic declines are ever reviewed; where the general-purpose model vendor is established; whether any applicant data is used to train the vendor's models.

## 5. How this case connects to the Academy

- Week 1 lessons on AI systems, failure modes and governance give the technical vocabulary (scores, thresholds, proxies, explanations). Exercise 1 is the issue-spotting memo.
- Week 2 (EU AI Act architecture, roles and risk classification): Exercise 2a classifies the three systems with the Risk Assessment Wizard; Exercise 2b is the role and classification memo.
- Week 3 (comparative regulation): Exercise 2c is the comparative note on QPD Engine licensed to lenders in England, Colorado and Türkiye alongside its EU use.
- Week 5 (frameworks and standards): Exercise 3, the framework-to-law crosswalk (the week's assignment), and Exercise 3b, the stakeholder map and risk assessment of QPD Engine under AI Act Art. 9.
- Week 6 (governing the lifecycle): Exercise 4 is the gap analysis and remediation plan (the week's assignment); Exercise 4a is the evaluation-design lab for QPD Engine's quarterly retrain; Exercise 4b is the issues list and redlines on the categoriser vendor's AI addendum in section 6.
- Week 7 (end-to-end simulation): Exercise 5 is the completed impact assessment and the draft audit report (the week's assignment); Exercise 6 is the decision log of a simulated week of governance events, whose injects are in section 7.
- The Compliance Lab holds Quillmere's three systems (QPD Engine, QFS Fraud Screen and Quillmere Help Assistant), an obligations matrix, controls, a draft impact assessment with a partly completed risk register, and two evidence items. All of them are drafts with deliberate gaps for you to find and complete.

## 6. The categoriser vendor's AI services addendum (Exercise 4b)

> **Fictional document.** The vendor, its product and every clause below are invented for teaching. The addendum is deliberately one-sided and contains drafting problems on purpose. It is not a model contract, and nothing in it is a statement about any real vendor's terms.

In November 2026 the vendor of QPD Engine's transaction categoriser, **Tallyfold Data B.V.** (fictional, established in the Netherlands), sent Quillmere an "AI Services Addendum" to its master services agreement, to be signed before the January 2027 renewal. The categoriser receives each applicant's open-banking transactions through an API and returns a category label per transaction ("rent", "salary", "gambling", "healthcare", "donations", "trade union dues" and about 80 others). QPD Engine builds income, expense and behaviour features from the labels.

**AI Services Addendum (extract)**

1. **Definitions.** "Customer Data" means transaction data submitted by Customer through the API and the labels returned. "Model" means Tallyfold's categorisation models as updated from time to time.
2. **Use of Customer Data.** Tallyfold may use Customer Data, in de-identified form, to train, improve and develop the Model and its other products and services, including for other customers.
3. **Model updates.** Tallyfold may update the Model at any time. Material changes will be described in release notes published on Tallyfold's website.
4. **Performance.** Tallyfold will perform the Services with reasonable skill and care. Tallyfold gives no warranty as to the accuracy or completeness of any label.
5. **Information.** On request, Tallyfold will provide a summary description of the Model, subject to Clause 11 (Confidentiality). Tallyfold does not disclose the sources of its training data or its evaluation results.
6. **Audit.** Customer may audit Tallyfold's compliance with this Addendum once per calendar year, on 60 days' notice and at Customer's cost, by reviewing Tallyfold's most recent independent assurance report.
7. **Security incidents.** Tallyfold will notify Customer of a Security Incident affecting Customer Data within seven (7) days of confirming it.
8. **Sub-processors.** Tallyfold may engage sub-processors. A current list is available on its website.
9. **Liability.** Tallyfold's total liability under the Agreement is limited to the fees paid by Customer in the three (3) months before the claim. Tallyfold is not liable for indirect or consequential loss, including regulatory fines, penalties and third-party claims.
10. **Location.** The Services are hosted in the European Union. Support may be provided from outside the European Union.
11. **Confidentiality.** Each party keeps the other's confidential information confidential, except as required by law.
12. **Suspension.** Tallyfold may suspend the Services immediately for non-payment or suspected misuse.
13. **Termination.** On termination, Tallyfold will delete Customer Data within 90 days. Label history is not provided.
14. **AI regulation.** Tallyfold is not a provider of a high-risk AI system and has no obligations under Regulation (EU) 2024/1689 towards Customer. Customer is solely responsible for its use of the labels.

## 7. A week of governance: the simulation injects (Exercise 6)

> **Fictional events.** Every event, message, person, partner, publication and authority letter below is invented for teaching. The partner Brightcart, the news site *Lantern Ledger* and the postcode cluster R-14 do not exist. The messages contain mistakes and gaps on purpose. Nothing here is a statement that any organisation is or is not legally compliant.

**Setting.** The week of Monday 15 May 2028. Chapter III, Sections 1-3 of the AI Act have applied to Annex III systems since 2 December 2027. For the simulation, assume these facts, which are fixed:

- Quillmere treats itself as QPD Engine's provider and as a deployer for its own lending. Its two retail partners deploy the system through the score API. Quillmere's licence status is still not stated in the file.
- **QPD Engine 2028.2**, the second-quarter retrain, went live on **Monday 24 April 2028**. Its test report (dated 20 April) shows results overall and by age band and country, not by postcode cluster.
- Quillmere completed a fundamental rights impact assessment for QPD Engine in **November 2027**. It has not been updated since. The file does not record whether its results were notified to a market surveillance authority.
- The log-retention change in the Week 6 remediation plan has **not** been made. Model inputs and outputs are kept for 30 days, application logs for 90 days, and both are deleted automatically.
- **Roles (all fictional):** the Chief Risk Officer is the accountable executive for QPD Engine under the accountability framework and has the authority to suspend it. The Head of Credit Risk owns the system day to day. There is also a Model Risk Lead, a Data Protection Officer, a Head of Legal, a Head of Communications and a Partner Manager. **You are the Head of AI Governance.** You coordinate the response and keep the decision log. You may recommend but not decide a suspension, and you speak for Quillmere to no one outside it without the Head of Communications and the Head of Legal.
- The instructions for use given to partners (extract): "QPD Engine estimates the 12-month probability of default of applicants for new unsecured instalment loans of EUR 500 to EUR 15,000. Recommended thresholds: approve below 4% PD; refer between 4% and 18%; decline above 18%. Not validated for revolving credit, for setting or changing credit limits of existing customers, or for applicants under 18."

### Inject 1: Monday 15 May, 09:10, a monitoring alert

The new sliced monitoring report (built after Exercise 4) sends its first weekly alert. In **postcode cluster R-14**, the approval rate has fallen from 38% (average over the four weeks before 24 April) to 19% (the three weeks since). Referrals to underwriters fell by a third, and automatic declines rose. All other clusters moved by less than three points. Default outcomes for the new cohort will not be observable for months. In R-14, 46% of applicants use the app in a language other than Dutch. The Model Risk Lead's first note: "Probably a mix shift after the April marketing campaign in that area, but we haven't checked."

### Inject 2: Tuesday 16 May, 11:30, an applicant writes

An applicant from R-14, declined automatically on 2 May 2028 (PD 19.4%), emails customer service:

> "Your email said I 'did not meet your lending criteria'. That is not a reason. Was this decided by a computer? I want a person to look at my application again, and I want to know what information you used and why it went against me. Your website chat told me the decision 'was made by our automated system and cannot be changed'. Is that true?"

### Inject 3: Wednesday 17 May, 14:00, the partner's data

The Partner Manager forwards API analytics for **Brightcart B.V.** (fictional retail partner). Since March, Brightcart has approved its "loyalty members" at checkout up to 25% PD. Since early April it has also sent about 40,000 batch calls each night for its existing customers. On a call, Brightcart confirmed that it uses the PD to raise or lower the credit limits on those customers' existing accounts. Brightcart's message ends: "It's your model and your thresholds, so the AI Act side is yours."

### Inject 4: Thursday 18 May, 08:45, a journalist calls

A reporter from *Lantern Ledger* (fictional news site) emails the press office, with a screenshot of an internal chat message dated Tuesday 9 May from a Quillmere data scientist:

> "R-14 is getting hammered since the retrain. Raised it with my lead yesterday, told to keep it quiet until the board on 30 May."

The reporter asks for comment by **16:00 today** on two questions: does Quillmere's algorithm discriminate against residents of R-14, many of whom are recent immigrants; and did management suppress an internal warning?

### Inject 5: Friday 19 May, 10:00, a letter from the authority

A letter arrives from the national authority acting as market surveillance authority for QPD Engine. It refers to a complaint lodged on 9 May by a person declined in April, and to "information received". Within **ten working days (by Friday 2 June 2028)** it asks for:

1. the technical documentation for QPD Engine 2028.2, including the test results for the April retrain;
2. the logs of every application from cluster R-14 decided between 24 April and 19 May 2028;
3. the fundamental rights impact assessment and evidence of its notification;
4. the instructions for use given to the retail partners;
5. a description of how an automatically declined applicant can obtain review by a person.

The letter states that the authority is considering whether the system presents a risk to fundamental rights.
