# CycloneDX 1.6 JSON schema (vendored for tests)

The official CycloneDX 1.6 JSON schema and the two schemas it references,
copied unchanged from the CycloneDX specification repository at tag `1.6.1`
(the 1.6 errata release; `specVersion` stays `1.6`):

| File | Source | SHA-256 |
|---|---|---|
| `bom-1.6.schema.json` | https://raw.githubusercontent.com/CycloneDX/specification/1.6.1/schema/bom-1.6.schema.json | `efc54d749e32a6e16abd19394b80b4c67d846e12c782e04505130375f94ea541` |
| `spdx.schema.json` | https://raw.githubusercontent.com/CycloneDX/specification/1.6.1/schema/spdx.schema.json | `c41917196639055e9f9670811bac23ef777732144f3ff5a2f39686f61580dbe6` |
| `jsf-0.82.schema.json` | https://raw.githubusercontent.com/CycloneDX/specification/1.6.1/schema/jsf-0.82.schema.json | `8bae002c25e723db7ee1f26afde680ae1a2b1a8f6b4b4b0fd65dc3becb090aae` |
| `LICENSE` | https://raw.githubusercontent.com/CycloneDX/specification/1.6.1/LICENSE | `6c29f22a4a7385285c6f579ec9f33c5e989f00739d6b257243a0b082ec9447ae` |

Fetched 2026-12-03. The schemas are published under the Apache License 2.0
(`LICENSE`, and the schema's own `$comment`). They are used only by the
tests, through `tests/unit/aibom-schema.ts`, to validate every AI-BOM the
lab produces (docs/AIBOM.md). Do not edit them: replace
them with a newer official copy and update this table.
