"use client";

import { useActionState } from "react";
import { submitQuizAction, type QuizActionState } from "@/app/actions/learning";

type Q = { id: string; prompt: string; options: { id: string; text: string }[]; correct: string; explanation: string; sourceLabel: string | null };

/**
 * Objective quiz. Grading happens on the server with the fixed answer key
 * (method answer-key-v1); the result shown here is the stored attempt.
 * Correct answers and explanations are revealed only after submission.
 */
export function QuizForm({ quizId, title, passPercent, questions }: { quizId: string; title: string; passPercent: number; questions: Q[] }) {
  const [state, action, pending] = useActionState<QuizActionState, FormData>(submitQuizAction, null);
  const result = state?.result;
  const byId = new Map(result?.perQuestion.map((p) => [p.questionId, p.correct]));
  return (
    <form action={action} className="space-y-5" aria-describedby="quiz-method">
      <input type="hidden" name="quizId" value={quizId} />
      <div>
        <h3 className="h3">{title}</h3>
        <p id="quiz-method" className="text-xs text-muted">
          Graded deterministically against a fixed answer key: 1 point per correct option, 0 for wrong or unanswered; no partial credit. Pass mark {passPercent}%. Each submission is saved as a separate attempt.
        </p>
      </div>
      {questions.map((q, i) => {
        const verdict = byId.get(q.id);
        return (
          <fieldset key={q.id} className="card" disabled={pending}>
            <legend className="px-1 text-sm font-semibold">
              {i + 1}. {q.prompt}
            </legend>
            <div className="mt-2 space-y-1.5">
              {q.options.map((o) => (
                <label key={o.id} className="flex cursor-pointer items-start gap-2 text-sm">
                  <input type="radio" name={`q_${q.id}`} value={o.id} className="mt-1" />
                  <span>
                    <span className="font-mono text-xs text-muted">{o.id})</span> {o.text}
                  </span>
                </label>
              ))}
            </div>
            {result ? (
              <div className={`mt-3 rounded px-2 py-1.5 text-sm ${verdict ? "bg-ok-bg text-ok" : "bg-bad-bg text-bad"}`} role="note">
                <strong>{verdict ? "Correct." : `Not correct — key: ${q.correct}.`}</strong> {q.explanation}
                {q.sourceLabel ? <span className="block text-xs opacity-80">Source: {q.sourceLabel}</span> : null}
              </div>
            ) : null}
          </fieldset>
        );
      })}
      <div className="flex items-center gap-3">
        <button type="submit" className="btn-primary" disabled={pending}>
          {pending ? "Grading…" : result ? "Submit another attempt" : "Submit answers"}
        </button>
        {state ? (
          <p role="status" className={`text-sm ${state.ok ? (result && result.percent >= passPercent ? "text-ok" : "text-warn") : "text-bad"}`}>
            {state.message}
            {result ? (result.percent >= passPercent ? " Pass." : " Below the pass mark — review the explanations and the readings.") : null}
          </p>
        ) : null}
      </div>
    </form>
  );
}
