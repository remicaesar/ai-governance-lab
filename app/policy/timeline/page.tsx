import Link from "next/link";
import { getDb } from "@/lib/db";
import { listDevelopments } from "@/lib/services/policy";
import { EVENT_TYPE_LABELS, type DevelopmentEventType } from "@/lib/models/taxonomy";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { VerificationBadge } from "@/components/ui/Badges";
import { KEY_DATES, KEY_DATES_FILE, KEY_DATE_KIND_LABELS } from "@/lib/content/frameworks";
import { provisionBasis } from "@/lib/services/provisions";

export const metadata = { title: "Regulatory Timeline" };

const LANES = ["EU", "UK", "US", "TR", "INTL", "COE", "OTHER"];
const TONE: Partial<Record<DevelopmentEventType, string>> = {
  adoption: "bg-accent",
  entry_into_force: "bg-ok",
  application: "bg-warn",
  proposal: "bg-muted",
  guidance: "bg-line",
  consultation: "bg-line",
};

export default async function TimelinePage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const sp = await searchParams;
  const all = listDevelopments(getDb(), { order: "asc" });
  const from = sp.from && /^\d{4}$/.test(sp.from) ? sp.from : "2016";
  const devs = all.filter((d) => d.eventDate >= from);
  const today = new Date().toISOString().slice(0, 10);
  const years = [...new Set(devs.map((d) => d.eventDate.slice(0, 4)))].sort();
  const lanes = LANES.filter((l) => devs.some((d) => d.jurisdiction === l));
  return (
    <div>
      <PageHeader
        eyebrow={<Link href="/policy" className="link">Policy Observatory</Link>}
        title="Regulatory timeline"
        subtitle={`Dated developments from the local records, by jurisdiction. Colour distinguishes adoption, entry into force and date of application. Dates after today (${today}) are scheduled, not events that have happened; watch-list items are instruments still expected, dated by their next expected date or the lab's next re-check. Partial dates (YYYY-MM) are shown as recorded.`}
      />
      <form className="mb-4 flex items-center gap-2 text-sm">
        <label htmlFor="from">From year</label>
        <input id="from" name="from" defaultValue={from} className="input w-24" />
        <button className="btn" type="submit">Apply</button>
      </form>
      <div className="mb-4 flex flex-wrap gap-3 text-xs">
        {(["adoption", "entry_into_force", "application", "proposal", "guidance"] as DevelopmentEventType[]).map((t) => (
          <span key={t} className="flex items-center gap-1"><span className={`inline-block h-2.5 w-2.5 rounded-full ${TONE[t]}`} />{EVENT_TYPE_LABELS[t]}</span>
        ))}
      </div>
      <div className="overflow-x-auto rounded-xl border border-transparent bg-surface px-2 dark:border-line" data-testid="timeline">
        <table className="table min-w-[900px]">
          <thead>
            <tr>
              <th>Year</th>
              {lanes.map((l) => <th key={l}>{l}</th>)}
            </tr>
          </thead>
          <tbody>
            {years.map((y) => (
              <tr key={y}>
                <th scope="row" className="!text-sm tabular-nums">{y}</th>
                {lanes.map((l) => (
                  <td key={l}>
                    <ul className="space-y-1.5">
                      {devs.filter((d) => d.jurisdiction === l && d.eventDate.startsWith(y)).map((d) => (
                        <li key={d.id} className={`text-xs ${d.pending || d.eventDate > today ? "opacity-70" : ""}`} data-pending={d.pending ? "true" : undefined}>
                          <span className={`mr-1 inline-block h-2 w-2 rounded-full ${TONE[d.eventType as DevelopmentEventType] ?? "bg-line"}`} aria-hidden />
                          <span className="font-mono tabular-nums">{d.eventDate.slice(5) || "—"}</span> {d.title}
                          {d.pending ? <em className="text-muted"> (watch list: expected or next re-check, not an event)</em> : d.eventDate > today ? <em className="text-muted"> (scheduled)</em> : null}{" "}
                          {d.sourceId ? <Link className="link" href={`/library/${d.sourceId}`}>src</Link> : null} <VerificationBadge status={d.verificationStatus} />
                        </li>
                      ))}
                    </ul>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Section title={`Key dates (${KEY_DATES.length})`}>
        <p className="mb-3 text-sm text-muted">
          The dates the screening ruleset states and obligation deadlines can be tied to ({KEY_DATES_FILE.version}, data/frameworks/key-dates.json). A deadline tied to a key date follows it when the date is corrected. &quot;Basis&quot; is what the cited source&apos;s provision checks support today.
        </p>
        <div className="table-wrap overflow-x-auto rounded-xl border border-transparent bg-surface px-2 dark:border-line">
          <table className="table" data-testid="key-dates">
            <thead>
              <tr>
                <th>Date</th>
                <th>Kind</th>
                <th>What</th>
                <th>Instrument and provision</th>
                <th>Basis</th>
              </tr>
            </thead>
            <tbody>
              {[...KEY_DATES].sort((a, b) => a.date.localeCompare(b.date)).map((k) => {
                const basis = provisionBasis(getDb(), k.sourceId, k.sourceProvision);
                return (
                  <tr key={k.key} className={k.date > today ? "opacity-80" : ""}>
                    <td className="font-mono text-xs whitespace-nowrap tabular-nums">
                      {k.date}
                      {k.date > today ? <em className="text-muted"> (scheduled)</em> : null}
                    </td>
                    <td className="text-xs">{KEY_DATE_KIND_LABELS[k.kind]}</td>
                    <td className="text-sm">
                      {k.label}
                      {k.condition ? <div className="text-xs text-muted">{k.condition}</div> : null}
                    </td>
                    <td className="text-xs">
                      {k.instrument}, {k.provision}
                      <div className="text-muted">
                        checked against <Link className="link" href={`/library/${k.sourceId}`}>{k.sourceId}</Link> {k.sourceProvision}
                        {k.note ? ` — ${k.note}` : ""}
                      </div>
                    </td>
                    <td className="text-xs">
                      <VerificationBadge status={basis.status} />
                      {basis.status !== "VERIFIED" ? <div className="mt-1 text-muted">{basis.reason}</div> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>
    </div>
  );
}
