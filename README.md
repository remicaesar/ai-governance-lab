# AI Governance Lab

A local-first, single-user environment for graduate-level study, research and applied practice in AI regulation, public policy, governance and compliance. It runs entirely on your machine (Next.js + SQLite), needs no API key and sends no data anywhere.

> Compliance outputs in this application are drafts for human review — never certifications or statements that any organisation is compliant. Seeded organisations are fictional.

## Features (what actually works in this release)

| Module | Working now |
|---|---|
| **Learning Academy** | Eight-week intensive (Week 1 full; Weeks 2–8 outlines with source indexes), seven long-term tracks, three substantive Week 1 lessons with diagnostic/Socratic questions, readings with verification badges and "read" tracking, provisions tables, written exercises, deterministic quizzes (answer-key grading, every attempt stored), notes, completion, study sessions and a learning journal. |
| **Research library** | 45 seeded source records (EU, UK, US, Türkiye, international, academic) with recorded verification evidence; search, tag/type/jurisdiction/status filters; detail pages; notes and annotations; citation records; links to lessons; manual verification workflow; outdated-source warnings from recorded dates; JSON import (always UNVERIFIED) and export. |
| **Compliance Lab** | Fictional EU fintech credit-scoring case (Quillmere Credit, "QPD Engine") with issue-spotting exercise, rubric and sources; AI system inventory; organisation/system registration; EU AI Act screening wizard; impact assessment; obligations matrix (13 seeded rows); control register; mechanical gap analysis; draft audit report (Markdown export); import of the `ai-governance-legal` plugin's `ai-systems.yaml`. |
| **Policy Observatory** | Jurisdiction explorer (EU/UK/US/TR), comparison matrix with law/proposal/guidance/interpretation labels and sources, 34 dated developments, regulatory timeline, manual "add development" workflow with stakeholder and impact notes, and a monitoring-adapter interface that is explicitly **not implemented**. |
| **Research Studio** | Project template (question → scope → sources → literature review → argument → methodology → outline → draft → review → final), linked library sources with reading status, notes, milestones, versioned drafts, reviewer feedback, Markdown export. |
| **Progress** | Week completion chart, 14-day activity, assessed (objective questions) vs self-reported competency kept separate, revision areas, completed-work history. Nothing is pre-filled. |
| **Tools & Artifact Studio** | Local tools: EU AI Act Explorer, Risk Assessment Wizard, Comparison Matrix, Regulatory Timeline, Progress Visualization. Sanitized JSON exports, Artifact specifications, manual publication-URL tracking, and publication instructions. The app never publishes anything. |
| **Portfolio & data** | Written work list and per-item Markdown export, research and audit exports, full JSON backup, SQLite online backup script, journal export for Claude Code. |

## Requirements

- Node.js ≥ 20.9 (built and tested with Node 22.23.1, npm 10.9.8 on macOS / Apple silicon)
- No database server, Docker, cloud service or API key
- Optional for end-to-end tests: Google Chrome installed (Playwright uses `channel: "chrome"`)

## Installation and launch

```bash
cd ~/Desktop/Projects/ai-governance-lab
npm install
npm run dev            # http://127.0.0.1:3000  (Ctrl+C to stop)
```

Production mode:

```bash
npm run build
npm run start          # http://127.0.0.1:3000
```

The database is created on first request at `data/local/aigl.sqlite`; migrations and reference data are applied automatically (or run `npm run db:setup`). The server binds to `127.0.0.1` only. Set `AIGL_DB_PATH` to use a different database file (see `.env.example`).

## Checks

```bash
npm run typecheck
npm run lint
npm test               # Vitest unit tests
npm run build && npm run test:e2e   # Playwright: first user journey, restart persistence, route sweep
```

## Directory architecture

```
app/                   Next.js App Router pages, server actions (app/actions) and export routes (app/api/export)
components/            UI: layout, navigation, learning, compliance, visualizations, ui
lib/
  db/                  Drizzle schema, database open/migrate, reference seed
  models/              Controlled vocabularies (taxonomy)
  services/            Business logic (progress, library, compliance, policy, research, artifacts, reports,
                       disabled model service, not-implemented monitoring adapters)
  assessment/          Deterministic grading, competency analytics, AI Act screening ruleset
  content/             Curriculum and case-study loaders (Zod-validated)
  validation/          Zod schemas
  exports/             Markdown export builders
data/
  curriculum/          tracks.json, weeks.json, lessons/*.md, quizzes/*.json
  case-studies/        fictional fintech case (scenario, seeded records, exercises)
  jurisdictions/       comparison matrix seed
  frameworks/          EU AI Act structure (generated from the Official Journal texts)
  seed/                sources.json, developments.json
  local/               the SQLite database (git-ignored)
drizzle/               SQL migrations
knowledge-base/  research/  compliance-workspace/  artifacts/  portfolio/  progress/
                       Human-editable working folders (see each README)
scripts/               db-setup, backup, journal-export, check-source-urls, extract-ai-act-structure
tests/unit, tests/e2e  Vitest and Playwright
docs/                  Architecture, curriculum, source policy, workflows, artifacts, roadmap, development log
.claude/skills/        Project skills for Claude Code
```

## Data management

- **Single source of truth**: structured, mutable data (progress, attempts, written work, journal, sources, compliance and research records) lives only in SQLite. Lesson text, quizzes and seed data live in version-controlled files; the database refers to them by stable ids.
- Reference data is inserted if missing and never overwrites your edits.
- Schema changes go through Drizzle migrations (`npm run db:generate`), never manual edits.
- Your database, backups and generated exports are git-ignored.

## Backup and export

- `npm run backup` — consistent online backup to `backups/aigl-<timestamp>.sqlite`.
- Settings → "Download a full JSON backup" (every table) — `/api/export/backup`.
- Library JSON, written work / journal / research / audit Markdown from the respective pages.
- Restore: stop the server, delete `data/local/aigl.sqlite-wal` and `-shm` if present, and copy a `backups/*.sqlite` file to `data/local/aigl.sqlite` (or point `AIGL_DB_PATH` at it). The JSON backup is for portability and inspection; there is no automated JSON restore yet.

## Known limitations

- Weeks 2–8 are outlines with source indexes; their lessons are not yet written.
- Source verification was performed by an automated fetch-and-check in the build session on 2026-11-01; a human spot-check is recommended. Sources that could not be fetched (Council of Europe, ISO, ICO, CFPB, Colorado legislature, Turkish strategy page, mevzuat.gov.tr content) are UNVERIFIED.
- Türkiye coverage is thin and mostly UNVERIFIED pending access to consolidated texts.
- The screening wizard is a rules-based aid for one regime (EU AI Act plus GDPR/CCD2 pointers); it is not a classification engine.
- Open-ended work is never machine-graded: no model integration is enabled.
- Automated regulatory monitoring is not implemented (adapter interface only).
- No authentication: the app is single-user and listens on 127.0.0.1 only.
- Claude Artifact publishing was not exercised (see `docs/ARTIFACTS.md`).

## Next development steps

See `docs/ROADMAP.md`. The recommended next milestone is building Week 2 (EU AI Act architecture and roles) as full lessons from the verified consolidated text, with quizzes and a classification assignment that reuses the wizard.

## Claude Code and legal plugins

Read `CLAUDE.md` for roles, teaching and research rules, and plugin workflows. Installed here: `ai-governance-legal`, `regulatory-legal`, `privacy-legal` (plus `corporate-legal`). `law-student` is available in the `claude-for-legal` marketplace but not installed; install only if you choose to (`/plugin install law-student@claude-for-legal`, then restart Claude Code).
