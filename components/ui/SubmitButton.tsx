"use client";

import { useFormStatus } from "react-dom";

export function SubmitButton({ children, primary = true, pendingLabel = "Saving…", ...rest }: { children: React.ReactNode; primary?: boolean; pendingLabel?: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={primary ? "btn-primary" : "btn"} disabled={pending} aria-disabled={pending} {...rest}>
      {pending ? pendingLabel : children}
    </button>
  );
}
