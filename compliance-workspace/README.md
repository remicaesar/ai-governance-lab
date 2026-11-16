# compliance-workspace/

Files that accompany the Compliance Lab records (which live in SQLite). Use only fictional or anonymised material: this folder is version-controlled. Client material belongs in a client matter (`<data>/matters/<slug>/files/`, outside the repository by default; see `docs/ARCHITECTURE.md` "Data locations") or in the plugin's matter folder — see `docs/MATTERS.md`.

- `ai-inventories/` — e.g. `ai-systems.yaml` from `/ai-governance-legal:ai-inventory` before import.
- `risk-assessments/` — screening notes, plugin `reg-gap-analysis` / `policy-diff` outputs (with provenance).
- `impact-assessments/` — AIA / PIA / DPIA drafts (plugin or manual), reviewed before their content is entered in the app.
- `controls/`, `policies/` — control designs and internal policy drafts.
- `evidence/` — fictional evidence samples referenced from controls.
- `audit-reports/` — exported draft audit reports.

Everything here is a draft for human review; nothing here certifies compliance.
