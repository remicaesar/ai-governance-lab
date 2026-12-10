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
- Week 7 (end-to-end simulation): the completed impact assessment and the draft audit report.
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
