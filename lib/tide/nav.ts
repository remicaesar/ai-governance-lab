import { TIDE_KEY } from "@/lib/services/tide";
import { wsHref } from "@/lib/workspace-href";

/**
 * Where TIDE's links lead (docs/TIDE.md). A GitHub repository is tracked
 * through TIDE's own "Connect a repository" form on /tide; the Compliance Lab's
 * repository page connects only a folder on the machine the app runs on, which
 * on the hosted copy means a folder on its data volume. The /tide header
 * button must not let the one be taken for the other.
 */
export const CONNECT_REPOSITORY_ANCHOR = "connect-repository";
export const CONNECT_REPOSITORY_HREF = `/tide#${CONNECT_REPOSITORY_ANCHOR}`;

/** The /tide header button: hosted, TIDE's own connect form; locally, the local-folder form in TIDE's workspace. */
export function tideHeaderAction(hosted: boolean): { label: string; href: string } {
  return hosted ? { label: "Connect a repository", href: CONNECT_REPOSITORY_HREF } : { label: "Local folders in TIDE", href: wsHref("/compliance/repositories", TIDE_KEY) };
}
