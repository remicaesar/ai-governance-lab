---
id: employment-screening
title: "Corvane Talent (fictional): AI screening of job applicants in the EU and the US"
status: example
fictional: true
asOf: "2026-11-17"
order: 2
summary: "A recruitment outsourcer ranks applications and scores video interviews for employers in Ireland, Germany, New York City and Illinois: Annex III point 4, the emotion-recognition prohibition, GDPR Article 22 and the US local and state pointers."
---

> **Fictional scenario.** Corvane Talent, its clients, staff, systems and data are invented for teaching. Nothing here describes a real company or product. Nothing in this case is a statement that any organisation is or is not legally compliant, and no checklist here is a certification.

## 1. The organisation

**Corvane Talent Ltd** (fictional) is a recruitment-process outsourcer registered in Ireland, with about 300 staff. It runs high-volume hiring for retail, logistics and contact-centre employers: it writes and places the job advertisements, receives the applications, screens them, runs first-round interviews and hands a shortlist to the client employer, which makes the offer. Clients are in Ireland and Germany; since 2025 a US subsidiary also hires for clients' sites in **New York City** and **Illinois**. Roughly 400,000 applications a year pass through its systems.

Corvane is not the employer of the candidates it screens. Its contracts say the client "retains all hiring decisions"; they say nothing about AI.

## 2. The systems

| Element | Corvane Rank (fictional) | Corvane Interview Insight (fictional) |
|---|---|---|
| Purpose | Ranks every application against the job advertisement and the client's "must-have" criteria. | Analyses one-way video interviews that candidates record at home. |
| Model | Built in-house: a ranking model trained on 2021–2025 hiring outcomes (who was shortlisted and hired), over text embeddings from a third-party general-purpose model. | Licensed from a vendor (fictional, established outside the EU). Transcribes answers, then scores "communication", "problem solving" and "enthusiasm"; "enthusiasm" is computed from tone of voice and facial expression. |
| Output | A score from 0 to 100 and a rank. Recruiters see the top 30 for each vacancy. Applications ranked below 30 receive an automatic rejection email after 14 days unless a recruiter has opened them. | Three scores and a highlights reel. Recruiters see the scores next to the video. |
| Human review | Recruiters handle about 60 vacancies each; most never open an application outside the top 30. | Recruiters watch the video for the top 10 by score; candidates below are rejected with the Rank rejection email. |
| Features | CV text, years of experience, gaps in employment, distance from the site, education, "culture fit" keywords supplied by clients. | Speech, facial video, answer transcript. |
| Monitoring | Monthly time-to-hire and recruiter satisfaction. No monitoring of outcomes by sex, age, disability or nationality. | The vendor ran a bias review in 2024 and supplied a two-page summary. |

## 3. Initial analysis (prepared by Corvane's Head of Legal Operations)

> This internal note is part of the case. It contains gaps and errors on purpose. Do not treat it as correct.

1. "Rank only produces a shortlist; recruiters make the decisions, so it is not a high-risk system."
2. "We are a service provider to the employers. The AI Act duties fall on them, not on us."
3. "Interview Insight measures enthusiasm, not emotions, so the ban on emotion recognition does not apply."
4. "Candidates consent in the application form, which covers everything we do under the GDPR."
5. "Our US clients are covered: the vendor did a bias audit in 2024."
6. "None of the AI Act applies to us before December 2027."

## 4. Facts you may need to request

Who sets the ranking criteria and the cut-off of 30; whether any automatic rejection is ever reviewed; whether Interview Insight infers anything from facial expressions or voice beyond what the vendor's marketing says; where the vendor is established and whether it places the tool on the EU market; whether the German clients have works councils and what they were told; whether candidates are told that an automated tool is used, and when; how many New York City and Illinois candidates are screened, and by which tool; whether Corvane's US subsidiary is ever the employer of record.

## 5. Pointers outside the library (not verified)

These US instruments are named **from memory** as starting points. They are not in the library and have not been checked: find the official text, add each one to the library as UNVERIFIED, and verify the provisions you rely on before you cite them.

- New York City Local Law 144 of 2021 on automated employment decision tools, and the city's implementing rules (bias audits and candidate notices).
- The Illinois Artificial Intelligence Video Interview Act, and the 2024 amendment of the Illinois Human Rights Act on the use of AI in employment decisions.

## 6. What is in the Compliance Lab

Corvane's organisation record, both systems, a draft obligations matrix (some bases are recorded as UNVERIFIED because the library has not verified the cited provision), four controls, a partly completed impact assessment and risk register for each system, and two evidence items. The records contain deliberate gaps: controls without testing or evidence, a control that rests on candidate consent, unscored risks and a voluntary framework recorded next to legal duties.
