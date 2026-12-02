# Hosted demo on Railway

A demo copy of the lab, for showing it and studying from a phone. **Demo data only, plus the owner's own repositories in TIDE**: every hosted page says "Demo — do not enter client data", and real client matters stay on the owner's Mac. TIDE (`/tide`, `docs/TIDE.md`) may hold data from the owner's own repositories on the hosted copy — the owner's decision of 2 December 2026: it is a demo, only the owner's repositories, all the owner's data — in its own file on the volume (`/data/tide/tide.sqlite`), behind the same login. No client's repository or matter goes there. The local app is unchanged: with no hosted variables set, `npm run start` still binds to 127.0.0.1:3000 with no login.

Hosted mode is one service, SQLite on a `/data` volume, one instance, and a password login with a signed session cookie. The Railway setup (project, service, volume, variables, domain) is done by the owner in their own account; nothing in this repository talks to Railway.

## What hosted mode changes

| | Local (default) | Hosted (`AIGL_HOSTED=1`) |
|---|---|---|
| Listens on | 127.0.0.1:3000 (`npm run start`) | 0.0.0.0:`$PORT` (`sh scripts/start-hosted.sh`) |
| Login | none | one shared demo password; session cookie `aigl_session` (HttpOnly, Secure, SameSite=Lax, 7 days, HMAC-signed) |
| Gate | `proxy.ts` passes everything through | `proxy.ts`: pages without a session redirect to `/login`; server actions, other POSTs and `/api/*` get 401 |
| Public paths | — | `/login`, `/api/auth/login`, `/api/auth/logout`, `/api/health`, and TIDE's two endpoints for the GitHub Action, `/api/tide/intake` and `/api/tide/checker`, which answer only a tracked repository's key |
| Data | app-data directory | `AIGL_DATA_DIR` (the volume, `/data`); TIDE's file at `/data/tide/tide.sqlite` |
| TIDE | `/tide`, no login | `/tide` behind the same login; may hold the owner's own repositories' data (never a client's); receives pull-request checks from the repositories' GitHub Action |
| Banner | none | "Demo — do not enter client data", with **Log out** |
| Outbound requests from the server | none | none (`repo:fetch`, `repo:token`, `assist` and `sources:*` stay command-line tools on your Mac; the hosted server never runs them). TIDE's intake and checker download only answer requests the GitHub Action makes. |

Failed logins are limited in memory: five per client address and fifty in total per fifteen minutes (a restart clears the count). The fifty-overall cap means someone hammering the login can also lock you out for up to fifteen minutes; that is the trade for bounding guesses.

The start command refuses to start if the password hash, the session secret or the data directory is missing or malformed, and the app answers 503 to everything if it is somehow started in hosted mode without them.

## Variables

| Variable | Value | Notes |
|---|---|---|
| `AIGL_HOSTED` | `1` | Set in the `Dockerfile` already. |
| `AIGL_DATA_DIR` | `/data` | Set in the `Dockerfile` already; must be the volume's mount path. |
| `AIGL_DEMO_PASSWORD_HASH` | output of `npm run hosted:hash-password` | The scrypt hash, never the password. Contains only letters, digits, `-`, `_` and `:`. |
| `AIGL_SESSION_SECRET` | output of `openssl rand -base64 48` | At least 32 characters. Changing it logs every session out. |
| `PORT` | provided by Railway | The server falls back to 3000 if it is unset. |
| `AIGL_REPO_ROOTS` | leave unset | In hosted mode it defaults to `AIGL_DATA_DIR`: Compliance Lab → Repositories can connect and scan only directories on the volume (such as the demo matter's copy under `/data/matters`), never `/`, `/app` or anything else on the container. Set it only to choose other directories; an explicit value replaces the default. |

Do not set `ANTHROPIC_API_KEY` or a GitHub token on the service; nothing hosted uses them.

Generate the two secrets on your Mac:

```bash
npm run hosted:hash-password     # asks for the demo password twice (hidden), prints the hash
openssl rand -base64 48          # the session secret
```

Paste each into the service's Variables tab. Keep the password itself in your password manager.

## Railway setup (owner)

1. New project → **Deploy from GitHub repo** → this repository. Railway reads `railway.json`: Dockerfile build, start command `sh scripts/start-hosted.sh`, healthcheck `/api/health`, restart on failure.
2. Service → **Volumes** → add a volume mounted at `/data`. Volumes are configured in the dashboard, not in `railway.json`.
3. Service → **Variables** → add `AIGL_DEMO_PASSWORD_HASH` and `AIGL_SESSION_SECRET`.
4. Service → **Settings → Networking** → generate a domain (HTTPS). The session cookie is `Secure`, so the demo must be opened over https.
5. Deploy. The first start creates the study database on the volume with the fictional reference data and case packs.
6. Optional demo matter: from a shell on the running service (via the Railway CLI) run `npm run demo:seed`. It creates the matter **Demo — Acme Support Agent (fictional)** from the `acme-support-agent` test fixture (a fictional organisation and one repository scan) under `/data/matters`. Running it again changes nothing.

One instance only: Railway does not allow replicas on a service with a volume, and stops the old deployment before the new one mounts the volume, so a redeploy has a short downtime. That is what SQLite needs; do not remove the volume to get replicas.

`railway.json` uses Railway's config-as-code format. Railway's documentation marks that format as deprecated in favour of its newer infrastructure-as-code, with existing files working until 2027-01-01; if Railway ignores the file, set the same values (Dockerfile builder, start command, healthcheck path) in the service settings.

## TIDE: tracking a repository's pull requests

TIDE's GitHub Action (`docs/TIDE.md`, "How results reach TIDE") needs a server GitHub can reach, so tracking runs on the hosted copy:

1. Log in, open **TIDE**, and under **Connect a repository** enter `owner/repo`. Copy the key it shows — it is shown once.
2. In the repository's Settings → Secrets and variables → Actions add `TIDE_URL` (the service's https domain, for example `https://<service>.up.railway.app`; the page suggests the address you opened it at) and `TIDE_KEY` (the key).
3. Add the workflow file the page shows as `.github/workflows/tide.yml`. Open or update a pull request: the Action comments the check on it, and its result appears on the dashboard.

The Action downloads the checker from `/api/tide/checker`; the image builds it (`npm run build` runs `npm run tide:checker`, so `build/tide/aigl-tide-check.mjs` always matches the deployed code), and the workflow pins its SHA-256. **A deploy that changes the scanner, its significance rules or the intake schema changes the checker**: the Action then stops with "TIDE serves a different checker than this workflow pins" until you copy the workflow again from the dashboard (the secrets stay). Rotate a key on the dashboard if it leaks and replace the secret; **Stop tracking** revokes it at once.

`/api/tide/intake` and `/api/tide/checker` are the only paths besides the login and the health check that answer without a session, and they answer only a valid repository key: limits of 60 requests per key and 300 authenticated requests overall per 10 minutes, and, counted separately so they never block a valid key, 20 failed authentications per client address and 200 overall (in memory), JSON only, a 2 MiB body cap. The intake stores only the summary: counts, changes with redacted snippets of at most 200 characters, commits and links; no source files.

## Cost

The demo runs on the owner's Railway Hobby plan and **shares that plan's monthly usage credit with the other service on it (qith)**. Usage is billed by resources consumed (memory and CPU while the server runs, plus volume storage); a single Next.js server with SQLite is small, but check the project's **Usage** page after the first days and set a usage limit if you want a hard cap.

## Backups and reset

- Logged in, download a JSON backup of the study database from **Settings** ("Download a full JSON backup"), and a matter's file from **Client Matters** ("Download matter file"). TIDE's file is backed up from a shell on the service with `npm run backup -- --tide` (to `/data/backups/`); it holds the repository keys' hashes, never the keys.
- To reset the demo, delete the volume's contents (or the volume) in Railway and redeploy; the next start recreates the fictional data.

## Checks

The hosted path is covered by `tests/unit/hosted.test.ts` (configuration refusal, password hash, session signing and expiry, rate limit, the gate for pages, server actions and API routes in both modes — TIDE's dashboard and its repository pages included, and only TIDE's two key-authenticated endpoints public — the login and logout endpoints), `tests/unit/tide-intake-route.test.ts` (the intake and checker routes through the proxy in hosted mode), `tests/unit/demo-seed.test.ts`, and the e2e `tests/e2e/hosted-login.spec.ts`, which starts the production build through `scripts/start-hosted.sh` and walks login → dashboard → demo matter → TIDE (connect a repository; its summary received without a session, by key) → logout. The no-outbound import-graph test (`tests/unit/source-freshness.test.ts`) includes `proxy.ts`.
