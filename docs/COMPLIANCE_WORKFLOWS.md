# Compliance workflows

All compliance work in this application is a teaching and drafting exercise on fictional organisations. No output is a certification, an audit opinion or a statement that an organisation is compliant.

## End-to-end workflow in the Compliance Lab

1. **Organisation** — create a fictional organisation (Compliance Lab page).
2. **AI system inventory** — register the system: name, purpose, organisation, jurisdiction, model type, provider, intended users, data categories, deployment context, decision-making role, human oversight, lifecycle stage, responsible owner, documentation.
3. **Regulatory classification** — run the Risk Assessment Wizard (`/compliance/wizard`). It covers applicability, AI Act role analysis, prohibited-use screening (Art. 5 including the 2026 points (ba)–(bb)), high-risk screening (Art. 6(1)/Annex I, Art. 6(2)/Annex III, Art. 6(3) derogation and the profiling carve-out), transparency (Art. 50), GPAI considerations, privacy (GDPR Arts. 22, 9, 35), and consumer-credit rules (CCD2 Art. 18). "Not known" is always allowed and becomes an outstanding factual question; any unknown on a decisive question makes the result "undetermined". Results are indications with references, saved with the ruleset version (`aia-screening-2026-11-01`).
4. **Impact assessment** — intended purpose, affected persons, fundamental-rights risks, privacy, discrimination, safety, security, reliability, human oversight, mitigations, residual risks, risk owners, evidence requirements, review status. "Reviewed (internal)" requires a named reviewer and is not a legal approval.
5. **Obligations matrix** — legal source (library record), provision, obligation, actor, applicability rationale, required controls, evidence, control owner, implementation status, deadline, verification status of the legal basis, open question. An obligation's basis cannot be VERIFIED unless its source is.
6. **Control register** — description, purpose, related obligation, owner, testing method, evidence, review date, status (design / implemented / tested / ineffective).
7. **Gap analysis** — mechanical comparison of recorded obligations and controls: no control, controls without evidence, controls at design stage or ineffective, unresolved questions, unclear status, unverified legal basis, missing owners, untested or orphan controls. It cannot find what was never recorded.
8. **Draft audit report** — scope, assumptions, screening summary, findings, evidence, risk assessment, obligations summary, recommendations, limitations, items requiring independent legal review, sources. Exported as Markdown.

## The seeded scenario

`data/case-studies/fintech-credit-scoring/` — Quillmere Credit B.V. (fictional), consumer lender in NL/BE/DE, "QPD Engine" gradient-boosted credit model with automatic approve/decline thresholds, a middle-band underwriter queue, a vendor transaction categoriser, a vendor fraud model, a generative-AI chat assistant and a partner score API. The compliance team's flawed initial analysis (seven statements) is the basis of the Week 1 issue-spotting exercise. Thirteen draft obligations cite verified provisions where possible (AI Act Arts. 3, 4 as replaced, 6/Annex III 5(b), 26, 27, 50, 86; GDPR Arts. 15(1)(h) and 22 with CJEU C-634/21 and C-203/22; CCD2 Art. 18); the provider-obligations row (Art. 16) is UNVERIFIED because Art. 16 was not re-read in the verification run. Four controls are seeded with deliberate gaps.

## Using the Claude for Legal plugins with this project

Plugins run inside Claude Code; they are not imported into the web application. Installed here (checked 2026-11-01 in `~/.claude/plugins/installed_plugins.json`): `ai-governance-legal`, `regulatory-legal`, `privacy-legal`, `corporate-legal` (all 1.0.2, marketplace `claude-for-legal`). Not installed: `law-student`.

| Plugin | Useful skills (from its own README) | How output enters this project |
|---|---|---|
| ai-governance-legal | `ai-inventory`, `use-case-triage`, `aia-generation`, `vendor-ai-review`, `reg-gap-analysis`, `policy-monitor` | `ai-inventory` writes `ai-systems.yaml` (fields: id, name, owner, description, status, eu_nexus, role, role_basis, tier, tier_basis, obligations_note, next_review). Import it on the Compliance Lab page: systems are created with `origin = plugin-import` and a provenance note; role/tier text is kept as documentation, not as a classification. Save AIAs as Markdown in `compliance-workspace/impact-assessments/`. |
| privacy-legal | `use-case-triage`, `pia-generation`, `dpa-review`, `reg-gap-analysis` | Save reviewed PIA/DPIA drafts in `compliance-workspace/impact-assessments/`; cross-reference from the system's impact assessment (AI Act Art. 27(4) as amended allows cross-references to the DPIA). |
| regulatory-legal | `reg-feed-watcher`, `policy-diff`, `gaps`, `policy-redraft`, `comments` | Save digests and diffs in `compliance-workspace/risk-assessments/`; enter dated developments manually in the Policy Observatory with their official source. |
| law-student (not installed) | `socratic-drill`, `irac-practice`, `study-plan`, `legal-writing`, `flashcards`, … | Would complement the Academy's Socratic method. Install only with the owner's approval: `/plugin install law-student@claude-for-legal`, then restart Claude Code and run `/law-student:cold-start-interview`. The application works fully without it. |

### Compatible output schemas

- **AI inventory**: import accepts the `ai-governance-legal` `ai-systems.yaml` format above; export the app's inventory via the full JSON backup (`aiSystems` table).
- **Impact assessments**: the app's fields map to the AIA/PIA headings (purpose, affected persons, risks by category, mitigations, residual risk, owners, evidence, review status).
- **Risk classifications**: stored as `{ answers, result, rulesetVersion }`; `result` carries applicability, roles, prohibited flags, high-risk route and date, transparency, GPAI, privacy, sectoral findings and outstanding questions, each with a provision reference.
- **Regulatory gap analyses**: `gapAnalysis()` returns `{ kind, severity, message, obligationId?, controlId? }[]`, included in the audit report.
- **Research briefs**: Research Studio Markdown export; policy brief template at `research/policy-briefs/TEMPLATE.md`.

### Provenance rules

Keep the plugin's `[verify]` tags; record the plugin name, skill and date in the provenance note; treat content as unreviewed draft until a human has checked the cited law.
