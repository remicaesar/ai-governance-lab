import { useState } from "react";
import { reply, type Turn } from "../lib/claude";
import { escalateToHuman } from "../lib/handoff";

export function ChatWidget({ conversationId }: { conversationId: string }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const send = async (text: string) => {
    const history: Turn[] = [...turns, { role: "user", content: text }];
    setTurns([...history, { role: "assistant", content: await reply(history) }]);
  };
  return (
    <section aria-label="Help chat">
      <p className="notice">You are chatting with an AI assistant. A member of our team can take over at any time.</p>
      <ol>{turns.map((t, i) => <li key={i} className={t.role}>{t.content}</li>)}</ol>
      <button onClick={() => escalateToHuman(conversationId, "customer asked")}>Talk to a person</button>
      <form onSubmit={(e) => { e.preventDefault(); void send(new FormData(e.currentTarget).get("q") as string); }}>
        <input name="q" />
      </form>
    </section>
  );
}
