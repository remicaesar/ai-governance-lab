export async function sendEmail(to: string, body: string) {
  // A real implementation would call a mail provider here.
  return { to, body, queued: true };
}
