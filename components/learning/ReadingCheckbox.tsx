"use client";

import { useTransition } from "react";
import { toggleReadingAction } from "@/app/actions/learning";

export function ReadingCheckbox({ slug, sourceId, done, label }: { slug: string; sourceId: string; done: boolean; label: string }) {
  const [pending, start] = useTransition();
  return (
    <label className="inline-flex items-center gap-1.5 text-xs text-muted">
      <input
        type="checkbox"
        defaultChecked={done}
        disabled={pending}
        onChange={(e) => {
          const v = e.currentTarget.checked;
          start(() => toggleReadingAction(slug, sourceId, v));
        }}
        aria-label={`Mark reading as done: ${label}`}
      />
      {pending ? "Saving…" : "Read"}
    </label>
  );
}
