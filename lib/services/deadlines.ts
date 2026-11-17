/**
 * Obligation deadlines tied to the law. A deadline is either a date entered by
 * hand or tied to a key date (data/frameworks/key-dates.json, through
 * `obligations.deadline_key`). A tied deadline follows its key date: pages and
 * reports show the key date's current date, and syncTiedDeadlines writes it
 * back to the stored `deadline` (with an audit row) whenever a database is
 * opened, so a corrected key date shipped with the app moves every deadline
 * tied to it. A closed matter is never written to; its pages still show the
 * current date next to the date recorded.
 */
import { eq, isNotNull } from "drizzle-orm";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { KEY_DATES, KEY_DATES_VERSION, findKeyDate, keyDateLabel, type KeyDate } from "@/lib/content/frameworks";

export type DeadlineView = {
  /** The deadline in force: the key date's current date when tied, else the date recorded. */
  date: string | null;
  /** The key date it is tied to, or null (entered by hand, or the key is no longer in the file). */
  keyDate: KeyDate | null;
  /** The key named on the record when it is no longer in key-dates.json. */
  missingKey: string | null;
  /** The stored date when it differs from the key date's (not yet synchronised, or a closed matter). */
  recorded: string | null;
};

export function deadlineView(o: { deadline: string | null; deadlineKey: string | null }, dates: readonly KeyDate[] = KEY_DATES): DeadlineView {
  if (!o.deadlineKey) return { date: o.deadline, keyDate: null, missingKey: null, recorded: null };
  const kd = findKeyDate(o.deadlineKey, dates);
  if (!kd) return { date: o.deadline, keyDate: null, missingKey: o.deadlineKey, recorded: null };
  return { date: kd.date, keyDate: kd, missingKey: null, recorded: o.deadline !== kd.date ? o.deadline : null };
}

/** The deadline as reports print it: "2027-12-02 — tied to Applies from: …". */
export function deadlineText(o: { deadline: string | null; deadlineKey: string | null }, dates: readonly KeyDate[] = KEY_DATES): string {
  const v = deadlineView(o, dates);
  if (v.keyDate) return `${v.date} — tied to ${keyDateLabel(v.keyDate)}${v.recorded ? ` (recorded as ${v.recorded})` : ""}`;
  if (v.missingKey) return `${v.date ?? "no date"} — tied to key date "${v.missingKey}", which is no longer in the key dates; re-enter the deadline`;
  return v.date ?? "";
}

/**
 * Moves every stored deadline tied to a key date whose date has changed, and
 * records each move in the audit trail (actor: the key-dates version). Skips a
 * closed matter. Returns the number of obligations moved.
 */
export function syncTiedDeadlines(db: DB, dates: readonly KeyDate[] = KEY_DATES, version = KEY_DATES_VERSION): number {
  const info = db.select().from(s.matterInfo).where(eq(s.matterInfo.id, 1)).get();
  if (info?.status === "closed") return 0;
  const tied = db.select().from(s.obligations).where(isNotNull(s.obligations.deadlineKey)).all();
  const moves = tied.flatMap((o) => {
    const kd = findKeyDate(o.deadlineKey, dates);
    return kd && kd.date !== o.deadline ? [{ o, date: kd.date }] : [];
  });
  if (!moves.length) return 0;
  db.transaction((tx) => {
    for (const { o, date } of moves) {
      const after = tx.update(s.obligations).set({ deadline: date }).where(eq(s.obligations.id, o.id)).returning().get();
      tx.insert(s.auditLog).values({ entity: "obligation", entityId: o.id, action: "update", before: o, after, actor: `key dates (${version})` }).run();
    }
  });
  return moves.length;
}
