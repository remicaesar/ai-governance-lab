# Artifacts: local tools vs publishable Claude Artifacts

Two distinct concepts.

## 1. Local interactive tools (implemented)

They run inside this Next.js application, need no API key, and save to the local database.

| Tool | Route | Saves |
|---|---|---|
| EU AI Act Explorer | `/tools/ai-act-explorer` | Personal notes per article (`act_article_notes`). Headings and amendment flags come from `data/frameworks/eu-ai-act-structure.json`, generated from the Official Journal texts by `scripts/extract-ai-act-structure.ts`. No provision text is reproduced. |
| AI Risk Assessment Wizard | `/compliance/wizard` | Screening answers and result (`classifications`). |
| Jurisdiction Comparison Matrix | `/policy/matrix` | User comparison entries (`comparison_entries`, UNVERIFIED). |
| Regulatory Timeline | `/policy/timeline` | Reads `regulatory_developments` (add entries in the Policy Observatory). |
| Learning Progress Visualization | `/progress` | Self-ratings (`competency_self_ratings`). |

## 2. Publishable Claude Artifacts (documented, not exercised)

A Claude Artifact is a standalone web page published from a Claude session to claude.ai. Facts relied on here come from the Artifact tool documentation available in the Claude Code session that built this project (2026-11-01):

- Artifacts are published from a local HTML file by asking Claude (in Claude Code) to publish it; they are **private by default**, and the owner chooses whether to share the link.
- A published Artifact **cannot read local files, this SQLite database or the local Next.js server**. Any data it shows must be embedded in the page (or uploaded as an artifact asset) at publish time.
- There is **no automatic synchronisation** between this application and a published Artifact. Republishing replaces the page.
- Pages must load external scripts only from approved CDNs and must not embed credentials.
- Pages that would impersonate a real organisation or person, or present fabricated records as genuine, are not published.

### Supported data flow

```
SQLite ──(Artifact Studio: sanitized JSON export, public reference data only)──> artifacts/exports/*.generated.json
      ──(Claude Code builds a self-contained HTML page from that file)──> artifacts/specifications/<name>.html
      ──(owner asks Claude to publish it)──> https://claude.ai/... (private link)
      ──(owner pastes the URL into the specification)──> artifact_specs.publication_url
```

Sanitized exports (`/api/export/artifact/<key>`): `ai-act-structure`, `comparison-matrix`, `regulatory-timeline`, `curriculum-outline`. They never include progress, notes, written work, journal entries or compliance records (unit-tested).

### Steps

1. In the app, open **Tools & Artifacts**, store a specification (title, base tool, data export, description; tick "contains personal data" if it does — such specs cannot record a publication URL).
2. Download the sanitized export and save it under `artifacts/exports/` (generated files are git-ignored).
3. In Claude Code in this project: "Build a self-contained HTML page from `artifacts/exports/<file>` following the specification '<title>' and save it to `artifacts/specifications/<name>.html`."
4. Review the page locally (open the file in a browser). Check it contains nothing confidential.
5. Only if you want it published: "Publish `artifacts/specifications/<name>.html` as an Artifact." Claude returns a private claude.ai URL.
6. Paste the URL into the specification row in the Artifact Studio.

## Status in this release

Artifact publication was **not tested**: the build brief for this project prohibited publishing any Artifact, so no Artifact was published and no publication URL exists. The local interactive equivalents above are implemented and tested.
