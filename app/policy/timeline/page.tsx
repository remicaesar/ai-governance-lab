import Link from "next/link";
import { getDb } from "@/lib/db";
import { listDevelopments } from "@/lib/services/policy";
import { EVENT_TYPE_LABELS, type DevelopmentEventType } from "@/lib/models/taxonomy";
import { PageHeader } from "@/components/layout/PageHeader";
import { VerificationBadge } from "@/components/ui/Badges";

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
        subtitle={`Dated developments from the local records, by jurisdiction. Colour distinguishes adoption, entry into force and date of application. Dates after today (${today}) are scheduled, not events that have happened. Partial dates (YYYY-MM) are shown as recorded.`}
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
      <div className="overflow-x-auto" data-testid="timeline">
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
                        <li key={d.id} className={`text-xs ${d.eventDate > today ? "opacity-70" : ""}`}>
                          <span className={`mr-1 inline-block h-2 w-2 rounded-full ${TONE[d.eventType as DevelopmentEventType] ?? "bg-line"}`} aria-hidden />
                          <span className="font-mono tabular-nums">{d.eventDate.slice(5) || "—"}</span> {d.title}
                          {d.eventDate > today ? <em className="text-muted"> (scheduled)</em> : null}{" "}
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
    </div>
  );
}
