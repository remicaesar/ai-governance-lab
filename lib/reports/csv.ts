/**
 * CSV for the register products (RFC 4180): every field is quoted, a double
 * quote inside a field is doubled, line breaks inside a field are kept, and
 * records end with CRLF.
 *
 * Formula-injection guard: a spreadsheet treats a cell that starts with "=",
 * "+", "-" or "@" (and, in some programs, a tab or carriage return) as a
 * formula. Such a value is prefixed with a single quote, so it opens as text.
 * Recorded text is client data and must never execute.
 */
export type CsvTable = { head: string[]; rows: string[][] };

const FORMULA_START = /^[=+\-@\t\r]/;

/** One field, guarded and quoted. */
export function csvField(value: string): string {
  const v = FORMULA_START.test(value) ? `'${value}` : value;
  return `"${v.replace(/"/g, '""')}"`;
}

export function renderCsv(t: CsvTable): string {
  return [t.head, ...t.rows].map((r) => r.map(csvField).join(",")).join("\r\n") + "\r\n";
}
