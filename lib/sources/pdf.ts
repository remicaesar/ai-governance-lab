/**
 * PDF text for hashing, with unpdf (a pinned, serverless build of PDF.js).
 *
 * Extraction emits text in layout order, so a page's footer or header
 * number can land between two words of a sentence that crosses a page
 * break. Two defences, before the hash is taken:
 *
 * 1. by position: a text item that is only a page number ("7", "- 7 -",
 *    "Page 7 of 21", "7/21") and sits in the top or bottom band of its page
 *    is dropped before lines are built;
 * 2. by line: any line that is still only a page number is dropped
 *    (stripPageNoise).
 */
import { getDocumentProxy } from "unpdf";
import { stripPageNoise } from "./normalise";

/** Fraction of the page height, from the top and from the bottom, treated as header and footer. */
export const MARGIN_BAND = 0.1;

const PAGE_NUMBER_ITEM = /^\s*(?:(?:page|sayfa)\s*)?-?\s*\d{1,4}\s*-?(?:\s*(?:of|\/)\s*\d{1,4})?\s*$/i;

type Item = { str: string; transform?: number[]; hasEOL?: boolean };

/** Text items of one page joined into lines, without page-number items in the margins. */
export function pageItemsToText(items: Item[], pageHeight: number): string {
  const lines: string[] = [];
  let line = "";
  let lastY: number | null = null;
  for (const it of items) {
    const y = it.transform?.[5];
    const inMargin = typeof y === "number" && pageHeight > 0 && (y < pageHeight * MARGIN_BAND || y > pageHeight * (1 - MARGIN_BAND));
    if (inMargin && PAGE_NUMBER_ITEM.test(it.str)) continue;
    if (typeof y === "number" && lastY !== null && Math.abs(y - lastY) > 2 && line.trim()) {
      lines.push(line);
      line = "";
    }
    line += it.str;
    if (typeof y === "number") lastY = y;
    if (it.hasEOL) {
      lines.push(line);
      line = "";
    }
  }
  if (line.trim()) lines.push(line);
  return lines.join("\n");
}

/** Normalised text of a whole PDF, page-number noise removed. */
export async function pdfToText(data: Uint8Array): Promise<{ text: string; pages: number }> {
  const pdf = await getDocumentProxy(new Uint8Array(data), { verbosity: 0 });
  try {
    const pages: string[] = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const height = page.getViewport({ scale: 1 }).height;
      const content = await page.getTextContent();
      pages.push(pageItemsToText(content.items as Item[], height));
      page.cleanup();
    }
    return { text: stripPageNoise(pages.join("\n")), pages: pdf.numPages };
  } finally {
    await pdf.cleanup();
  }
}
