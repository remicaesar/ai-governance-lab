---
name: review-legal-provision
description: Review a specific legal provision (e.g. "AI Act Art. 27", "GDPR Art. 22", "CCD2 Art. 18") against its authoritative current text. Use when the owner asks what a provision says, how it applies, or whether it has been amended.
---

# Review a legal provision

Role: **AI Regulation Tutor** + **Research Source Verifier**.

1. Identify the instrument and pinpoint. Find its record in the library (`/library`, or `data/seed/sources.json`). Note its verification status and notes.
2. Fetch the authoritative text. For EU law, eur-lex.europa.eu blocks scripted requests; use
   `curl -sL -H 'Accept: application/xhtml+xml' -H 'Accept-Language: en' https://publications.europa.eu/resource/celex/<CELEX>`.
   Check for amending acts (for the AI Act: Regulation (EU) 2026/1744). Rely on the current text as amended.
3. Present: (a) the text, quoted exactly with pinpoint; (b) structure (conditions, actors, exceptions, cross-references); (c) dates — adoption, entry into force, application, transitional rules; (d) interpretive questions, clearly labelled as interpretation; (e) related provisions and case law only if verified.
4. Ask the owner one Socratic question applying the provision to the Quillmere case before giving your own application.
5. If you checked something the library record does not yet record, offer to update the record's verification note through the app (status change requires a note and a verifier name). Never mark VERIFIED without the check.
