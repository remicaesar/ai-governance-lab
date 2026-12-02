import Link from "next/link";
import { scaleLinear } from "@visx/scale";
import { Swatch } from "./StackedBar";

/**
 * Recent governance-significant changes per repository (visx scale): one row
 * per repository, high changes in ink and medium ones in grey on one shared
 * scale, so the repository with the most to look at reads first. Low changes
 * are given as a count after the bar.
 */
export type ChangeBarsRow = { key: string; label: string; href?: string; high: number; medium: number; low: number };

export function ChangeBars({ rows, testId }: { rows: ChangeBarsRow[]; testId?: string }) {
  const sorted = [...rows].sort((a, b) => b.high - a.high || b.medium - a.medium || a.label.localeCompare(b.label));
  const max = Math.max(1, ...sorted.map((r) => r.high + r.medium));
  const x = scaleLinear<number>({ domain: [0, max], range: [0, 100] });
  return (
    <div data-testid={testId}>
      <ul className="mb-2 flex flex-wrap gap-x-4 text-xs text-muted">
        <li className="flex items-center gap-1.5">
          <Swatch tone="ink" id="cb-high" />
          High
        </li>
        <li className="flex items-center gap-1.5">
          <Swatch tone="grey" id="cb-medium" />
          Medium
        </li>
      </ul>
      <ul className="space-y-1">
        {sorted.map((r) => (
          <li key={r.key} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] items-center gap-3 py-0.5 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)]">
            {r.href ? (
              <Link href={r.href} className="truncate text-[13px] text-ink hover:underline" title={r.label}>
                {r.label}
              </Link>
            ) : (
              <span className="truncate text-[13px] text-ink" title={r.label}>
                {r.label}
              </span>
            )}
            <div className="flex min-w-0 items-center gap-2">
              <svg width="100%" height="10" className="min-w-0 flex-1" role="img" aria-label={`${r.label}: ${r.high} high, ${r.medium} medium, ${r.low} low-significance changes`}>
                <rect x="0" width={`${x(r.high)}%`} height="10" fill="var(--text)" />
                <rect x={`${x(r.high)}%`} width={`${x(r.medium)}%`} height="10" fill="var(--control)" stroke="var(--surface)" strokeWidth={r.high ? 2 : 0} />
              </svg>
              <span className="num w-14 shrink-0 text-right text-[13px] text-ink">
                {r.high}
                <span className="text-muted"> · {r.medium}</span>
              </span>
              <span className="num hidden w-16 shrink-0 text-right text-xs text-muted sm:inline">{r.low ? `+${r.low} low` : "—"}</span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
