"use client";

import { useRouter } from "next/navigation";
import { GlassTabs } from "@/components/liquid-glass/glass-tabs";

/**
 * The Library's freshness switch: every record, or only those that need
 * attention. It navigates to the same `attention` filter the filter form sets
 * (the page reads `attention === "1"` and nothing else), keeping the other
 * filters as they are.
 */
export function FreshnessTabs({ attentionOnly, allHref, attentionHref }: { attentionOnly: boolean; allHref: string; attentionHref: string }) {
  const router = useRouter();
  return (
    <GlassTabs<"all" | "attention">
      aria-label="Records to list"
      size="sm"
      value={attentionOnly ? "attention" : "all"}
      onValueChange={(v) => router.push(v === "attention" ? attentionHref : allHref)}
      highlightClassName="bg-surface"
      className="shrink-0"
      options={[
        { value: "all", label: "All" },
        { value: "attention", label: "Needs attention" },
      ]}
    />
  );
}
