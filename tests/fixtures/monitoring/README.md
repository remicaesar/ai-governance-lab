# Recorded discovery fixtures

Responses recorded on 2026-11-17 from the official endpoints with the user agent
`ai-governance-lab source check (local)`, so the discovery tests run offline.
CI never touches the network.

| File | Recorded from | Notes |
|---|---|---|
| `federal-register-search-trimmed.json` | `https://www.federalregister.gov/api/v1/documents.json?conditions[term]="artificial intelligence"&conditions[publication_date][gte]=2026-10-18&…` (the adapter's query) | Trimmed to five of the 28 results (three about AI in the title or abstract, two that mention it only in the full text); `count` and `total_pages` adjusted and `next_page_url` removed. US federal works. |
| `govuk-search-since-2026-10-18.json` | `https://www.gov.uk/api/search.json?q=artificial intelligence&filter_organisations[]=…&filter_public_timestamp=from:2026-10-18&…` (the adapter's query) | All eight results; each organisation reduced to its title, slug and link, and search-engine diagnostics (`es_cluster`, `aggregates`, suggestions) removed. Open Government Licence. |
| `cellar-sparql-since-2024-01-01.json` | `https://publications.europa.eu/webapi/rdf/sparql?query=…` (the adapter's query for 32024R1689 since 2024-01-01) | Unmodified. |
| `resmi-gazete-20261008.htm` | `https://www.resmigazete.gov.tr/eskiler/2026/10/20261008.htm` | Unmodified (windows-1254). Lists a decision of the Kişisel Verileri Koruma Kurulu. |
| `resmi-gazete-20261117.htm` | `https://www.resmigazete.gov.tr/eskiler/2026/11/20261117.htm` | Unmodified (windows-1254). No item matches the adapter's terms. |
