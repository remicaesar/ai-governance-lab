# artifacts/

Material for publishable Claude Artifacts (see `docs/ARTIFACTS.md`).

- `specifications/` — HTML pages built by Claude Code from sanitized exports, before any publication.
- `exports/` — sanitized JSON from the Artifact Studio (`*.generated.json` is git-ignored).
- `references/` — notes on official Artifact documentation and published URLs.

Published Artifacts cannot read this folder, the database or the local server; nothing syncs back.
