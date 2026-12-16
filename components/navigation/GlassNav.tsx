"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect } from "react";
import { GlassButton } from "@/components/liquid-glass";
import { GlassSearch, type GlassSearchItem } from "@/components/liquid-glass/glass-search";
import { GlassSurface } from "@/components/ui/GlassSurface";
import { wsHref } from "@/lib/workspace-href";
import { Icon } from "./icons";
import { useLayout } from "./useLayout";

/**
 * The glass layer of the shell ("Gazette & Lens"). Glass holds navigation and
 * controls: a quick-find over library records and AI systems, and TIDE as the
 * one primary action, pinned in a floating glass bar on wide screens and
 * floating at the thumb on phones, so it is one click away from every page at
 * every width.
 */
export type QuickFind = { sources: GlassSearchItem[]; systems: GlassSearchItem[]; wsKey: string | null };

const QuickFindContext = createContext<QuickFind | null>(null);

/** Provides the quick-find dataset once across both mobile and desktop shells so RSC payloads do not serialize it twice. */
export function QuickFindProvider({ find, children }: { find: QuickFind; children: React.ReactNode }) {
  return <QuickFindContext.Provider value={find}>{children}</QuickFindContext.Provider>;
}

function useQuickFind(prop?: QuickFind): QuickFind {
  const ctx = useContext(QuickFindContext);
  return prop ?? ctx ?? { sources: [], systems: [], wsKey: null };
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
export function PhoneQuickFind({ find }: { find?: QuickFind }) {
  return <QuickFindField find={useQuickFind(find)} className="w-full" />;
}

/** Wide screens: a floating glass bar, 60px tall under a 12px gap (72px in all, the sticky offset), with the quick-find at one end and TIDE at the other. */
export function QuickBar({ find }: { find?: QuickFind }) {
  const layout = useLayout();
  const resolved = useQuickFind(find);
  useQuickFindShortcut();
  return (
    <div className="sticky top-0 z-30 hidden lg:block">
      <div className="mx-auto max-w-[1440px] px-8 pt-3 xl:px-10">
        <GlassSurface only="desktop" className="flex h-[60px] items-center justify-between gap-6 rounded-full py-1.5 pr-1.5 pl-2" data-testid="glass-bar">
          {layout === "mobile" ? <span /> : <QuickFindField find={resolved} className="w-full max-w-[460px]" hint />}
          <TideButton size="lg" only="desktop" />
        </GlassSurface>
      </div>
    </div>
  );
}

/** Phones: TIDE floats as a glass button at the thumb, over every page, above the safe area. */
export function PhoneTide() {
  return (
    <div className="fixed right-4 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-40 lg:hidden">
      <TideButton size="lg" only="mobile" />
    </div>
  );
}
