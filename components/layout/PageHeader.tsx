/**
 * The title row of every page: the h1, then one line of context (the
 * workspace a page shows is passed as `eyebrow` and printed on that line,
 * below the title, never as a label above it), and the page's actions on the
 * right.
 */
export function PageHeader({ title, subtitle, actions, eyebrow }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode; eyebrow?: React.ReactNode }) {
  return (
    <header className="mb-10 max-w-[60rem]">
      <div className="min-w-0">
        <h1 className="h1">{title}</h1>
        {eyebrow ? <div className="mt-2 text-[13px] font-medium text-ink">{eyebrow}</div> : null}
        {subtitle ? <div className="mt-3 max-w-[46rem] text-[15px] leading-relaxed text-muted">{subtitle}</div> : null}
      </div>
      {actions ? <div className="mt-5 flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function Section({ title, children, actions, id }: { title: string; children: React.ReactNode; actions?: React.ReactNode; id?: string }) {
  return (
    <section className="mb-12" id={id} aria-labelledby={id ? `${id}-h` : undefined}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="h2" id={id ? `${id}-h` : undefined}>
          {title}
        </h2>
        {actions ? <div className="text-sm">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}
