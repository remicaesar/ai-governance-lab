"use client";

import { useSyncExternalStore } from "react";
import { GlassTabs } from "@/components/liquid-glass/glass-tabs";
import { useLayout } from "./useLayout";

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

/** The theme switch, as glass tabs. `only` names the layout it is shown in, so the copy in the other layout's (hidden) navigation mounts no glass. */
export function ThemeToggle({ only }: { only?: "desktop" | "mobile" }) {
  const theme = useSyncExternalStore(subscribe, read, () => "system" as Theme);
  const layout = useLayout();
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
  if (only && layout !== "unknown" && layout !== only) return null;
  return (
    <div className="flex">
      <GlassTabs<Theme>
        aria-label="Colour theme"
        size="sm"
        value={theme}
        onValueChange={set}
        highlightClassName="bg-surface"
        options={[
          { value: "system", label: "System" },
          { value: "light", label: "Light" },
          { value: "dark", label: "Dark" },
        ]}
      />
    </div>
  );
}
