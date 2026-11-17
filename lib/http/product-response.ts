import type { Workspace } from "@/lib/db/workspace";
import { FORMAT_LABELS, PRODUCT_FORMATS, downloadBasename, getProduct, subjectName, type FilenameScope, type ProductFormat } from "@/lib/reports/catalogue";
import { renderCsv } from "@/lib/reports/csv";
import type { ReportDoc } from "@/lib/reports/document";
import { renderDocx } from "@/lib/reports/render-docx";
import { renderMarkdown } from "@/lib/reports/render-markdown";
import { getIssueVersion, workingCopy } from "@/lib/services/report-issues";

const TYPES: Record<ProductFormat, string> = {
  md: "text/markdown; charset=utf-8",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  csv: "text/csv; charset=utf-8",
};

const text = (status: number, body: string) => new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

/** The file-name scope of a workspace: the matter slug, and whether the matter is under heightened confidentiality. */
export function filenameScope(ws: Workspace): FilenameScope {
  return ws.kind === "matter" ? { matterSlug: ws.key, heightened: ws.info.confidentiality === "heightened" } : { matterSlug: null, heightened: false };
}

/**
 * One report product as a download. `format` is md, docx or csv (when the
 * product offers it); `version` returns that stored version exactly as it was
 * prepared or issued, otherwise a working copy is built from the records as
 * they stand (`changelog=1` adds the Change log annex where the product has one).
 */
export async function productResponse(ws: Workspace, productId: string, params: URLSearchParams): Promise<Response> {
  const product = getProduct(productId);
  if (!product) return text(404, "Unknown report product.");
  const format = (params.get("format") ?? "md") as ProductFormat;
  if (!PRODUCT_FORMATS.includes(format) || !product.formats.includes(format)) return text(400, `${product.title} is available as ${product.formats.map((f) => FORMAT_LABELS[f]).join(", ")}.`);
  const subjectId = Number(params.get("subject"));
  if (!Number.isInteger(subjectId) || subjectId <= 0) return text(400, "Say which system or organisation the report is about (subject).");
  const rawVersion = params.get("version");

  let doc: ReportDoc;
  let markdown: string;
  let csv: string | null;
  let version: number | undefined;
  let name = subjectName(ws.db, product.subject, subjectId);
  if (rawVersion) {
    version = Number(rawVersion);
    const row = Number.isInteger(version) && version > 0 ? getIssueVersion(ws.db, product.id, subjectId, version) : null;
    if (!row) return text(404, "No such version.");
    doc = row.doc as unknown as ReportDoc;
    markdown = row.markdown;
    csv = row.csv;
    name ??= `${product.subject}-${subjectId}`; // the subject may have been deleted since; its versions remain
  } else {
    const built = workingCopy(ws.db, product.id, subjectId, { changeLog: params.get("changelog") === "1" });
    if (!built || !name) return text(404, "Not found");
    doc = built.doc;
    markdown = renderMarkdown(doc);
    csv = built.csv ? renderCsv(built.csv) : null;
  }
  const basename = downloadBasename(filenameScope(ws), product, { id: subjectId, name }, version);
  const headers = { "Content-Type": TYPES[format], "Content-Disposition": `attachment; filename="${basename}.${format}"` };
  if (format === "docx") return new Response(new Uint8Array(await renderDocx(doc)), { headers });
  if (format === "csv") return csv === null ? text(404, "No CSV was stored for this version.") : new Response(csv, { headers });
  return new Response(markdown, { headers });
}
