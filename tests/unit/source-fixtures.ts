/**
 * Recorded fixtures (tests/fixtures/sources) and a stand-in HTTP client that
 * serves them, so the source-refresh tests never touch the network.
 */
import fs from "node:fs";
import path from "node:path";
import type { Http, HttpResponse } from "@/lib/sources/fetchers/http";

export const FIXTURES = path.join(process.cwd(), "tests", "fixtures", "sources");

export function fixture(name: string): string {
  return fs.readFileSync(path.join(FIXTURES, name), "utf8");
}

export type Route = { status?: number; body: string | Buffer; contentType?: string };

/** An Http that answers from a URL → response map (404 for anything else) and records every URL requested. */
export function fakeHttp(routes: Record<string, Route | (() => Route)>): Http & { calls: string[] } {
  const calls: string[] = [];
  const http = (async (url: string): Promise<HttpResponse> => {
    calls.push(url);
    const r = routes[url];
    const route = typeof r === "function" ? r() : r;
    if (!route) return { status: 404, url, contentType: "text/html", body: Buffer.from("<html><head><title>Not found</title></head><body>Not found</body></html>") };
    return { status: route.status ?? 200, url, contentType: route.contentType ?? "text/html; charset=utf-8", body: Buffer.isBuffer(route.body) ? route.body : Buffer.from(route.body, "utf8") };
  }) as Http & { calls: string[] };
  http.calls = calls;
  return http;
}

/**
 * A minimal PDF (Helvetica text, one content stream per page) so PDF
 * extraction can be tested without a binary fixture. Each page has body
 * lines from the top and a footer line near the bottom margin.
 */
export function makePdf(pages: { lines: string[]; footer?: string }[]): Buffer {
  const objects: string[] = [];
  const add = (body: string) => objects.push(body); // the new length is the 1-based object number
  const esc = (t: string) => t.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  add("<< /Type /Catalog /Pages 2 0 R >>");
  add("PAGES");
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const pageIds: number[] = [];
  for (const p of pages) {
    const ops = ["BT", "/F1 11 Tf"];
    p.lines.forEach((l, i) => ops.push(`1 0 0 1 72 ${760 - i * 16} Tm (${esc(l)}) Tj`));
    if (p.footer) ops.push(`1 0 0 1 290 30 Tm (${esc(p.footer)}) Tj`);
    ops.push("ET");
    const stream = ops.join("\n");
    const content = add(`<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`);
    pageIds.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${content} 0 R >>`));
  }
  objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out, "latin1"));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}
