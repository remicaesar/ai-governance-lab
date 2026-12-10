"use client";

import Link from "next/link";
import { GlassButton, GlassButtonGroupItem } from "@/components/liquid-glass";

/**
 * Liquid Glass links for server pages. The glass components take their link
 * through `asChild` (React.Children.only), which rejects an element a server
 * component passes across the client boundary while its module is still
 * loading; building the link here, on the client, avoids that.
 * `download` routes (file exports) use a plain <a>, as before.
 */
type Common = { href: string; children: string; testId?: string; plain?: boolean };

/** The glass clones this with its classes, handlers and ref, so everything it is given goes on the anchor. */
function Anchor({ href, children, testId, plain, ...rest }: Common & React.ComponentPropsWithRef<"a">) {
  return plain ? (
    <a {...rest} href={href} data-testid={testId}>
      {children}
    </a>
  ) : (
    <Link {...rest} href={href} data-testid={testId}>
      {children}
    </Link>
  );
}

/** One link in a GlassButtonGroup. */
export function GlassLinkItem(props: Common) {
  return (
    <GlassButtonGroupItem asChild>
      <Anchor {...props} />
    </GlassButtonGroupItem>
  );
}

/** A glass link button: `primary` is the screen's main action in ink, otherwise white glass. */
export function GlassLinkButton({ primary = false, ...props }: Common & { primary?: boolean }) {
  return (
    <GlassButton asChild material="tinted" className={primary ? "bg-primary text-primary-contrast" : "bg-surface text-ink"}>
      <Anchor {...props} />
    </GlassButton>
  );
}
