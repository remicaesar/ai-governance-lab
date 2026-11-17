"use client";

import { useSyncExternalStore } from "react";

type Theme = "system" | "light" | "dark";

function read(): Theme {
  try {
    const t = localStorage.getItem("aigl-theme");
    return t === "light" || t === "dark" ? t : "system";
  } catch {
    return "system";
  }
}

const listeners = new Set<() => void>();
function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, read, () => "system" as Theme);
  function set(next: Theme) {
    try {
      if (next === "system") localStorage.removeItem("aigl-theme");
      else localStorage.setItem("aigl-theme", next);
    } catch {
      /* storage unavailable: theme still applies for this page view */
    }
    if (next === "system") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", next);
    listeners.forEach((l) => l());
  }
  return (
    <label className="flex items-center justify-between gap-2 text-xs text-muted">
      Theme
      <select name="theme" className="input w-auto py-0.5 text-xs" value={theme} onChange={(e) => set(e.target.value as Theme)} aria-label="Colour theme">
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  );
}
