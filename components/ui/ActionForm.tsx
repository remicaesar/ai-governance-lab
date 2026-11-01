"use client";

import { useActionState } from "react";

export type ActionState = { ok: boolean; message: string } | null;

/**
 * A form bound to a server action that returns { ok, message }. The message is
 * shown only after the server has actually responded, so a "Saved" notice
 * always reflects a completed database write.
 */
export function ActionForm({
  action,
  children,
  className,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  children: React.ReactNode;
  className?: string;
}) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className={className}>
      {children}
      {state ? (
        <p role="status" className={`mt-2 text-sm ${state.ok ? "text-ok" : "text-bad"}`}>
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
