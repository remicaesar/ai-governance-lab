export type RefundRequest = { orderId: string; amount: number };

/** Asks the shift manager to approve a refund and waits for the answer. */
export async function requireManagerApproval(req: RefundRequest): Promise<boolean> {
  const decision = await fetch("https://approvals.example.com/refunds", { method: "POST", body: JSON.stringify(req) }).then((r) => r.json());
  return decision.approved === true;
}
