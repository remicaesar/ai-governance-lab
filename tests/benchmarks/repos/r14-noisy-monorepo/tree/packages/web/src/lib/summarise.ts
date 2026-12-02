export async function summariseSession(transcript: string, key: string): Promise<string> {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: "gpt-4o-mini", messages: [{ role: "user", content: `Summarise for a teacher:\n${transcript}` }] }),
  });
  const json = await res.json();
  return json.choices[0].message.content;
}
