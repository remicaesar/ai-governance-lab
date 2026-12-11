/**
 * An empty list or section that says what will appear here and offers the one
 * way to fill it, on a quiet tone step rather than a dashed outline.
 */
export function EmptyState({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-surface px-6 py-8 dark:border dark:border-line">
      <p className="font-serif text-[19px] leading-snug font-semibold text-ink">{title}</p>
      {children ? <div className="mt-2 max-w-[40rem] text-sm leading-relaxed text-muted">{children}</div> : null}
      {action ? <div className="mt-5 flex flex-wrap gap-2">{action}</div> : null}
    </div>
  );
}
