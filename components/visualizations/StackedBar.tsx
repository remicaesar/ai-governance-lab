import { scaleLinear } from "@visx/scale";

/**
 * A 100% stacked bar (visx) with its legend as a small table: each swatch is
 * the mark it explains, each row gives the count and its share of the total.
 * Widths are percentages of the container, so the bar is crisp at every width
 * and needs no client script. Used for the parts of one whole only (every
 * record counted once).
 */
export type Tone = "hue" | "hue-soft" | "ink" | "grey" | "track" | "bad" | "warn" | "hatch";

export type Segment = { key: string; label: string; value: number; tone: Tone; href?: string };

const FILL: Record<Exclude<Tone, "hatch">, string> = {
  hue: "var(--accent)",
  "hue-soft": "var(--accent-soft)",
  ink: "var(--text)",
  grey: "var(--control)",
  track: "var(--track)",
  bad: "var(--bad)",
  warn: "var(--warn)",
};

function HatchDef({ id }: { id: string }) {
  return (
    <pattern id={id} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="5" height="5" fill="var(--track)" />
      <line x1="0" y1="0" x2="0" y2="5" stroke="var(--muted)" strokeWidth="2" />
    </pattern>
  );
}

const fillFor = (tone: Tone, hatchId: string) => (tone === "hatch" ? `url(#${hatchId})` : FILL[tone]);

/** The legend swatch: the bar's own mark, scaled down. */
export function Swatch({ tone, id }: { tone: Tone; id: string }) {
  return (
    <svg width="10" height="10" aria-hidden="true" className="shrink-0">
      {tone === "hatch" ? (
        <defs>
          <HatchDef id={id} />
        </defs>
      ) : null}
      <rect width="10" height="10" rx="2" fill={fillFor(tone, id)} />
    </svg>
  );
}

const pct = (n: number, total: number) => (total ? `${Math.round((n / total) * 100)}%` : "—");

export function StackedBar({ id, segments, label, legend = "table", hideZero = false }: { id: string; segments: Segment[]; label: string; legend?: "table" | "inline" | "none"; hideZero?: boolean }) {
  const total = segments.reduce((n, s) => n + s.value, 0);
  const x = scaleLinear<number>({ domain: [0, Math.max(total, 1)], range: [0, 100] });
  const hatchId = `${id}-hatch`;
  // Each segment's start: the running total of the segments before it.
  const starts = segments.map((_, i) => segments.slice(0, i).reduce((n, s) => n + s.value, 0));
  const shown = hideZero ? segments.filter((s) => s.value > 0) : segments;
  const desc = total
    ? segments
        .filter((s) => s.value)
        .map((s) => `${s.label}: ${s.value}`)
        .join(", ")
    : "None recorded";
  return (
    <figure className="space-y-2.5">
      <svg width="100%" height="12" role="img" aria-label={`${label}. ${desc}.`} className="block overflow-hidden rounded-[3px]">
        <defs>
          <HatchDef id={hatchId} />
        </defs>
        <rect width="100%" height="12" fill="var(--track)" />
        {segments.map((s, i) => {
          if (!s.value) return null;
          const start = x(starts[i]);
          const width = x(starts[i] + s.value) - start;
          return (
            <rect key={s.key} x={`${start}%`} width={`${width}%`} y={0} height={12} fill={fillFor(s.tone, hatchId)} stroke="var(--surface)" strokeWidth={2}>
              <title>{`${s.label}: ${s.value} (${pct(s.value, total)})`}</title>
            </rect>
          );
        })}
      </svg>
      {legend === "table" ? (
        <table className="w-full text-[13px]">
          <tbody>
            {shown.map((s) => (
              <tr key={s.key} className="h-7">
                <td className="w-4 pr-2 align-middle">
                  <Swatch tone={s.tone} id={`${id}-sw-${s.key}`} />
                </td>
                <td className={`align-middle ${s.value ? "text-ink" : "text-muted"}`}>
                  {s.href && s.value ? (
                    <a href={s.href} className="hover:underline">
                      {s.label}
                    </a>
                  ) : (
                    s.label
                  )}
                </td>
                <td className={`num w-12 text-right align-middle ${s.value ? "text-ink" : "text-muted"}`}>{s.value}</td>
                <td className="num w-12 text-right align-middle text-muted">{pct(s.value, total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : legend === "inline" ? (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
          {shown.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <Swatch tone={s.tone} id={`${id}-sw-${s.key}`} />
              <span className={s.value ? "text-ink" : "text-muted"}>{s.label}</span>
              <span className={`num ${s.value ? "text-ink" : "text-muted"}`}>{s.value}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </figure>
  );
}
