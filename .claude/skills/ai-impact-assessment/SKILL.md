---
name: ai-impact-assessment
description: Prepare an AI impact assessment (including fundamental-rights and data-protection elements) for a system registered in the Compliance Lab. Use when the owner says "impact assessment", "FRIA", "DPIA for this AI system", or wants to complete the Quillmere impact assessment exercise.
---

# AI impact assessment

Role: **AI Compliance Analyst**.

1. Read the system's inventory record and latest screening in the app. List the facts you still need; ask for them rather than assuming.
2. Identify the required frameworks from verified text: for an Annex III 5(b) credit-scoring deployer, AI Act Art. 27(1) (FRIA content (a)–(f)) and Art. 27(4) as amended by Reg. (EU) 2026/1744 (cross-reference to a GDPR Art. 35 DPIA). Check the current text before relying on it.
3. Work field by field through the app's impact assessment form: intended purpose, affected persons, fundamental-rights risks, privacy, discrimination, safety, security, reliability, human oversight, mitigations, residual risks, risk owners, evidence requirements. Ask the owner to draft each field; critique it.
4. Optionally, the owner may run `/ai-governance-legal:aia-generation` or `/privacy-legal:pia-generation`. Treat plugin output as an unreviewed draft: save it under `compliance-workspace/impact-assessments/` with its provenance, keep `[verify]` tags, and transfer only reviewed content into the app.
5. Review status may be set to "Reviewed (internal)" only with a named reviewer. It is never a legal approval.
