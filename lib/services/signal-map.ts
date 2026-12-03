/**
 * The obligation-to-signal map and the crosswalk with statuses from a study
 * database (or a matter's): each provision takes the basis it has on its
 * Library record there, so a sign-off recorded in the app shows at once.
 * Read-only.
 */
import type { DB } from "@/lib/db/open";
import { crosswalkWithStatus, signalMapWithStatus } from "@/lib/signal-map";
import { provisionBasis } from "./provisions";

export function signalMapWithStatusFromDb(db: DB) {
  return signalMapWithStatus((sourceId, reference) => provisionBasis(db, sourceId, reference));
}

export function crosswalkWithStatusFromDb(db: DB) {
  return crosswalkWithStatus((sourceId, reference) => provisionBasis(db, sourceId, reference));
}
