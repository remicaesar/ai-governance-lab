import { Group } from "@visx/group";
import { scaleBand } from "@visx/scale";
import { LIKELIHOOD_LABELS, SEVERITY_LABELS, riskBand, type RiskBand, type RiskMatrixData } from "@/lib/services/impact";

/**
 * A 5 × 5 likelihood × severity matrix of the risk register (visx). Each cell
 * lists the register references (R1, R2, …) of the risks scored there and is
 * shaded by the indicative band of its score. Rendered on the server as plain
 * SVG; the reports carry the same matrix as a table.
 */
const FILL: Record<RiskBand, string> = { low: "var(--ok-bg)", medium: "var(--warn-bg)", high: "var(--bad-bg)", very_high: "var(--bad-bg)" };

const W = 460;
const H = 340;
const M = { top: 12, right: 8, bottom: 56, left: 96 };

export function RiskMatrix({ data, title, testId }: { data: RiskMatrixData; title: string; testId?: string }) {
  const x = scaleBand<number>({ domain: [1, 2, 3, 4, 5], range: [0, W - M.left - M.right], padding: 0.06 });
  const y = scaleBand<number>({ domain: [5, 4, 3, 2, 1], range: [0, H - M.top - M.bottom], padding: 0.06 });
  const placed = data.cells.filter((c) => c.refs.length);
  const desc = placed.length
    ? placed.map((c) => `${c.refs.join(", ")} at likelihood ${c.likelihood}, severity ${c.severity}`).join("; ")
    : "No risk has a score of this kind yet.";
  const id = testId ?? title.replace(/\W+/g, "-").toLowerCase();
  return (
    <figure className="w-full max-w-md" data-testid={testId}>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-labelledby={`${id}-t ${id}-d`}>
        <title id={`${id}-t`}>{title}</title>
        <desc id={`${id}-d`}>{desc}</desc>
        <Group left={M.left} top={M.top}>
          {data.cells.map((c) => {
            const band = riskBand(c.likelihood * c.severity);
            const shown = c.refs.length > 4 ? [...c.refs.slice(0, 3), `+${c.refs.length - 3}`] : c.refs;
            return (
              <g key={`${c.likelihood}-${c.severity}`} data-testid={c.refs.length ? `matrix-cell-${c.likelihood}-${c.severity}` : undefined}>
                <rect
                  x={x(c.likelihood)}
                  y={y(c.severity)}
                  width={x.bandwidth()}
                  height={y.bandwidth()}
                  rx={3}
                  fill={FILL[band]}
                  stroke={band === "very_high" ? "var(--bad)" : "var(--border)"}
                  strokeWidth={band === "very_high" ? 1.5 : 1}
                >
                  <title>{`Likelihood ${c.likelihood} (${LIKELIHOOD_LABELS[c.likelihood - 1]}), severity ${c.severity} (${SEVERITY_LABELS[c.severity - 1]}): score ${c.likelihood * c.severity}${c.refs.length ? ` — ${c.refs.join(", ")}` : ""}`}</title>
                </rect>
                {shown.map((r, i) => (
                  <text
                    key={r}
                    x={(x(c.likelihood) ?? 0) + x.bandwidth() / 2}
                    y={(y(c.severity) ?? 0) + y.bandwidth() / 2 + (i - (shown.length - 1) / 2) * 13}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize={11}
                    fontWeight={600}
                    fill="var(--text)"
                  >
                    {r}
                  </text>
                ))}
              </g>
            );
          })}
          {[5, 4, 3, 2, 1].map((sv) => (
            <text key={sv} x={-8} y={(y(sv) ?? 0) + y.bandwidth() / 2} textAnchor="end" dominantBaseline="middle" fontSize={11} fill="var(--muted)">
              {`${sv} ${SEVERITY_LABELS[sv - 1]}`}
            </text>
          ))}
          {[1, 2, 3, 4, 5].map((l) => (
            <text key={l} x={(x(l) ?? 0) + x.bandwidth() / 2} y={H - M.top - M.bottom + 16} textAnchor="middle" fontSize={11} fill="var(--muted)">
              {l}
            </text>
          ))}
          {[1, 2, 3, 4, 5].map((l) => (
            <text key={`n${l}`} x={(x(l) ?? 0) + x.bandwidth() / 2} y={H - M.top - M.bottom + 30} textAnchor="middle" fontSize={9} fill="var(--muted)">
              {LIKELIHOOD_LABELS[l - 1]}
            </text>
          ))}
          <text x={(W - M.left - M.right) / 2} y={H - M.top - 4} textAnchor="middle" fontSize={11} fill="var(--muted)">
            Likelihood →
          </text>
        </Group>
      </svg>
      <figcaption className="mt-1 text-xs text-muted">
        {title}. Severity runs down the side, likelihood along the bottom; shading shows the indicative band of the score (L × S: 1–4 low, 5–9 medium, 10–16 high, 20–25 very high, outlined).
        {data.unscored.length ? ` Not placed (no score): ${data.unscored.join(", ")}.` : ""}
      </figcaption>
    </figure>
  );
}
