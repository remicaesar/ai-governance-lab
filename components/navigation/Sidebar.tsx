import Link from "next/link";
import { cache } from "react";
import { getDb } from "@/lib/db";
import { resolveWorkspace } from "@/lib/db/workspace";
import { freshnessIndex, needsAttention } from "@/lib/services/source-checks";
import { listCandidates } from "@/lib/services/monitoring";
import { listSources } from "@/lib/services/library";
import { listSystems } from "@/lib/services/compliance";
import { GlassSurface } from "@/components/ui/GlassSurface";
import { PhoneQuickFind, PhoneTide, QuickBar, QuickFindProvider, type QuickFind } from "./GlassNav";
import { ThemeToggle } from "./ThemeToggle";
import { Mark } from "./icons";
import { MobileMenu, NavList, type NavGroup } from "./NavList";

/**
 * The app shell's navigation: the product's mark and the active workspace at
 * the top, pinned primary anchors (Dashboard and TIDE), the remaining
 * destinations grouped by core job (Learn, Sources, Comply, Track), and
 * settings and the theme at the foot. Counts appear only on queues that need
 * action, computed from the same services as the pages they lead to.
 */
const navModel = cache(async (): Promise<{ groups: NavGroup[]; scope: { label: string; detail: string }; find: QuickFind }> => {
  const db = getDb();
  const attention = [...freshnessIndex(db).values()].filter(needsAttention).length;
  const candidates = listCandidates(db, { status: "open" }).length;
  const ws = await resolveWorkspace();
  const groups: NavGroup[] = [
    {
      label: null,
      items: [
        { href: "/dashboard", label: "Dashboard", icon: "dashboard" },
        { href: "/tide", label: "TIDE", icon: "tide" },
      ],
    },
    {
      label: "Learn",
      items: [
        { href: "/academy", label: "Academy", icon: "academy" },
        { href: "/progress", label: "Progress", icon: "progress" },
        { href: "/portfolio", label: "Portfolio", icon: "portfolio" },
      ],
    },
    {
      label: "Sources",
      items: [
        { href: "/library", label: "Library", icon: "library", count: attention, countNoun: "records need attention" },
        { href: "/research", label: "Research Studio", icon: "research" },
      ],
    },
    {
      label: "Comply",
      items: [
        { href: "/compliance", label: "Compliance Lab", icon: "compliance" },
        { href: "/matters", label: "Client Matters", icon: "matters" },
        { href: "/artifacts", label: "Tools & Artifacts", icon: "tools" },
      ],
    },
    {
      label: "Track",
      items: [
        { href: "/policy", label: "Policy Observatory", icon: "policy", count: candidates, countNoun: "discovery candidates waiting" },
      ],
    },
  ];
  const scope = ws.kind === "matter" ? { label: ws.info.name, detail: ws.readOnly ? "Client matter · closed" : "Client matter" } : { label: "Study workspace", detail: "Fictional teaching data" };
  const find: QuickFind = {
    sources: listSources(db).map((r) => ({ value: r.id, label: r.title, description: [r.jurisdiction, r.authority].filter(Boolean).join(" · ") })),
    systems: ws.kind === "tide" ? [] : listSystems(ws.db).map((r) => ({ value: String(r.id), label: r.name, description: r.businessPurpose })),
    wsKey: ws.kind === "matter" ? ws.key : null,
  };
  return { groups, scope, find };
});

const SETTINGS = { href: "/settings", label: "Settings & Data", icon: "settings" } as const;

function Brand() {
  return (
    <Link href="/dashboard" className="flex items-center gap-2.5 rounded-md">
      <Mark />
      <span className="text-[15px] leading-tight font-semibold tracking-tight text-ink">AI Governance Lab</span>
    </Link>
  );
}

function Scope({ scope }: { scope: { label: string; detail: string } }) {
  return (
    <Link href="/matters" className="block rounded-xl bg-surface/70 px-3 py-2 ring-1 ring-line/70 transition-colors hover:bg-surface" data-testid="workspace-switcher">
      <span className="block truncate text-[13px] font-medium text-ink">{scope.label}</span>
      <span className="block text-xs text-muted">{scope.detail} · switch</span>
    </Link>
  );
}

export async function Sidebar() {
  const { groups, scope } = await navModel();
  return (
    <aside className="sticky top-0 hidden h-screen w-64 shrink-0 p-3 pr-0 lg:flex">
      {/* The navigation floats as a glass card over the ambient ground. */}
      <GlassSurface only="desktop" className="flex h-full w-full flex-col rounded-[24px]">
        <div className="space-y-4 px-4 pt-5 pb-4">
          <Brand />
          <Scope scope={scope} />
        </div>
        {/* Dashboard and TIDE are pinned: only the core-job groups below them scroll when the window is short. */}
        <nav aria-label="Main" className="flex min-h-0 flex-1 flex-col px-2 pb-4">
          <div className="mb-3 shrink-0 border-b border-line/60 pb-3">
            <NavList groups={groups.slice(0, 1)} emphasize />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <NavList groups={groups.slice(1)} />
          </div>
        </nav>
        <div className="space-y-2 border-t border-line/70 px-2 py-3">
          <NavList groups={[{ label: null, items: [SETTINGS] }]} />
          <div className="px-2.5">
            <ThemeToggle only="desktop" />
          </div>
        </div>
      </GlassSurface>
    </aside>
  );
}

/** Provides the quick-find list once for both the phone sheet and the desktop bar. */
export async function QuickFindShell({ children }: { children: React.ReactNode }) {
  const { find } = await navModel();
  return <QuickFindProvider find={find}>{children}</QuickFindProvider>;
}

/** Narrow screens: a 48px bar with the mark and a menu button that opens the navigation as a full-screen sheet, and TIDE floating at the thumb. */
export async function MobileNav() {
  const { groups, scope } = await navModel();
  return (
    <>
      <MobileMenu brand={<Brand />} search={<PhoneQuickFind />} scope={<Scope scope={scope} />} groups={[...groups, { label: null, items: [SETTINGS] }]} footer={<ThemeToggle />} />
      <PhoneTide />
    </>
  );
}

/** Wide screens: a sticky bar over the content with the glass quick-find and TIDE, the screen's one primary action, at the far end. */
export function TopBar() {
  return <QuickBar />;
}
