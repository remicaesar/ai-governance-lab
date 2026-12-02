import Link from "next/link";
import { cache } from "react";
import { getDb } from "@/lib/db";
import { resolveWorkspace } from "@/lib/db/workspace";
import { freshnessIndex, needsAttention } from "@/lib/services/source-checks";
import { listCandidates } from "@/lib/services/monitoring";
import { ThemeToggle } from "./ThemeToggle";
import { Mark } from "./icons";
import { MobileMenu, NavList, type NavGroup } from "./NavList";

/**
 * The app shell's navigation: the product's mark and the active workspace at
 * the top, the Dashboard and TIDE (the PR governance dashboard), the other
 * destinations in three groups, settings and the theme at the
 * foot. Counts appear only on queues that need action, computed from the
 * same services as the pages they lead to.
 */
const navModel = cache(async (): Promise<{ groups: NavGroup[]; scope: { label: string; detail: string } }> => {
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
      label: "Study",
      items: [
        { href: "/academy", label: "Academy", icon: "academy" },
        { href: "/progress", label: "Progress", icon: "progress" },
        { href: "/portfolio", label: "Portfolio", icon: "portfolio" },
      ],
    },
    {
      label: "Research",
      items: [
        { href: "/library", label: "Library", icon: "library", count: attention, countNoun: "records need attention" },
        { href: "/policy", label: "Policy Observatory", icon: "policy", count: candidates, countNoun: "discovery candidates waiting" },
        { href: "/research", label: "Research Studio", icon: "research" },
      ],
    },
    {
      label: "Practice",
      items: [
        { href: "/compliance", label: "Compliance Lab", icon: "compliance" },
        { href: "/matters", label: "Client Matters", icon: "matters" },
        { href: "/artifacts", label: "Tools & Artifacts", icon: "tools" },
      ],
    },
  ];
  const scope = ws.kind === "matter" ? { label: ws.info.name, detail: ws.readOnly ? "Client matter · closed" : "Client matter" } : { label: "Study workspace", detail: "Fictional teaching data" };
  return { groups, scope };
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
    <Link href="/matters" className="block rounded-md border border-line bg-surface px-3 py-2 transition-colors hover:bg-surface-2" data-testid="workspace-switcher">
      <span className="block truncate text-[13px] font-medium text-ink">{scope.label}</span>
      <span className="block text-xs text-muted">{scope.detail} · switch</span>
    </Link>
  );
}

export async function Sidebar() {
  const { groups, scope } = await navModel();
  return (
    <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-line bg-bg lg:flex">
      <div className="space-y-4 px-4 pt-5 pb-4">
        <Brand />
        <Scope scope={scope} />
      </div>
      <nav aria-label="Main" className="flex-1 overflow-y-auto px-2 pb-4">
        <NavList groups={groups} />
      </nav>
      <div className="space-y-2 border-t border-line px-2 py-3">
        <NavList groups={[{ label: null, items: [SETTINGS] }]} />
        <div className="px-2.5">
          <ThemeToggle />
        </div>
      </div>
    </aside>
  );
}

/** Narrow screens: a 48px bar with the mark and a menu button that opens the navigation as a full-screen sheet. */
export async function MobileNav() {
  const { groups, scope } = await navModel();
  return <MobileMenu brand={<Brand />} scope={<Scope scope={scope} />} groups={[...groups, { label: null, items: [SETTINGS] }]} footer={<ThemeToggle />} />;
}
