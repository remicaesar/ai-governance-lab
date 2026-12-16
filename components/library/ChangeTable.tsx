import type { FieldChange } from "@/lib/services/library";

/** Human-readable value for a changed field: lists joined, empty shown as a dash. */
export function formatValue(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (Array.isArray(v)) return v.length ? v.map(String).join("; ") : "—";
  return String(v);
}

/** A field-by-field diff (current → incoming). */
export function ChangeTable({ changes, fromLabel = "Current", toLabel = "Incoming", testId }: { changes: FieldChange[]; fromLabel?: string; toLabel?: string; testId?: string }) {
  if (!changes.length) return <p className="text-sm text-muted">No field differs.</p>;
  return (
    <div className="overflow-x-auto rounded-xl border border-transparent bg-surface px-2 dark:border-line">
      <table className="table text-xs" data-testid={testId}>
        <thead>
          <tr>
            <th>Field</th>
            <th>{fromLabel}</th>
            <th>{toLabel}</th>
          </tr>
        </thead>
        <tbody>
          {changes.map((c) => (
            <tr key={c.field}>
              <td className="whitespace-nowrap font-medium">{c.field}</td>
              <td className="break-words">{formatValue(c.from)}</td>
              <td className="break-words">{formatValue(c.to)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
