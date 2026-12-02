/**
 * The navigation's one icon set: 16px outline glyphs at a 1.5px stroke, drawn
 * for this app (no icon library). Decorative only: every use sits beside a
 * visible label, so the SVGs are hidden from assistive technology.
 */
export type IconName = "dashboard" | "academy" | "progress" | "portfolio" | "library" | "policy" | "research" | "compliance" | "matters" | "tide" | "tools" | "settings" | "menu" | "close";

const PATHS: Record<IconName, React.ReactNode> = {
  tide: (
    <>
      <path d="M2 6.5c1-1 2-1 3 0s2 1 3 0 2-1 3 0 2 1 3 0" />
      <path d="M2 10.5c1-1 2-1 3 0s2 1 3 0 2-1 3 0 2 1 3 0" />
    </>
  ),
  dashboard: (
    <>
      <rect x="2" y="2" width="5" height="6" rx="1" />
      <rect x="9" y="2" width="5" height="3.5" rx="1" />
      <rect x="9" y="7.5" width="5" height="6.5" rx="1" />
      <rect x="2" y="10" width="5" height="4" rx="1" />
    </>
  ),
  academy: (
    <>
      <path d="M8 4.2C6.6 3.2 4.6 2.8 2 3v9.5c2.6-.2 4.6.2 6 1.2 1.4-1 3.4-1.4 6-1.2V3c-2.6-.2-4.6.2-6 1.2Z" />
      <path d="M8 4.2v9.5" />
    </>
  ),
  progress: (
    <>
      <path d="M2 13.5h12" />
      <path d="M3 10.5 6.2 7l2.6 2.2L13 4.5" />
    </>
  ),
  portfolio: <path d="M2 4.5c0-.6.4-1 1-1h3.3l1.4 1.6H13c.6 0 1 .4 1 1v6.4c0 .6-.4 1-1 1H3c-.6 0-1-.4-1-1V4.5Z" />,
  library: (
    <>
      <path d="M2 5.5 8 2.5l6 3" />
      <path d="M3.5 6.5v5.5M6.5 6.5v5.5M9.5 6.5v5.5M12.5 6.5v5.5" />
      <path d="M2 13.5h12" />
    </>
  ),
  policy: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M2 8h12" />
      <path d="M8 2c1.7 1.7 2.5 3.7 2.5 6S9.7 12.3 8 14C6.3 12.3 5.5 10.3 5.5 8S6.3 3.7 8 2Z" />
    </>
  ),
  research: (
    <>
      <path d="M10.8 2.7 13.3 5.2 6 12.5l-3.3.8.8-3.3 7.3-7.3Z" />
      <path d="M9.5 4 12 6.5" />
    </>
  ),
  compliance: (
    <>
      <path d="M8 1.8 13 3.6v4c0 3-2.1 5.3-5 6.6-2.9-1.3-5-3.6-5-6.6v-4l5-1.8Z" />
      <path d="m5.8 8 1.5 1.5 3-3" />
    </>
  ),
  matters: (
    <>
      <rect x="2" y="5" width="12" height="8.5" rx="1" />
      <path d="M5.5 5V3.5c0-.6.4-1 1-1h3c.6 0 1 .4 1 1V5" />
      <path d="M2 8.5h12" />
    </>
  ),
  tools: (
    <>
      <rect x="2" y="2" width="7.5" height="7.5" rx="1" />
      <path d="M6.5 11.5v1.5c0 .6.4 1 1 1H13c.6 0 1-.4 1-1V7.5c0-.6-.4-1-1-1h-1.5" />
    </>
  ),
  settings: (
    <>
      <path d="M2 4h3M8 4h6M2 8h7.5M12.5 8H14M2 12h2M7 12h7" />
      <circle cx="6.5" cy="4" r="1.5" />
      <circle cx="11" cy="8" r="1.5" />
      <circle cx="5.5" cy="12" r="1.5" />
    </>
  ),
  menu: <path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" />,
  close: <path d="m4 4 8 8M12 4l-8 8" />,
};

export function Icon({ name, className = "" }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={`shrink-0 ${className}`}
    >
      {PATHS[name]}
    </svg>
  );
}

/** The product's mark: the section sign of a statute, in the data hue. */
export function Mark({ className = "" }: { className?: string }) {
  return (
    <span aria-hidden="true" className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-accent text-[17px] leading-none font-semibold text-accent-contrast ${className}`}>
      §
    </span>
  );
}
