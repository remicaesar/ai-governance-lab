"use client";

import { GlassCard } from "@/components/liquid-glass";
import { useLayout } from "@/components/navigation/useLayout";

/**
 * A liquid-glass card for the shell and for short-text tiles. Glass sits only
 * on navigation and on tiles with a line or two of text: long legal text and
 * dense tables stay on the solid surfaces (`.panel`, `.card`).
 *
 * The kit's canvas is mounted only where the glass is seen: `only` names the
 * layout it belongs to (the sidebar is desktop-only, for example). On the
 * server, before hydration and in the other layout, the same look is drawn in
 * CSS (the kit's own fallback: a white or dark tint over a frosted backdrop),
 * so nothing jumps when the glass takes over.
 */
export function GlassSurface({ only, className = "", children, ...rest }: { only?: "desktop" | "mobile"; className?: string; children: React.ReactNode } & Omit<React.HTMLAttributes<HTMLDivElement>, "className" | "children">) {
  const layout = useLayout();
  if (layout !== "unknown" && (!only || layout === only)) {
    return (
      <GlassCard className={className} {...rest}>
        {children}
      </GlassCard>
    );
  }
  return (
    <div className={`glass-fallback ${/(^|\s)rounded-/.test(className) ? "" : "rounded-[28px]"} ${className}`} {...rest}>
      {children}
    </div>
  );
}
