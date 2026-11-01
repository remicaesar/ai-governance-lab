import { ZodError } from "zod";

export type ActionResult = { ok: boolean; message: string };

export function errorMessage(e: unknown): string {
  if (e instanceof ZodError) {
    return e.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ");
  }
  if (e instanceof Error) return e.message;
  return "Unexpected error.";
}

export function str(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
}
