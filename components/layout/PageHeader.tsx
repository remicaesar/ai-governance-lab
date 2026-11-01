export function PageHeader({ title, subtitle, actions, eyebrow }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode; eyebrow?: React.ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
      <div className="min-w-0">
        {eyebrow ? <div className="mb-1 text-xs font-semibold tracking-wide text-muted uppercase">{eyebrow}</div> : null}
        <h1 className="h1">{title}</h1>
        {subtitle ? <div className="mt-1 max-w-3xl text-sm text-muted">{subtitle}</div> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </header>
  );
}

export function Section({ title, children, actions, id }: { title: string; children: React.ReactNode; actions?: React.ReactNode; id?: string }) {
  return (
    <section className="mb-8" id={id} aria-labelledby={id ? `${id}-h` : undefined}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="h2" id={id ? `${id}-h` : undefined}>
          {title}
        </h2>
        {actions}
      </div>
      {children}
    </section>
  );
}
