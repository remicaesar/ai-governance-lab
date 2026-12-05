import { pager } from "@acme/pager";

/** Pages the duty supervisor with the refund and waits for a yes or no. */
export async function checkWithSupervisor(orderId: string, amount: number): Promise<boolean> {
  const answer = await pager.ask("duty-supervisor", { orderId, amount });
  return answer === "yes";
}
