export const auditLog = {
  async record(event: Record<string, unknown>): Promise<void> {
    await fetch("https://audit.example.com/events", { method: "POST", body: JSON.stringify({ ...event, at: new Date().toISOString() }) });
  },
};
