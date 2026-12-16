import Link from "next/link";
import { getDb } from "@/lib/db";
import { getOpenSession, listJournal, listSessions } from "@/lib/services/progress";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { addJournalAction, completeSessionAction, startSessionAction } from "@/app/actions/learning";

export const metadata = { title: "Learning journal" };

export default function JournalPage() {
  const db = getDb();
  const open = getOpenSession(db);
  const entries = listJournal(db);
  const sessions = listSessions(db, 30);
  return (
    <div>
      <PageHeader
        eyebrow={<Link href="/academy" className="link">Academy</Link>}
        title="Learning journal and study sessions"
        subtitle="What you studied, where you struggled and what comes next. Claude Code reads the exported journal (npm run journal:export) to continue tutoring from your actual record."
        actions={<a className="btn" href="/api/export/journal">Export journal (.md)</a>}
      />
      <div className="grid gap-8 lg:grid-cols-2">
        <Section title="Current study session">
          {open ? (
            <div className="card">
              <p className="text-sm">
                <strong>Open:</strong> {open.focus} — started {open.startedAt.slice(0, 16).replace("T", " ")} UTC
              </p>
              <ActionForm action={completeSessionAction} className="mt-3 space-y-2">
                <input type="hidden" name="sessionId" value={open.id} />
                <Field prefix="s" name="summary" label="Session summary" rows={2} />
                <Field prefix="s" name="studied" label="What I studied (journal)" rows={3} />
                <Field prefix="s" name="struggles" label="Where I struggled" rows={2} />
                <Field prefix="s" name="nextSteps" label="What to do next" rows={2} />
                <SubmitButton data-testid="complete-session">Mark session complete</SubmitButton>
              </ActionForm>
            </div>
          ) : (
            <ActionForm action={startSessionAction} className="card flex flex-wrap gap-2">
              <label htmlFor="focus" className="sr-only">
                Focus
              </label>
              <input id="focus" name="focus" className="input flex-1" placeholder="Focus of this session (e.g. Week 1, Lesson 2)" />
              <button type="submit" className="btn-primary" data-testid="start-session">
                Start session
              </button>
            </ActionForm>
          )}
          <h3 className="h3 mt-6 mb-2">Session history</h3>
          {sessions.length === 0 ? (
            <p className="text-sm text-muted">No sessions recorded.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-transparent bg-surface px-2 dark:border-line">
            <table className="table">
              <thead>
                <tr>
                  <th>Focus</th>
                  <th>Started</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((s) => (
                  <tr key={s.id}>
                    <td>
                      {s.focus}
                      {s.summary ? <div className="text-xs text-muted">{s.summary}</div> : null}
                    </td>
                    <td className="whitespace-nowrap text-xs">{s.startedAt.slice(0, 16).replace("T", " ")}</td>
                    <td>{s.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </Section>
        <Section title="Journal">
          <ActionForm action={addJournalAction} className="card mb-4 space-y-2">
            <Field name="studied" label="What I studied" rows={2} />
            <Field name="struggles" label="Where I struggled" rows={2} />
            <Field name="nextSteps" label="Next steps" rows={2} />
            <SubmitButton>Add entry</SubmitButton>
          </ActionForm>
          {entries.length === 0 ? (
            <p className="text-sm text-muted">No entries yet.</p>
          ) : (
            <ul className="space-y-3">
              {entries.map((e) => (
                <li key={e.id} className="card text-sm">
                  <div className="text-xs text-muted">{e.createdAt.slice(0, 16).replace("T", " ")} UTC{e.sessionId ? ` · session #${e.sessionId}` : ""}</div>
                  <p className="mt-1 whitespace-pre-wrap">{e.studied}</p>
                  {e.struggles ? <p className="mt-1 whitespace-pre-wrap text-warn">Struggled: {e.struggles}</p> : null}
                  {e.nextSteps ? <p className="mt-1 whitespace-pre-wrap text-muted">Next: {e.nextSteps}</p> : null}
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </div>
  );
}

function Field({ name, label, rows, prefix = "j" }: { name: string; label: string; rows: number; prefix?: string }) {
  return (
    <div>
      <label className="label" htmlFor={`${prefix}-${name}`}>
        {label}
      </label>
      <textarea id={`${prefix}-${name}`} name={name} rows={rows} className="input" />
    </div>
  );
}
