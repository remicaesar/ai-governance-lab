import Link from "next/link";
import { scaleLinear } from "@visx/scale";
import { Swatch } from "./StackedBar";

/**
 * Library records per jurisdiction on one shared scale (visx): verified in the
 * data hue, unverified in grey, requiring update in the negative colour. Each
 * jurisdiction links to the library filtered to it.
 */
export type CoverageBarRow = { key: string; label: string; href: string; verified: number; unverified: number; requiresUpdate: number; total: number; active?: boolean };

export function CoverageBars({ rows }: { rows: CoverageBarRow[] }) {
  const max = Math.max(1, ...rows.map((r) => r.total));
  const x = scaleLinear<number>({ domain: [0, max], range: [0, 100] });
  const anyUpdate = rows.some((r) => r.requiresUpdate > 0);
  return (
    <div>
      <ul className="mb-3 flex flex-wrap gap-x-4 text-xs text-muted">
        <li className="flex items-center gap-1.5">
          <Swatch tone="hue" id="cov-v" />
          Verified
        </li>
        <li className="flex items-center gap-1.5">
          <Swatch tone="grey" id="cov-u" />
          Unverified
        </li>
        {anyUpdate ? (
          <li className="flex items-center gap-1.5">
            <Swatch tone="bad" id="cov-r" />
            Requires update
          </li>
        ) : null}
      </ul>
      <ul className="space-y-1.5" data-testid="coverage-bars">
        {rows.map((r) => {
          const parts = [
            { v: r.verified, fill: "var(--accent)" },
            { v: r.unverified, fill: "var(--control)" },
            { v: r.requiresUpdate, fill: "var(--bad)" },
          ];
          const starts = parts.map((_, i) => parts.slice(0, i).reduce((n, p) => n + p.v, 0));
          return (
            <li key={r.key}>
              <Link
                href={r.href}
                className={`grid grid-cols-[minmax(0,9.5rem)_minmax(0,1fr)_2.5rem] items-center gap-3 rounded px-1 py-0.5 -mx-1 transition-colors hover:bg-surface-2 ${r.active ? "bg-active" : ""}`}
              >
                <span className="truncate text-[13px] text-ink">{r.label}</span>
                <svg width="100%" height="10" role="img" aria-label={`${r.label}: ${r.verified} verified, ${r.unverified} unverified, ${r.requiresUpdate} requiring update`}>
                  {parts.map((p, i) => (p.v ? <rect key={i} x={`${x(starts[i])}%`} width={`${x(p.v)}%`} height="10" fill={p.fill} stroke="var(--surface)" strokeWidth={i ? 2 : 0} /> : null))}
                </svg>
                <span className="num text-right text-[13px] text-ink">{r.total}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
