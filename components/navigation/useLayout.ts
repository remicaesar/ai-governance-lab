"use client";

import { useSyncExternalStore } from "react";

/** The width at which the sidebar and the glass bar replace the phone bar. */
export const DESKTOP = "(min-width: 1024px)";

/**
 * Which layout is on screen, so only its glass is mounted (a glass surface
 * hidden with CSS still costs a canvas). "unknown" on the server and before
 * hydration.
 */
export function useLayout(): "desktop" | "mobile" | "unknown" {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(DESKTOP);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => (window.matchMedia(DESKTOP).matches ? "desktop" : "mobile"),
    () => "unknown",
  );
}
