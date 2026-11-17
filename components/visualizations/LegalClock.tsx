"use client";

import { ParentSize } from "@visx/responsive";
import { scaleTime } from "@visx/scale";
import { Group } from "@visx/group";

/**
 * The legal clock (visx): every key date the app knows, one lane per
 * instrument, on one time axis, with today marked and a last lane for the
 * obligation deadlines recorded in the workspace. Adoption, entry into force
 * and application each have their own mark; dates still ahead are drawn in the
 * data hue. A deadline that has passed while its obligation is not yet
 * implemented is the one mark in the negative colour.
 */
export type ClockDate = { key: string; date: string; kind: "adoption" | "entry_into_force" | "application"; label: string; instrument: string };
export type ClockDeadline = { date: string; total: number; passedOpen: number };

const LANE = 42;
const TOP = 26;
const AXIS = 24;
const PAD_X = 10;

function parse(d: string) {
  return new Date(`${d}T00:00:00Z`);
}

function fmt(d: string) {
  return parse(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

function Mark({ kind, x, y, future, title }: { kind: ClockDate["kind"]; x: number; y: number; future: boolean; title: string }) {
  const c = future ? "var(--accent)" : "var(--muted)";
  return (
    <g>
      <title>{title}</title>
      {kind === "application" ? (
        <circle cx={x} cy={y} r={5} fill={c} stroke="var(--surface)" strokeWidth={1.5} />
      ) : kind === "entry_into_force" ? (
        <>
          <circle cx={x} cy={y} r={4.5} fill="var(--surface)" stroke={c} strokeWidth={1.5} />
          <circle cx={x} cy={y} r={1.6} fill={c} />
        </>
      ) : (
        <circle cx={x} cy={y} r={4.5} fill="var(--surface)" stroke={c} strokeWidth={1.5} />
      )}
    </g>
  );
}

function Chart({ width, dates, deadlines, today }: { width: number; dates: ClockDate[]; deadlines: ClockDeadline[]; today: string }) {
  const lanes = [...new Set(dates.map((d) => d.instrument))];
  const all = [...dates.map((d) => d.date), ...deadlines.map((d) => d.date), today].sort();
  const t = parse(today).getUTCFullYear();
  // The window: from the start of the year of the earliest date no more than three years back, to the start of the year after the last date.
  const floor = `${t - 3}-01-01`;
  const startYear = parse(all.find((d) => d >= floor) ?? today).getUTCFullYear();
  const endYear = parse(all[all.length - 1]).getUTCFullYear() + 1;
  const x = scaleTime<number>({ domain: [new Date(Date.UTC(startYear, 0, 1)), new Date(Date.UTC(endYear, 0, 1))], range: [PAD_X, width - PAD_X] });
  const height = TOP + (lanes.length + 1) * LANE + AXIS;
  const years = Array.from({ length: endYear - startYear + 1 }, (_, i) => startYear + i);
  const tx = x(parse(today));
  const clamp = (d: string) => Math.max(PAD_X, x(parse(d)));
  const laneY = (i: number) => TOP + i * LANE;
  const deadlineLane = lanes.length;
  const step = width < 420 ? 2 : 1;
  return (
    <svg width={width} height={height} role="img" aria-label={`Key legal dates from ${startYear} to ${endYear - 1}, with today (${fmt(today)}) marked`} className="block overflow-visible">
      {years.map((y, i) => (
        <g key={y}>
          <line x1={x(new Date(Date.UTC(y, 0, 1)))} x2={x(new Date(Date.UTC(y, 0, 1)))} y1={TOP - 6} y2={height - AXIS} stroke="var(--grid)" strokeWidth={1} />
          {i < years.length - 1 && i % step === 0 ? (
            <text x={x(new Date(Date.UTC(y, 0, 1))) + 4} y={height - 8} fontSize={11} fill="var(--muted)" className="num">
              {y}
            </text>
          ) : null}
        </g>
      ))}
      {lanes.map((name, i) => (
        <Group key={name} top={laneY(i)}>
          <text x={PAD_X} y={0} fontSize={11} fill="var(--muted)" stroke="var(--surface)" strokeWidth={4} paintOrder="stroke">
            {name}
          </text>
          <line x1={PAD_X} x2={width - PAD_X} y1={18} y2={18} stroke="var(--rule)" strokeWidth={1} />
          {dates
            .filter((d) => d.instrument === name)
            .map((d) => {
              const before = parse(d.date) < x.domain()[0];
              return (
                <g key={d.key}>
                  <Mark kind={d.kind} x={clamp(d.date)} y={18} future={d.date >= today} title={`${fmt(d.date)}: ${d.label}`} />
                  {before ? (
                    <text x={PAD_X + 10} y={22} fontSize={11} fill="var(--muted)">
                      since {parse(d.date).getUTCFullYear()}
                    </text>
                  ) : null}
                </g>
              );
            })}
        </Group>
      ))}
      <Group top={laneY(deadlineLane)}>
        <text x={PAD_X} y={0} fontSize={11} fill="var(--text)" stroke="var(--surface)" strokeWidth={4} paintOrder="stroke">
          Obligation deadlines in this workspace
        </text>
        <line x1={PAD_X} x2={width - PAD_X} y1={18} y2={18} stroke="var(--rule)" strokeWidth={1} />
        {deadlines.map((d) => {
          const cx = clamp(d.date);
          const passed = d.passedOpen > 0;
          const fill = passed ? "var(--bad)" : d.date >= today ? "var(--accent)" : "var(--muted)";
          const w = d.total > 9 ? 20 : 15;
          return (
            <g key={d.date}>
              <title>{`${fmt(d.date)}: ${d.total} obligation${d.total === 1 ? "" : "s"}${passed ? `, ${d.passedOpen} passed without being implemented` : ""}`}</title>
              <rect x={cx - w / 2} y={10} width={w} height={16} rx={3} fill={fill} />
              <text x={cx} y={22} fontSize={11} fontWeight={600} textAnchor="middle" fill="var(--surface)" className="num">
                {d.total}
              </text>
            </g>
          );
        })}
      </Group>
      <line x1={tx} x2={tx} y1={TOP - 14} y2={height - AXIS} stroke="var(--accent)" strokeWidth={1.5} />
      <text x={tx > width - 70 ? tx - 4 : tx + 4} y={TOP - 8} fontSize={11} fontWeight={600} fill="var(--accent)" textAnchor={tx > width - 70 ? "end" : "start"}>
        Today
      </text>
    </svg>
  );
}

export function LegalClock(props: { dates: ClockDate[]; deadlines: ClockDeadline[]; today: string }) {
  const lanes = new Set(props.dates.map((d) => d.instrument)).size;
  const height = TOP + (lanes + 1) * LANE + AXIS;
  return (
    <div style={{ height }} data-testid="legal-clock">
      <ParentSize debounceTime={50}>{({ width }) => (width > 0 ? <Chart width={width} {...props} /> : null)}</ParentSize>
    </div>
  );
}

/** The legend: each swatch is the mark itself. */
export function LegalClockLegend({ passed }: { passed: boolean }) {
  const item = (svg: React.ReactNode, label: string) => (
    <li className="flex items-center gap-1.5">
      <svg width="12" height="12" aria-hidden="true">
        {svg}
      </svg>
      {label}
    </li>
  );
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
      {item(<circle cx={6} cy={6} r={4} fill="none" stroke="var(--muted)" strokeWidth={1.5} />, "Adopted")}
      {item(
        <>
          <circle cx={6} cy={6} r={4} fill="none" stroke="var(--muted)" strokeWidth={1.5} />
          <circle cx={6} cy={6} r={1.5} fill="var(--muted)" />
        </>,
        "In force",
      )}
      {item(<circle cx={6} cy={6} r={4.5} fill="var(--muted)" />, "Applies")}
      {item(<circle cx={6} cy={6} r={4.5} fill="var(--accent)" />, "Ahead")}
      {passed ? item(<rect x={1} y={2} width={10} height={8} rx={2} fill="var(--bad)" />, "Deadline passed, not implemented") : null}
    </ul>
  );
}
