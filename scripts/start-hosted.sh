#!/bin/sh
# Starts the hosted demo (docs/DEPLOY_RAILWAY.md): refuses to start unless
# the hosted configuration is complete, applies migrations to the study
# database and every matter file on the volume, then runs the production
# server on all interfaces at the platform's $PORT. Run after `npm run build`.
# Local use stays `npm run start` (127.0.0.1:3000, no login).
set -eu
cd "$(dirname "$0")/.."
./node_modules/.bin/tsx scripts/hosted-check.ts
./node_modules/.bin/tsx scripts/db-setup.ts
exec ./node_modules/.bin/next start -H 0.0.0.0 -p "${PORT:-3000}"
