# acme-callgraph-dataflow (fictional)

A fictional support desk for the call-graph data-flow tests (M11b,
tests/unit/repo-scan-dataflow.test.ts). Nothing here is built, installed or run.

- `src/tickets.ts` builds a prompt from a customer's email address and passes
  it to `summarise` (`src/llm.ts`), which sends it to Anthropic: personal data
  reach a provider call across one call edge. `triageTicket` drops the email
  field before it calls `classify`: a sanitised flow, so no finding.
- `src/llm.ts` has two model calls: `summarise` logs the call in the same
  function, `classify` does not.
- `agents/assist.py` puts a user's full name and phone number in an f-string
  and passes it to `ask`, which sends it to OpenAI and logs the call.
