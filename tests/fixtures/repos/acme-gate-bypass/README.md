# acme-gate-bypass (fictional overlay)

Not a repository on its own: `src/agent.ts` replaces the file of the same name in
`../acme-support-agent` to reproduce an approval-gate bypass (Linear EMI-99).
`approveRefund` stays defined in `src/oversight/approval.ts` and imported, but the
refund path at line 38 now calls `withinRefundPolicy` instead, so no person
approves a refund above `AUTO_APPROVE_LIMIT`. `npm run repo:check` must rate this
High ("Approval gate bypassed"); see tests/unit/repo-check.test.ts.
