"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { GlassButton } from "@/components/liquid-glass";
import { GlassSearch, type GlassSearchItem } from "@/components/liquid-glass/glass-search";
import { wsHref } from "@/lib/workspace-href";
import { Icon } from "./icons";

/**
 * The glass layer of the shell (prototype "Gazette & Lens", round 1). The
 * sidebar stays as it was; glass sits only on controls: a quick-find over
 * library records and AI systems, and TIDE as the one primary action, pinned
 * in a sticky bar on wide screens and in the sticky phone bar on narrow ones,
 * so it is one click away from every page at every width.
 */
export type QuickFind = { sources: GlassSearchItem[]; systems: GlassSearchItem[]; wsKey: string | null };

/** Which layout is on screen, so only its glass is mounted (a hidden glass surface still costs a canvas). Unknown before hydration. */
const DESKTOP = "(min-width: 1024px)";
function useLayout(): "desktop" | "mobile" | "unknown" {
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

/** TIDE, the primary action: ink glass, with its icon; marked as the current page while on /tide. */
export function TideButton({ size = "md", only = "mobile" }: { size?: "sm" | "md" | "lg"; only?: "mobile" | "desktop" }) {
  const pathname = usePathname();
  const layout = useLayout();
  const active = pathname === "/tide" || pathname.startsWith("/tide/");
  // Server render and first paint: a plain ink pill of the same size, replaced by the glass once the layout is known.
  if (layout === "unknown") {
    return (
      <Link
        href="/tide"
        aria-current={active ? "page" : undefined}
        className={`inline-flex items-center gap-2 rounded-full bg-primary font-semibold text-primary-contrast ${size === "sm" ? "h-8 px-4 text-[13px]" : size === "lg" ? "h-12 px-6 text-[15px]" : "h-10 px-5 text-sm"}`}
      >
        <Icon name="tide" />
        TIDE
      </Link>
    );
  }
  if (layout !== only) return null;
  return (
    <GlassButton asChild size={size} material="tinted" className="bg-primary text-primary-contrast" icon={<Icon name="tide" />}>
      <Link href="/tide" aria-current={active ? "page" : undefined} aria-label="TIDE: pull-request governance dashboard">
        TIDE
      </Link>
    </GlassButton>
  );
}

/** ⌘K / Ctrl+K anywhere, or "/" outside a field, puts the cursor in the quick-find. */
function useQuickFindShortcut() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName));
      const combo = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k";
      if (!combo && !(e.key === "/" && !typing)) return;
      const input = [...document.querySelectorAll<HTMLInputElement>("[data-quickfind] input")].find((i) => i.offsetParent !== null);
      if (!input) return;
      e.preventDefault();
      input.focus();
      input.select();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
}

function QuickFindField({ find, className, hint = false }: { find: QuickFind; className: string; hint?: boolean }) {
  const router = useRouter();
  return (
    <div data-quickfind="" className={className}>
    <GlassSearch
      label="Find a source or AI system"
      placeholder={hint ? "Find a source or AI system   ⌘K" : "Find a source or AI system"}
      tint={0.9}
      className="w-full"
      layers={[
        { value: "sources", label: "Sources", icon: <Icon name="library" />, items: find.sources },
        { value: "systems", label: "AI systems", icon: <Icon name="compliance" />, items: find.systems },
      ]}
      onAction={(item, layer) => {
        if (layer.value === "sources") router.push(`/library/${encodeURIComponent(item.value)}`);
        else {
          const href = `/compliance/systems/${encodeURIComponent(item.value)}`;
          router.push(find.wsKey ? wsHref(href, find.wsKey) : href);
        }
      }}
    />
    </div>
  );
}

/** The phone's quick-find, at the top of the navigation sheet. */
export function PhoneQuickFind({ find }: { find: QuickFind }) {
  return <QuickFindField find={find} className="w-full" />;
}

/** Wide screens: one 48px row in a sticky 72px bar over the content: the quick-find at one end, TIDE at the other. */
export function QuickBar({ find }: { find: QuickFind }) {
  const layout = useLayout();
  useQuickFindShortcut();
  return (
    <div className="sticky top-0 z-30 hidden border-b border-line bg-bg lg:block">
      <div className="mx-auto flex h-[72px] max-w-[1440px] items-center justify-between gap-6 px-8 xl:px-10">
        {layout === "mobile" ? <span /> : <QuickFindField find={find} className="w-full max-w-[460px]" hint />}
        <TideButton size="lg" only="desktop" />
      </div>
    </div>
  );
}
