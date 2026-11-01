import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { completeSessionAction, startSessionAction } from "@/app/actions/learning";

type Session = { id: number; focus: string; startedAt: string } | null;

/** Compact start / complete control for a study session, usable on any study page. */
export function SessionPanel({ open, defaultFocus }: { open: Session; defaultFocus: string }) {
  if (!open) {
    return (
      <form action={startSessionAction} className="card space-y-2">
        <p className="text-sm text-muted">No study session is open.</p>
        <input type="hidden" name="focus" value={defaultFocus} />
        <button type="submit" className="btn" data-testid="start-session">
          Start session: {defaultFocus}
        </button>
      </form>
    );
  }
  return (
    <ActionForm action={completeSessionAction} className="card space-y-2">
      <input type="hidden" name="sessionId" value={open.id} />
      <p className="text-sm">
        <strong>Open session:</strong> {open.focus}
        <span className="block text-xs text-muted">since {open.startedAt.slice(0, 16).replace("T", " ")} UTC</span>
      </p>
      <label className="label" htmlFor="sp-studied">
        What I studied (saved to the journal)
      </label>
      <textarea id="sp-studied" name="studied" rows={2} className="input" />
      <label className="label" htmlFor="sp-struggles">
        Where I struggled
      </label>
      <textarea id="sp-struggles" name="struggles" rows={2} className="input" />
      <label className="label" htmlFor="sp-next">
        Next steps
      </label>
      <textarea id="sp-next" name="nextSteps" rows={2} className="input" />
      <input type="hidden" name="summary" value={defaultFocus} />
      <SubmitButton data-testid="complete-session">Mark session complete</SubmitButton>
    </ActionForm>
  );
}
