# acme-callgraph-labels (fictional)

A fictional collections agent for the owner-accepted call-graph label tests
(M11c, tests/unit/repo-scan-labels.test.ts). Nothing here is built, installed
or run.

- `src/server.ts` registers two MCP tools. `refund_order` asks the duty
  supervisor (`checkWithSupervisor`, `src/policy.ts`) before it refunds; the
  scanner's gate detector does not recognise that name, so it is a gate
  candidate. `text_customer` asks a manager (`requireManagerApproval`, a gate
  the detector does recognise) and then sends a text message through a
  library call (`sms.messages.create`) that no sink pattern names, so it is a
  side-effect candidate.
- `src/payments.ts` refunds through Stripe (a payment the scanner already
  treats as a side effect).
