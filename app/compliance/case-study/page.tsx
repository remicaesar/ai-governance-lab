import { redirect } from "next/navigation";
import { caseHref } from "@/lib/content/cases";

/** The original single-case page; the Quillmere case now lives with the other case packs. */
export default function CaseStudyPage() {
  redirect(caseHref("fintech-credit-scoring"));
}
