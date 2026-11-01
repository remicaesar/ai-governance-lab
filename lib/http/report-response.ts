import type { ReportDoc } from "@/lib/reports/document";
import { renderDocx } from "@/lib/reports/render-docx";
import { renderMarkdown } from "@/lib/reports/render-markdown";

/** Returns a report as a Markdown or Word download (format=md|docx). */
export async function reportResponse(doc: ReportDoc, format: string | null, basename: string): Promise<Response> {
  if (format === "docx") {
    const buf = await renderDocx(doc);
    return new Response(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": `attachment; filename="${basename}.docx"`,
      },
    });
  }
  return new Response(renderMarkdown(doc), {
    headers: { "Content-Type": "text/markdown; charset=utf-8", "Content-Disposition": `attachment; filename="${basename}.md"` },
  });
}
