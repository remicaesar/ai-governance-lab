/** Shown on every page of the hosted demo (AIGL_HOSTED=1), never locally. */
export function DemoBanner({ showLogout }: { showLogout: boolean }) {
  return (
    <div className="notice-warn mb-4 flex flex-wrap items-center justify-between gap-2 text-sm" role="note" data-testid="demo-banner">
      <span>
        <strong>Demo — do not enter client data.</strong> This hosted copy holds fictional demo data only; real client matters stay on the owner&rsquo;s own machine.
      </span>
      {showLogout ? (
        <form action="/api/auth/logout" method="post">
          <button type="submit" className="btn">
            Log out
          </button>
        </form>
      ) : null}
    </div>
  );
}
