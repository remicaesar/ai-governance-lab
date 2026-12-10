/**
 * Shown while a page reads the database on navigation: the sidebar and the
 * TIDE bar stay, and the content area holds the page's frame (title, context,
 * two panels) in quiet tone steps, so a click answers at once.
 */
export default function Loading() {
  return (
    <div aria-busy="true" aria-live="polite" className="motion-safe:animate-pulse">
      <span className="sr-only">Loading…</span>
      <div className="mb-10 max-w-[60rem]">
        <div className="h-9 w-2/3 max-w-[28rem] rounded-lg bg-surface-2" />
        <div className="mt-4 h-4 w-full max-w-[40rem] rounded bg-surface-2" />
        <div className="mt-2 h-4 w-4/5 max-w-[32rem] rounded bg-surface-2" />
        <div className="mt-6 h-10 w-44 rounded-full bg-surface-2" />
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <div className="h-64 rounded-xl bg-surface" />
        <div className="h-64 rounded-xl bg-surface" />
      </div>
    </div>
  );
}
