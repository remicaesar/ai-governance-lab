import Link from "next/link";
import { getDb } from "@/lib/db";
import { listSources } from "@/lib/services/library";
import { ADAPTER_INFO, lastDiscoveryRun, listCandidates, type CandidateRow } from "@/lib/services/monitoring";
import { CANDIDATE_KIND_LABELS, type CandidateKind } from "@/lib/monitoring/types";
import { DEVELOPMENT_EVENT_TYPES, EVENT_TYPE_LABELS, type DevelopmentEventType } from "@/lib/models/taxonomy";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { Pill } from "@/components/ui/Badges";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { acceptCandidateAction, dismissCandidateAction } from "@/app/actions/policy";

export const metadata = { title: "Discovery queue" };

type SourceOption = { id: string; title: string };

function OpenCandidate({ c, sources }: { c: CandidateRow; sources: SourceOption[] }) {
  return (
    <li className="card text-sm" data-testid={`candidate-${c.id}`}>
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone={c.kind === "newer_version" ? "warn" : "info"}>{CANDIDATE_KIND_LABELS[c.kind as CandidateKind] ?? c.kind}</Pill>
        <span className="text-xs text-muted">
          #{c.id} · {c.jurisdiction} · {c.adapter} · dated {c.eventDate} · found {c.retrievedAt.slice(0, 10)}
        </span>
        {c.relatedSourceId ? (
          <Link className="link text-xs" href={`/library/${c.relatedSourceId}`}>
            concerns {c.relatedSourceId}
          </Link>
        ) : null}
      </div>
      <p className="mt-1 font-medium">{c.title}</p>
      <a className="link text-xs break-all" href={c.url} target="_blank" rel="noopener noreferrer">
        {c.url}
      </a>
      <details className="mt-1">
        <summary className="cursor-pointer text-xs text-muted">Evidence from the official response</summary>
        <pre className="mt-1 text-xs whitespace-pre-wrap">{c.evidenceExcerpt}</pre>
        <p className="text-xs text-muted">Response hash {c.contentHash.slice(0, 16)}…</p>
      </details>
      <div className="mt-3 grid gap-4 lg:grid-cols-2">
        <ActionForm action={acceptCandidateAction} className="space-y-2" >
          <input type="hidden" name="id" value={c.id} />
          <p className="text-xs font-medium">Accept as a development (recorded UNVERIFIED)</p>
          <label className="sr-only" htmlFor={`title-${c.id}`}>Title</label>
          <input id={`title-${c.id}`} name="title" className="input" defaultValue={c.title.slice(0, 300)} aria-label="Title" required />
          <div className="grid grid-cols-2 gap-2">
            <select name="eventType" className="input" defaultValue={c.eventType} aria-label="Event type">
              {DEVELOPMENT_EVENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {EVENT_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
            <input name="eventDate" className="input" defaultValue={c.eventDate} aria-label="Event date" required />
          </div>
          <input name="instrumentStatus" className="input" placeholder="Instrument status (e.g. proposed rule; in force)" aria-label="Instrument status" />
          <select name="sourceId" className="input" defaultValue={c.relatedSourceId ?? ""} aria-label="Library source">
            <option value="">— no library record: link the official URL only —</option>
            {sources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title.slice(0, 80)}
              </option>
            ))}
          </select>
          <textarea name="summary" rows={2} className="input" placeholder="Summary (what the document says, not your view)" aria-label="Summary" />
          <input name="decidedBy" className="input" placeholder="Your name" aria-label="Accepted by" />
          <SubmitButton>Accept</SubmitButton>
        </ActionForm>
        <ActionForm action={dismissCandidateAction} className="space-y-2">
          <input type="hidden" name="id" value={c.id} />
          <p className="text-xs font-medium">Dismiss</p>
          <input name="reason" className="input" placeholder="Reason (e.g. mentions AI only in passing)" aria-label="Reason for dismissing" />
          <input name="decidedBy" className="input" placeholder="Your name" aria-label="Dismissed by" />
          <SubmitButton primary={false}>Dismiss</SubmitButton>
        </ActionForm>
      </div>
    </li>
  );
}

export default function DiscoveryQueuePage() {
  const db = getDb();
  const sources = listSources(db).map((s) => ({ id: s.id, title: s.title }));
  const open = listCandidates(db, { status: "open" });
  const decided = [...listCandidates(db, { status: "accepted" }), ...listCandidates(db, { status: "dismissed" })].sort((a, b) => ((a.resolvedAt ?? "") < (b.resolvedAt ?? "") ? 1 : -1)).slice(0, 50);
  return (
    <div className="max-w-5xl">
      <PageHeader
        eyebrow={<Link href="/policy" className="link">Policy Observatory</Link>}
        title="Discovery queue"
        subtitle={
          <>
            Possible developments found on official endpoints by <code>npm run sources:discover</code> (run from a terminal; the app itself never fetches anything). Nothing here becomes a development until you accept it, and an accepted development is recorded as UNVERIFIED. Dismissing records your reason.
          </>
        }
      />
      <Section title="Adapters">
        <div className="table-wrap overflow-x-auto rounded-xl border border-transparent bg-surface px-2 dark:border-line">
        <table className="table">
          <thead>
            <tr>
              <th>Adapter</th>
              <th>Looks for</th>
              <th>Read through (next run starts here)</th>
            </tr>
          </thead>
          <tbody>
            {ADAPTER_INFO.map((a) => (
              <tr key={a.id}>
                <td className="text-xs">
                  {a.label}
                  <div className="text-muted break-all">{a.endpoint}</div>
                </td>
                <td className="text-xs">{a.scope}</td>
                <td className="text-xs whitespace-nowrap">{lastDiscoveryRun(db, a.id) ?? "never in this database"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </Section>
      <Section title={`Open (${open.length})`}>
        {open.length ? (
          <ol className="space-y-3" data-testid="open-candidates">
            {open.map((c) => (
              <OpenCandidate key={c.id} c={c} sources={sources} />
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted">No open candidates. Run <code>npm run sources:discover</code> to look for new developments.</p>
        )}
      </Section>
      <Section title={`Recently decided (${decided.length})`}>
        {decided.length ? (
          <ol className="space-y-2" data-testid="decided-candidates">
            {decided.map((c) => (
              <li key={c.id} className="card text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Pill tone={c.status === "accepted" ? "ok" : "neutral"}>{c.status}</Pill>
                  <span className="text-xs text-muted">
                    #{c.id} · {c.adapter} · {c.eventDate} · by {c.resolvedBy ?? "—"} on {c.resolvedAt?.slice(0, 10) ?? "—"}
                  </span>
                </div>
                <p className="mt-1">{c.title}</p>
                <p className="text-xs">
                  {c.resolution}
                  {c.status === "accepted" ? (
                    <>
                      {" "}
                      <Link className="link" href="/policy#developments">
                        See developments
                      </Link>{" "}
                      ({EVENT_TYPE_LABELS[c.eventType as DevelopmentEventType] ?? c.eventType})
                    </>
                  ) : null}
                </p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted">Nothing decided yet.</p>
        )}
      </Section>
    </div>
  );
}
