# Detection benchmark cases

Fictional repositories (`repos/`) and pull requests (`prs/`) with gold labels, plus the stored baselines (`baseline.json` for `eval:detect`, `review-baseline.json` for `eval:review`). Everything here is data: it is never built, installed or run, and it contains no real code, organisation, person or contact.

Run `npm run eval:detect` (the scanner) or `npm run eval:review` (the grounded Claude review; it needs an API key). Layout, the gold.yaml format, the metrics, how to add a case and how the owner adjudicates the gold are in `docs/BENCHMARK.md`.
