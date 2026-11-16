"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { GROUP_LABELS, INDICATION_LABELS, QUESTIONS, isRelevant, naReasonKey, screen, type QuestionGroup } from "@/lib/assessment/classification";
import { saveClassificationAction } from "@/app/actions/compliance";
import type { ActionResult } from "@/app/actions/util";
import { wsHref } from "@/lib/workspace-href";

const GROUPS = [...new Set(QUESTIONS.map((q) => q.group))] as QuestionGroup[];

export type PreviousScreening = { createdAt: string; analystNotes: string };

/**
 * Step-by-step AI Act screening. The live preview runs the same pure ruleset
 * the server uses when saving; nothing is sent anywhere except this app's own
 * server action on "Save screening".
 *
 * The answers always belong to the system the page was rendered for: choosing
 * another system navigates to that system's wizard (its own latest answers, or
 * blank), and the saved systemId comes from the page, not from the picker. The
 * page keys this component by system, so no answer state survives a switch.
 */
export function ScreeningWizard({
  ws,
  systems,
  initialSystemId,
  initialAnswers,
  previous,
}: {
  ws: string;
  systems: { id: number; name: string }[];
  initialSystemId?: number;
  initialAnswers?: Record<string, string>;
  previous?: PreviousScreening | null;
}) {
  const router = useRouter();
  const [switching, startSwitch] = useTransition();
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>(initialAnswers ?? {});
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(saveClassificationAction, null);
  const result = useMemo(() => screen(answers), [answers]);
  const last = step === GROUPS.length;
  const chooseSystem = (id: string) => {
    if (!id || id === String(initialSystemId ?? "")) return;
    startSwitch(() => router.push(wsHref(`/compliance/wizard?system=${encodeURIComponent(id)}`, ws)));
  };

  return (
    <form action={action} className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_24rem]">
      <div>
        <input type="hidden" name="ws" value={ws} />
        <input type="hidden" name="systemId" value={initialSystemId ?? ""} />
        <div className="mb-4">
          <label className="label" htmlFor="systemPicker">System being screened</label>
          <select
            id="systemPicker"
            className="input max-w-md"
            value={initialSystemId ? String(initialSystemId) : ""}
            onChange={(e) => chooseSystem(e.target.value)}
            disabled={switching}
            aria-describedby="system-answers-origin"
          >
            <option value="" disabled>Choose a registered system…</option>
            {systems.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <p id="system-answers-origin" className="mt-1 text-xs text-muted" data-testid="answers-origin">
            {switching
              ? "Loading that system's answers…"
              : !initialSystemId
                ? "Choose a system to load its latest screening. Changing the system discards unsaved answers."
                : previous
                  ? `Answers loaded from this system's screening of ${previous.createdAt.slice(0, 16).replace("T", " ")} UTC. Changing the system discards unsaved answers.`
                  : "No earlier screening of this system: every answer starts as 'Not known'. Changing the system discards unsaved answers."}
          </p>
        </div>
        <ol className="mb-4 flex flex-wrap gap-1 text-xs" aria-label="Steps">
          {GROUPS.map((g, i) => (
            <li key={g}>
              <button type="button" className={`rounded px-2 py-1 ${i === step ? "bg-accent text-accent-contrast" : "bg-surface-2 text-muted"}`} onClick={() => setStep(i)} aria-current={i === step ? "step" : undefined}>
                {i + 1}. {GROUP_LABELS[g]}
              </button>
            </li>
          ))}
          <li>
            <button type="button" className={`rounded px-2 py-1 ${last ? "bg-accent text-accent-contrast" : "bg-surface-2 text-muted"}`} onClick={() => setStep(GROUPS.length)}>
              {GROUPS.length + 1}. Review and save
            </button>
          </li>
        </ol>
        {GROUPS.map((g, i) => (
          <fieldset key={g} hidden={i !== step} className="space-y-3">
            <legend className="h2 mb-2">{GROUP_LABELS[g]}</legend>
            {QUESTIONS.filter((q) => q.group === g).map((q) => (
              <div key={q.id} className={`card ${isRelevant(q, answers) ? "" : "opacity-60"}`}>
                <p className="text-sm font-medium" id={`${q.id}-label`}>{q.text}</p>
                {isRelevant(q, answers) ? null : <p className="text-xs text-muted">Not relevant on your other answers; it does not count as outstanding.</p>}
                <p className="text-xs text-muted">Read: {q.ref}{q.help ? ` — ${q.help}` : ""}</p>
                {q.kind === "select" ? (
                  <select name={q.id} aria-labelledby={`${q.id}-label`} className="input mt-2" value={answers[q.id] ?? "unknown"} onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}>
                    {q.options!.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                ) : (
                  <>
                    <div className="mt-2 flex flex-wrap gap-4 text-sm" role="radiogroup" aria-labelledby={`${q.id}-label`}>
                      {(q.naAllowed ? (["yes", "no", "unknown", "na"] as const) : (["yes", "no", "unknown"] as const)).map((v) => (
                        <label key={v} className="flex items-center gap-1">
                          <input type="radio" name={q.id} value={v} checked={(answers[q.id] ?? "unknown") === v} onChange={() => setAnswers({ ...answers, [q.id]: v })} />
                          {v === "unknown" ? "Not known" : v === "yes" ? "Yes" : v === "no" ? "No" : "Not applicable"}
                        </label>
                      ))}
                    </div>
                    {answers[q.id] === "na" ? (
                      <input
                        name={naReasonKey(q.id)}
                        className="input mt-2"
                        placeholder="Why it does not apply (required)"
                        aria-label={`Reason not applicable: ${q.id}`}
                        value={answers[naReasonKey(q.id)] ?? ""}
                        onChange={(e) => setAnswers({ ...answers, [naReasonKey(q.id)]: e.target.value })}
                      />
                    ) : null}
                  </>
                )}
              </div>
            ))}
          </fieldset>
        ))}
        <div hidden={!last} className="space-y-3">
          <h2 className="h2">Review and save</h2>
          {previous?.analystNotes ? (
            <div className="card text-sm" data-testid="previous-notes">
              <div className="text-xs font-semibold text-muted uppercase">Notes from the previous screening (read-only)</div>
              <p className="whitespace-pre-wrap">{previous.analystNotes}</p>
            </div>
          ) : null}
          <label className="label" htmlFor="analystNotes">Analyst notes for this screening (reasoning, assumptions)</label>
          <textarea id="analystNotes" name="analystNotes" rows={5} className="input" />
          <button type="submit" className="btn-primary" disabled={pending || switching || !initialSystemId}>{pending ? "Saving…" : "Save screening"}</button>
          {!initialSystemId ? <p className="text-sm text-muted">Choose the system being screened first.</p> : null}
          {state && !state.ok ? <p role="status" className="text-sm text-bad">{state.message}</p> : null}
        </div>
        <div className="mt-4 flex gap-2">
          <button type="button" className="btn" disabled={step === 0} onClick={() => setStep(step - 1)}>Back</button>
          <button type="button" className="btn" disabled={last} onClick={() => setStep(step + 1)}>Next</button>
        </div>
      </div>
      <aside className="space-y-3" aria-live="polite">
        <h2 className="h2">Live screening indication</h2>
        <p className="text-xs text-muted">{result.disclaimer}</p>
        <Row label="EU nexus (Art. 2(1))" value={result.euNexus ? INDICATION_LABELS[result.euNexus.status] : "—"} />
        <Row label="EU AI Act applicability" value={INDICATION_LABELS[result.applicability]} />
        <Row label="Prohibited practices" value={INDICATION_LABELS[result.prohibited.status]} />
        <Row label="High-risk" value={`${INDICATION_LABELS[result.highRisk.status]}${result.highRisk.route ? ` — ${result.highRisk.route}` : ""}`} />
        <Row label="Provider role" value={INDICATION_LABELS[result.roles.provider]} />
        <Row label="Deployer role" value={INDICATION_LABELS[result.roles.deployer]} />
        {(result.modules ?? []).map((m) => (
          <Row key={m.id} label={`${m.label} module`} value={m.gate === "indicated" ? `${m.findings.length} finding(s)` : "not run (gate not answered yes)"} />
        ))}
        <div className="card text-sm">
          <div className="text-xs font-semibold text-muted uppercase">Outstanding factual questions</div>
          <div className="text-2xl font-semibold tabular-nums">{result.outstandingQuestions.length}</div>
        </div>
      </aside>
    </form>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="card text-sm">
      <div className="text-xs font-semibold text-muted uppercase">{label}</div>
      <div>{value}</div>
    </div>
  );
}
