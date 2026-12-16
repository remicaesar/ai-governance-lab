# Recorded source fixtures

Responses recorded on 2026-11-17 from the official endpoints with the user agent
`ai-governance-lab source check (local)`, so the source-refresh tests run offline.
CI never touches the network.

| File | Recorded from | Notes |
|---|---|---|
| `federal-register-request-access.html` | `https://www.federalregister.gov/documents/2025/01/31/2025-02172/…` (the HTML document page) | HTTP 200, 10,595 bytes: the "Request Access" block page. Per-request CSRF token and nonces replaced by `REDACTED`. |
| `federal-register-2025-02172.json` | `https://www.federalregister.gov/api/v1/documents/2025-02172.json` | Unmodified (US federal work). |
| `federal-register-2025-02172.txt` | the document's `raw_text_url` | Unmodified (US federal work). |
| `govuk-ai-opportunities-action-plan.json` | `https://www.gov.uk/api/content/government/publications/ai-opportunities-action-plan` | Unmodified (Open Government Licence). |
| `ecfr-title-12-part-1005-trimmed.json` | `https://www.ecfr.gov/api/versioner/v1/versions/title-12.json?part=1005` | Trimmed to the last six versions. |
| `unesco-request-rejected.html` | the UNESCO recommendation page in the library | HTTP 200, 245 bytes: "Request Rejected". Support id replaced by `REDACTED`. |
| `celex-32024R1689-excerpt.xhtml` | `https://publications.europa.eu/resource/celex/32024R1689` (`Accept: application/xhtml+xml`, `Accept-Language: en`) | Trimmed to Article 113, the end of the enacting terms and Annex III; reuse permitted (Commission Decision 2011/833/EU). |

Tests derive "changed" versions from these files by editing a copy in memory.

`ecfr-title-12-part-1002.json` is the unmodified response retained by the 7 December 2026 weekly refresh, retrieved again unchanged on 17 December. Its latest amendment is 21 July and latest issue is 30 November, and `content_versions` includes the 30 November `substantive: false` republication entry for Appendix F to Part 1002. Removing that entry and restoring `meta.latest_issue_date` to `2026-07-21` reproduces the 29 November historical hash in `data/seed/source-checks.json`; tests derive republication cases in memory from this response.

`tls/` contains a fictional test chain for loopback TLS tests: the server sends only `leaf.pem`, signed by an intermediate omitted from its response. `test-ca.pem` holds the test root and intermediate; `leaf.key` is a public, test-only private key. `wrong-name.pem` uses the same key and issuer but covers only example.org. These certificates expire in December 2036. No production key or certificate is used in these tests.
