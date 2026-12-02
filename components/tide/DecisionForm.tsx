"use client";

import { startTransition, useActionState, useState } from "react";
import { decideTideChangeAction } from "@/app/actions/tide";

/**
 * TIDE 3: the owner's decision on one change of a pull request's latest check
 * (docs/TIDE.md, "Tracking pull requests"). Accepting the risk needs a reason
 * and may carry an expiry date; a fix request may carry a note. Either may link
 * a control or an evidence item from the study workspace or a client matter,
 * by reference. The server checks all of it and audits the decision.
 *
 * The expiry date applies to an accepted risk only: it is disabled, and so not
 * submitted, while "Request a fix" is chosen.
 *
 * Submitted through onSubmit rather than the form's action, so a refused
 * decision (no reason, a past date) keeps what the owner entered instead of
 * the form being reset.
 */
export type LinkOption = { workspace: string; workspaceLabel: string; targets: { value: string; label: string }[] };
export type CurrentDecision = { decision: string; reason: string; expiresAt: string | null; link: string } | null;

export function DecisionForm({ changeId, subject, current, links }: { changeId: number; subject: string; current: CurrentDecision; links: LinkOption[] }) {
  const id = (x: string) => `tide-d-${changeId}-${x}`;
  const [state, formAction, pending] = useActionState(decideTideChangeAction, null);
  const [decision, setDecision] = useState(current?.decision ?? "");
  return (
    <form
      className="mt-2 space-y-3 rounded border border-rule p-3"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => formAction(fd));
      }}
    >
      <input type="hidden" name="changeId" value={changeId} />
      <fieldset>
        <legend className="label">Decision on {subject}</legend>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-1.5">
            <input type="radio" name="decision" value="accept_risk" required defaultChecked={current?.decision === "accept_risk"} onChange={(e) => setDecision(e.currentTarget.value)} /> Accept the risk
          </label>
          <label className="flex items-center gap-1.5">
            <input type="radio" name="decision" value="request_fix" required defaultChecked={current?.decision === "request_fix"} onChange={(e) => setDecision(e.currentTarget.value)} /> Request a fix
          </label>
        </div>
      </fieldset>
      <div>
        <label className="label" htmlFor={id("reason")}>
          Reason (required to accept the risk; a note for a fix request)
        </label>
        <textarea id={id("reason")} name="reason" className="input min-h-16" maxLength={2000} defaultValue={current?.reason ?? ""} />
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <div>
          <label className="label" htmlFor={id("expiresAt")}>
            Accepted until (optional)
          </label>
          <input id={id("expiresAt")} type="date" name="expiresAt" className="input" defaultValue={current?.expiresAt ?? ""} disabled={decision === "request_fix"} />
        </div>
        <div className="md:col-span-2">
          <label className="label" htmlFor={id("link")}>
            Link a control or evidence item (optional)
          </label>
          <select id={id("link")} name="link" className="input" defaultValue={current?.link ?? ""}>
            <option value="">No link</option>
            {links.map((w) => (
              <optgroup key={w.workspace} label={w.workspaceLabel}>
                {w.targets.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          {links.length === 0 ? <p className="mt-1 text-xs text-muted">No control or evidence item is recorded in the study workspace or a client matter on this copy.</p> : null}
        </div>
      </div>
      <button type="submit" className="btn-primary" disabled={pending} aria-disabled={pending}>
        {pending ? "Recording…" : "Record decision"}
      </button>
      {state ? (
        <p role="status" className={`mt-2 text-sm ${state.ok ? "text-ok" : "text-bad"}`}>
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
