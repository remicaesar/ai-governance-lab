# Development log

## 2026-11-01 — initial build (release 0.1)

Environment: macOS (Apple M4 Pro), Node 22.23.1, npm 10.9.8, Claude Code 2.1.316. Built in an isolated git worktree on branch `fm/aigl-mvp-b1` of the existing local repository (no remote).

### Decisions

- **Stack**: Next.js 16.4.3 App Router with Turbopack, React 19.3, Tailwind 4, TypeScript strict, better-sqlite3 13 + Drizzle 0.45 (migrations via drizzle-kit), Zod 4, Vitest 5, Playwright 1.64.
- **Cache Components disabled** (the create-next-app default enabled it); pages are dynamic because they read SQLite per request.
- **No web fonts** (system font stacks) so builds need no network.
- **Content in files, mutable data in SQLite**, joined by stable ids; seed is insert-if-missing.
- **Playwright uses the installed Google Chrome** (`channel: "chrome"`) instead of downloading Playwright's browser build.
- **Server binds to 127.0.0.1**; no authentication for the single-user MVP.

### Source verification run

Fetched and checked the official texts behind every legal claim used in content (details in `docs/SOURCE_POLICY.md`). The run found that Regulation (EU) 2026/1744 (Digital Omnibus on AI, in force 27 July 2026) amended the AI Act's application dates, AI literacy duty and prohibitions; all lessons, quizzes, obligations, the wizard and the explorer use the amended position. Fetch failures were recorded as UNVERIFIED.

### Issues found and fixed during the build

- Zod 4 treats `union([..., z.undefined()]).transform()` object keys as required; switched to `.nullish()`.
- The case-study session panel lost its confirmation message on completion because revalidation unmounted the form; it now shows the last completed session from the database (caught by the e2e test).
- ESLint `react-hooks/purity` flagged `Date.now()` in a server component; moved to `recentUtcDays()` in the service layer.
- Phone-width layouts overflowed horizontally (grid items defaulting to `min-width: auto`, wide tables). Fixed with `.grid > * { min-width: 0 }` and scroll wrappers; guarded by an e2e test at 390 px.

### Tests at the end of the build

- `npm run typecheck` — no errors.
- `npm run lint` — no errors.
- `npm test` — 47 unit tests passed (two guards mutation-checked: removing the UNVERIFIED-on-create rule and the profiling carve-out each made tests fail).
- `npm run build` — succeeded.
- `npm run test:e2e` — 5 passed: first user journey (steps 1–15), persistence after a real `next start` restart, core-route sweep (30 routes + a 404), wizard save, no horizontal overflow at 390 px on six pages.
- Visual spot-check by screenshot (light, dark, phone) of dashboard, lesson, case study, matrix, obligations, explorer, library, timeline.

### Not done in this build

- Weeks 2–8 lessons (outlines only).
- Claude Artifact publication (prohibited by the build brief; documented instead).
- `law-student` plugin installation (requires the owner's approval).
- Human verification pass over build-session verifications.
