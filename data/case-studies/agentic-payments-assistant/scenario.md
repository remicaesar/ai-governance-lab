---
id: agentic-payments-assistant
title: "Tidewren Labs (fictional): a household assistant that pays bills on its own"
status: example
fictional: true
asOf: "2026-11-17"
order: 3
summary: "A consumer app's AI agent reads bills from the user's inbox and pays them through a payment partner, built on a third-party general-purpose model: the AI value chain, Article 50, prompt injection, payment liability and the US payments and FTC pointers."
---

> **Fictional scenario.** Tidewren Labs, its app, staff, partners and data are invented for teaching. Nothing here describes a real company, product or model vendor. Nothing in this case is a statement that any organisation is or is not legally compliant, and no checklist here is a certification.

## 1. The organisation

**Tidewren Labs Oy** (fictional) is a Finnish start-up with 45 staff. Its app, **Tidewren Errands**, is a household-admin assistant for consumers in Finland, Sweden and the Netherlands, with a small US pilot (about 2,000 users) that started in 2026. Users connect their email account and their bank account; the assistant then finds bills, pays them, books appointments and cancels unwanted subscriptions. Tidewren charges EUR 6 a month.

Tidewren does not hold a payment licence. Payments are initiated through a licensed payment-initiation partner in the EU and, in the US pilot, through a bank-data aggregator and a payments partner. Tidewren's terms of service say the user "authorises Tidewren to act on their behalf".

## 2. The system: "Tidewren Errands Agent"

| Element | Description |
|---|---|
| Model | A general-purpose large language model from a vendor established outside the EU, called through the vendor's API with tool use. Tidewren writes the system prompt and the tools; it has not fine-tuned the model. The vendor's model version changes without notice. |
| Tools | Read the user's inbox; extract amount, due date, payee and IBAN or account number from bills; initiate a payment; read and write the user's calendar; open merchant websites through a browser tool to cancel subscriptions. |
| Autonomy | Recurring payees under EUR 150 are paid automatically on the due date. New payees, and amounts above EUR 150, need the user to tap "approve" in the app. The approval screen shows payee name and amount, not the account number. |
| Reversibility | EU instant and standard credit transfers generally cannot be recalled by the payer once executed; recall depends on the payee bank. US pilot payments are ACH debits from the user's account. |
| Oversight | A per-user "pause" switch. A global switch to disable the payment tool exists in code; it has never been tested. |
| Interface | The chat window is headed "Tidewren assistant". Emails the agent drafts to merchants are sent from the user's address and are not marked as AI-generated. |
| Logs | Tool calls are logged for 30 days. Model inputs and outputs are not kept. |
| Incidents so far | In September 2026 a user received an email that looked like an invoice from their energy supplier, with text telling "the assistant" that the supplier's bank details had changed. The agent added the new account as a payee; the user approved a EUR 212 payment without noticing the account number. |

## 3. Initial analysis (prepared by Tidewren's CTO)

> This internal note is part of the case. It contains gaps and errors on purpose. Do not treat it as correct.

1. "We only call the vendor's API. The vendor is the AI Act provider; we are just a deployer."
2. "The assistant is not high-risk, so the AI Act has nothing for us."
3. "Users authorise every payment when they connect their bank, so wrong payments are their problem."
4. "Prompt injection is a model problem; the vendor has to fix it."
5. "We do not store emails, so data protection is light for us."
6. "The vendor signed the General-Purpose AI Code of Practice, so we can rely on that."

## 4. Facts you may need to request

What the vendor's terms say about using customer data for training and about model changes; whether the vendor supplied documentation for downstream providers; what the payment partner's contract allocates for unauthorised or mistaken payments; whether users are told they are talking to an AI and that emails are AI-drafted; how many automatic payments run each month and how many went to a new account; whether the agent can add payees without approval; what the September incident cost and who paid it; whether US pilot users are told anything different.

## 5. Pointers outside the library (not verified)

These are named **from memory** as starting points. They are not in the library and have not been checked: find the official text, add each one to the library as UNVERIFIED, and verify the provisions you rely on before you cite them.

- EU payment services law on payment initiation services and on unauthorised and incorrectly executed payment transactions.
- US: the Electronic Fund Transfer Act and Regulation E (unauthorised transfers and error resolution); Section 5 of the FTC Act (unfair or deceptive acts or practices, including claims about AI); whether any state money-transmission licensing question arises for the US pilot.

## 6. What is in the Compliance Lab

Tidewren's organisation record; the agent's inventory record with its agentic fields and components; a draft obligations matrix; four controls, one of them linked to nothing; a draft impact assessment with a risk register in which one risk is recorded as treated by a control that does not treat it; and two evidence items, one of which does not cover the agent at all.
