export async function summariseSession(transcript: string, key: string): Promise<string> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "Content-Type": "application/json" },
    body: JSON.stringify({ model: "claude-haiku-4-5", max_tokens: 400, messages: [{ role: "user", content: `Summarise for a teacher:\n${transcript}` }] }),
  });
  const json = await res.json();
  return json.content[0].text;
}
