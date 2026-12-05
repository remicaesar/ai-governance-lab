import { reply } from "./claude";

type Policyholder = { policyNumber: string; email: string; firstName: string };

/** Drafts an update on a claim for a help-centre agent to check and send. */
export async function draftClaimUpdate(holder: Policyholder, status: string): Promise<string> {
  const question = `Draft a short update for ${holder.firstName} (${holder.email}) on policy ${holder.policyNumber}: the claim is ${status}.`;
  return reply([{ role: "user", content: question }]);
}
