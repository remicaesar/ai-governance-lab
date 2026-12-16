"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon, type IconName } from "./icons";

export type NavItem = { href: string; label: string; icon: IconName; count?: number; countNoun?: string };
export type NavGroup = { label: string | null; items: NavItem[] };

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(href + "/");
}

export function NavList({ groups, large = false, emphasize = false }: { groups: NavGroup[]; large?: boolean; emphasize?: boolean }) {
  const pathname = usePathname();
  return (
    <div className="space-y-5">
      {groups.map((g, gi) => (
        <div key={g.label ?? `g${gi}`}>
          {g.label ? <p className="mb-1 px-2.5 text-xs font-medium text-muted">{g.label}</p> : null}
          <ul className="space-y-0.5">
            {g.items.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`flex items-center gap-2.5 rounded-md px-2.5 transition-colors duration-100 ${large ? "min-h-11 text-[15px]" : "min-h-8 text-sm"} ${emphasize ? "font-medium" : ""} ${active ? "bg-active text-ink" : "text-muted hover:bg-surface-2 hover:text-ink"}`}
                  >
                    <Icon name={item.icon} className={active ? "text-ink" : ""} />
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    {item.count ? (
                      <span className="num rounded-full bg-surface px-1.5 text-xs leading-5 text-ink ring-1 ring-line">
                        {item.count}
                        <span className="sr-only"> {item.countNoun}</span>
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** The phone's navigation: a 48px bar and a full-screen sheet, closed again on every navigation. */
export function MobileMenu({ brand, search, scope, groups, footer }: { brand: React.ReactNode; search?: React.ReactNode; scope: React.ReactNode; groups: NavGroup[]; footer: React.ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [openedAt, setOpenedAt] = useState(pathname);
  // Close the sheet when the route changes (state adjusted during render, not in an effect).
  if (open && openedAt !== pathname) setOpen(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);
  return (
    <div className="sticky top-0 z-40 lg:hidden">
      <div className="flex h-12 items-center justify-between gap-2 border-b border-line/70 bg-bg/75 px-4 backdrop-blur-md backdrop-saturate-150 sm:px-6">
        {brand}
        <button
          type="button"
          className="-mr-2 inline-flex h-11 w-11 items-center justify-center rounded-md text-ink hover:bg-surface-2"
          aria-expanded={open}
          aria-controls="mobile-nav-sheet"
          aria-label="Open navigation"
          onClick={() => {
            setOpenedAt(pathname);
            setOpen(true);
          }}
        >
          <Icon name="menu" />
        </button>
      </div>
      {open ? (
        <div id="mobile-nav-sheet" role="dialog" aria-modal="true" aria-label="Navigation" className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-bg">
          <div className="flex h-12 shrink-0 items-center justify-between border-b border-line px-4">
            {brand}
            <button
              type="button"
              className="-mr-2 inline-flex h-11 w-11 items-center justify-center rounded-md text-ink hover:bg-surface-2"
              aria-label="Close navigation"
              onClick={() => setOpen(false)}
              autoFocus
            >
              <Icon name="close" />
            </button>
          </div>
          <div className="space-y-5 px-4 py-4">
            {search}
            {scope}
            <nav aria-label="Main (mobile)">
              <NavList groups={groups} large />
            </nav>
            <div className="border-t border-line px-2.5 pt-4">{footer}</div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
