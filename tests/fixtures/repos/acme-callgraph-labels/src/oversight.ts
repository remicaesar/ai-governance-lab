export type ApprovalRequest = { orderId: string; amount: number };

/** Asks the shift manager to approve and waits for the answer. */
export async function requireManagerApproval(req: ApprovalRequest): Promise<boolean> {
  const decision = await fetch("https://approvals.example.com/requests", { method: "POST", body: JSON.stringify(req) }).then((r) => r.json());
  return decision.approved === true;
}
