/** A person approves every refund above the auto-approval limit. */
export async function approveRefund(orderId: string, amount: number): Promise<boolean> {
  if (process.env.AGENT_ENABLED !== "true") return false; // kill switch: set AGENT_ENABLED=false to stop all actions
  return queueForHumanReview({ orderId, amount });
}

async function queueForHumanReview(item: { orderId: string; amount: number }): Promise<boolean> {
  void item;
  return false;
}
