# acme-callgraph-gates (fictional)

A fictional billing agent for the call-graph gate-reachability tests (M11a,
tests/unit/repo-scan-callgraph.test.ts). Nothing here is built, installed or run.

- `src/server.ts` registers two MCP tools. `refund_order` asks a manager
  (`requireManagerApproval`) before it refunds: every path is gated.
  `quick_refund` calls `fastRefund` (`src/payments.ts`), which asks only above
  `AUTO_LIMIT`: below it the refund runs with no approval (an ungated bypass).
- `agents/notify.py` is a LangChain tool that emails a statement only after
  `human_review` (`agents/review.py`) passes: gated.
- `svc/accounts.go` dispatches the `close_account` tool to a function that
  deletes the account's files with no approval: ungated.
- `src/broken.ts` is a half-finished edit that does not parse, so its approval
  call is rated by the count heuristic.
