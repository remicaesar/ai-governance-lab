import Link from "next/link";
import { scaleLinear } from "@visx/scale";
import { Swatch } from "./StackedBar";

/**
 * Open gap-analysis findings per AI system (visx scale): one row per system,
 * high-severity findings in ink and medium ones in grey on one shared scale,
 * so the system with the most to do reads first. Low and record-hygiene
 * findings are given as a count after the bar.
 */
export type FindingsRow = { id: number; name: string; href: string; high: number; medium: number; low: number; hygiene: number };

export function FindingsBars({ rows, limit = 5, testId }: { rows: FindingsRow[]; limit?: number; testId?: string }) {
  const sorted = [...rows].sort((a, b) => b.high - a.high || b.medium - a.medium || a.name.localeCompare(b.name));
  const shown = sorted.slice(0, limit);
  const max = Math.max(1, ...shown.map((r) => r.high + r.medium));
  const x = scaleLinear<number>({ domain: [0, max], range: [0, 100] });
  return (
    <div data-testid={testId}>
      <ul className="mb-2 flex flex-wrap gap-x-4 text-xs text-muted">
        <li className="flex items-center gap-1.5">
          <Swatch tone="ink" id="fb-high" />
          High
        </li>
        <li className="flex items-center gap-1.5">
          <Swatch tone="grey" id="fb-medium" />
          Medium
        </li>
      </ul>
      <ul className="space-y-1">
        {shown.map((r) => {
          const rest = r.low + r.hygiene;
          return (
            <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] items-center gap-3 py-0.5 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)]">
              <Link href={r.href} className="truncate text-[13px] text-ink hover:underline" title={r.name}>
                {r.name.replace(/ \(fictional\)$/, "")}
              </Link>
              <div className="flex min-w-0 items-center gap-2">
                <svg width="100%" height="10" className="min-w-0 flex-1" role="img" aria-label={`${r.name}: ${r.high} high, ${r.medium} medium, ${r.low} low, ${r.hygiene} record-hygiene findings`}>
                  <rect x="0" width={`${x(r.high)}%`} height="10" fill="var(--text)" />
                  <rect x={`${x(r.high)}%`} width={`${x(r.medium)}%`} height="10" fill="var(--control)" stroke="var(--surface)" strokeWidth={r.high ? 2 : 0} />
                </svg>
                <span className="num w-14 shrink-0 text-right text-[13px] text-ink">
                  {r.high}
                  <span className="text-muted"> · {r.medium}</span>
                </span>
                <span className="num hidden w-20 shrink-0 text-right text-xs text-muted sm:inline">{rest ? `+${rest} other` : "—"}</span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
