"use client";

import { useActionState, useState } from "react";
import { saveWrittenWorkAction } from "@/app/actions/learning";
import type { ActionResult } from "@/app/actions/util";

export function WrittenWorkEditor({
  contextType,
  contextId,
  exerciseId,
  initialBody,
  lastSaved,
  rows = 16,
  label = "Your answer",
}: {
  contextType: "lesson" | "case_study";
  contextId: string;
  exerciseId: string;
  initialBody: string;
  lastSaved: string | null;
  rows?: number;
  label?: string;
}) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(saveWrittenWorkAction, null);
  const [body, setBody] = useState(initialBody);
  const words = body.trim() ? body.trim().split(/\s+/).length : 0;
  const id = `ww-${contextType}-${exerciseId}`;
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="contextType" value={contextType} />
      <input type="hidden" name="contextId" value={contextId} />
      <input type="hidden" name="exerciseId" value={exerciseId} />
      <label htmlFor={id} className="label">
        {label}
      </label>
      <textarea id={id} name="body" rows={rows} className="input font-serif text-[15px] leading-relaxed" value={body} onChange={(e) => setBody(e.target.value)} />
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn-primary" disabled={pending}>
          {pending ? "Saving…" : "Save answer"}
        </button>
        <span className="text-xs text-muted">
          {words} words{lastSaved ? ` · last saved ${lastSaved.replace("T", " ").slice(0, 16)} UTC` : " · not yet saved"}
        </span>
        {state ? (
          <span role="status" className={`text-sm ${state.ok ? "text-ok" : "text-bad"}`}>
            {state.message}
          </span>
        ) : null}
      </div>
    </form>
  );
}
