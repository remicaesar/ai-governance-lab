"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "./ThemeToggle";

const NAV: { href: string; label: string }[] = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/academy", label: "Academy" },
  { href: "/library", label: "Library" },
  { href: "/matters", label: "Client Matters" },
  { href: "/compliance", label: "Compliance Lab" },
  { href: "/policy", label: "Policy Observatory" },
  { href: "/research", label: "Research Studio" },
  { href: "/progress", label: "Progress" },
  { href: "/artifacts", label: "Tools & Artifacts" },
  { href: "/portfolio", label: "Portfolio" },
  { href: "/settings", label: "Settings & Data" },
];

export function Sidebar() {
  const pathname = usePathname();
  return (
    <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col border-r border-line bg-surface md:flex">
      <div className="px-4 pt-5 pb-4">
        <Link href="/dashboard" className="block text-sm font-semibold tracking-tight">
          AI Governance Lab
        </Link>
        <p className="mt-0.5 text-xs text-muted">Local · single user</p>
      </div>
      <nav aria-label="Main" className="flex-1 overflow-y-auto px-2">
        <ul className="space-y-0.5">
          {NAV.map((item) => {
            const active = pathname === item.href || pathname.startsWith(item.href + "/");
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`block rounded px-2.5 py-1.5 text-sm ${active ? "bg-surface-2 font-semibold text-ink" : "text-muted hover:bg-surface-2 hover:text-ink"}`}
                >
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="border-t border-line px-4 py-3">
        <ThemeToggle />
      </div>
    </aside>
  );
}

/** Compact navigation for narrow screens. */
export function MobileNav() {
  return (
    <nav aria-label="Main (mobile)" className="mb-4 flex flex-wrap gap-2 md:hidden">
      {NAV.map((i) => (
        <Link key={i.href} href={i.href} className="btn">
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
