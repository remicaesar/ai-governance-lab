import { displayPath, type DataLocation } from "@/lib/db/data-dir";

/**
 * Non-blocking notice shown while the study database still lives inside the
 * repository folder (or after relocation, while the relocated copy remains).
 * It only informs: relocation is a command the user runs themselves.
 */
export function DataLocationNotice({ loc }: { loc: DataLocation }) {
  if (loc.usingRepositoryData) {
    return (
      <div role="note" className="notice-warn mb-6" data-testid="data-location-notice">
        <strong>Your data is inside the code folder.</strong> The study database and client matters are in{" "}
        <code>{displayPath(loc.dbPath)}</code>, inside the repository checkout, which may sit in a synced folder.{" "}
        {loc.source === "repository" ? (
          <>
            To copy them to <code>{displayPath(loc.appDataDir)}</code>, stop the server and run <code>npm run data:relocate</code>. The
            copy is checked with SQLite&apos;s integrity check; the originals are never changed or deleted.
          </>
        ) : (
          <>
            They are used because <code>{loc.source}</code> points there. To move them, remove <code>{loc.source}</code> from your shell
            and <code>.env.local</code>, restart, and follow the instructions shown then.
          </>
        )}
      </div>
    );
  }
  if (loc.staleRepositoryCopy) {
    return (
      <div role="note" className="card mb-6 text-sm" data-testid="data-location-stale-copy">
        An older copy of your data remains in <code>{displayPath(loc.legacyDbPath)}</code> and is no longer used (the app uses{" "}
        <code>{displayPath(loc.dbPath)}</code>). Delete that folder yourself once you have checked the copy.
      </div>
    );
  }
  return null;
}
