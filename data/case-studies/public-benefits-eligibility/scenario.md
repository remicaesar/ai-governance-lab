---
id: public-benefits-eligibility
title: "Velderhaven Social Services (fictional): AI in eligibility for public assistance"
status: example
fictional: true
asOf: "2026-11-17"
order: 4
summary: "A municipality pre-assesses applications for income support and scores recipients for overpayment investigations: Annex III point 5(a), the deployer's fundamental rights impact assessment under Article 27, explanation rights and GDPR Article 22 in public administration."
---

> **Fictional scenario.** Velderhaven, its social services department, staff, supplier and data are invented for teaching. Velderhaven is a fictional municipality in an unnamed EU Member State; national law is deliberately left out of the file. Nothing here describes a real public body or product. Nothing in this case is a statement that any organisation is or is not legally compliant, and no checklist here is a certification.

## 1. The organisation

The **Velderhaven Municipal Social Services department** (fictional) administers income support and a housing allowance for a city of about 210,000 people, under national social-assistance legislation. It receives some 26,000 applications a year and pays around 14,000 households each month. In 2025 it procured two systems from a GovTech supplier (fictional, not named in the file) to cope with a 30% rise in applications.

## 2. The systems

| Element | Velderhaven Eligibility Assistant (fictional) | Velderhaven Overpayment Risk Score (fictional) |
|---|---|---|
| Purpose | Pre-assess each application for income support and housing allowance. | Rank current recipients by the likelihood that they are being overpaid, to select cases for investigation. |
| How it works | Checks the application against registry data (income, tax, housing, household composition) and a model trained on 2018–2024 decisions. "Clear" applications are approved automatically. Applications missing documents are refused automatically after 21 days. Everything else goes to a caseworker with a recommendation and a confidence score. | A model trained on past investigation outcomes scores every recipient monthly. Investigators open cases for the top 5%. An investigation can lead to the benefit being reduced, stopped or reclaimed. |
| Inputs | Application form, national registry data, previous applications. Nationality is not an input; postcode, household composition and language of correspondence are. | Payment history, household changes, registry mismatches, postcode, previous investigations. |
| Human review | Caseworkers decide routed cases; they follow the recommendation in about 93% of cases. Automatic approvals and automatic refusals are not reviewed. | Investigators decide what to do after an investigation; they see the score and its "top factors". |
| Information to applicants | Decision letters cite the legislation but do not mention the system. | Recipients are not told that a score selected them. |
| Assessment so far | A DPIA was completed in 2025, before go-live, for both systems together. | Covered by the same DPIA. |

## 3. Initial analysis (prepared by the project board)

> This internal note is part of the case. It contains gaps and errors on purpose. Do not treat it as correct.

1. "The supplier is the provider and carries the AI Act obligations. We only need to follow its instructions."
2. "Our 2025 DPIA is the fundamental rights impact assessment; that box is ticked."
3. "The overpayment score is fraud detection, and fraud detection is exempt from the high-risk list."
4. "Caseworkers take the decisions, so Article 22 GDPR does not apply."
5. "Nationality is not an input, so the models cannot discriminate on nationality."
6. "There is nothing to do before 2 December 2027."

## 4. Facts you may need to request

The national legal basis for automated processing in social assistance and what it requires; whether the supplier placed the systems on the market before the high-risk application date and whether they have been modified since; the supplier's instructions for use; the appeal route and how many automatic refusals were appealed and reversed; approval and investigation rates by postcode, household type and language of correspondence; whether any national or EU database registration has been done; what the investigators are told the "top factors" mean.

## 5. What is in the Compliance Lab

The department's organisation record; both systems; a draft obligations matrix, some of whose bases are UNVERIFIED because the library has not verified the cited provision; four controls, one of which is claimed for two different legal duties; impact assessments with a partly completed risk register; and two evidence items.
