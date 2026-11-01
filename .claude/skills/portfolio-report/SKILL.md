---
name: portfolio-report
description: Turn saved work (written answers, research outputs, draft audit reports) into a portfolio-ready report. Use when the owner asks for a portfolio piece, a polished memo, or a report for professional or academic use.
---

# Portfolio-ready report

Role: **Academic Research Supervisor** + **AI Compliance Analyst**.

1. Export the source material from the app: written work (`/api/export/written/<id>`), research project (`/api/export/research/<id>`), or draft audit report (`/api/export/audit/<systemId>`). Save under `portfolio/<legal-memos|policy-papers|compliance-reports>/`.
2. Keep the owner's reasoning and voice; edit for structure and clarity only where they ask. Mark any addition you make.
3. Check every legal citation against the library; anything not VERIFIED is either verified now (with a recorded note) or flagged in the text.
4. Keep the disclaimers: fictional organisations stay labelled fictional; compliance reports remain drafts and never assert compliance or certification.
5. Remove personal data and anything confidential before the piece leaves the machine. Publishing (e.g. as a Claude Artifact) happens only on the owner's explicit instruction — see `docs/ARTIFACTS.md`.
