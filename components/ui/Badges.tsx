import { NATURE_LABELS, VERIFICATION_LABELS, type Nature, type VerificationStatus } from "@/lib/models/taxonomy";

const base = "inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-semibold tracking-wide uppercase whitespace-nowrap";

export function VerificationBadge({ status }: { status: string }) {
  const s = status as VerificationStatus;
  const cls = s === "VERIFIED" ? "bg-ok-bg text-ok" : s === "REQUIRES_UPDATE" ? "bg-bad-bg text-bad" : "bg-warn-bg text-warn";
  return (
    <span className={`${base} ${cls}`} title={`Verification status: ${VERIFICATION_LABELS[s] ?? status}`}>
      {VERIFICATION_LABELS[s] ?? status}
    </span>
  );
}

export function NatureBadge({ nature }: { nature: string }) {
  const n = nature as Nature;
  const cls = n === "law" ? "bg-info-bg text-accent" : n === "interpretation" ? "bg-surface-2 text-muted border border-line" : "bg-warn-bg text-warn";
  return <span className={`${base} ${cls}`}>{NATURE_LABELS[n] ?? nature}</span>;
}

export function Pill({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "neutral" | "ok" | "warn" | "bad" | "info" }) {
  const cls = {
    neutral: "bg-surface-2 text-muted border border-line",
    ok: "bg-ok-bg text-ok",
    warn: "bg-warn-bg text-warn",
    bad: "bg-bad-bg text-bad",
    info: "bg-info-bg text-accent",
  }[tone];
  return <span className={`${base} ${cls}`}>{children}</span>;
}

export function ExampleBadge() {
  return <Pill tone="info">Fictional example</Pill>;
}
