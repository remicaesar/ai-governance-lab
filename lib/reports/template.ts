/**
 * The identity of every report the Lab renders, in one place, so a letterhead
 * or a firm name can be added later without touching the report builders or
 * the renderers. Today it is deliberately neutral: no firm name, no letterhead,
 * and the confidentiality legend below on every client-matter export.
 */
export type ReportTemplate = {
  /** The legend printed at the top and in every page header of a client-matter export. */
  legend: string;
  /** The Word document's "creator" property. */
  creator: string;
  /** The body font of Word exports. */
  font: string;
  /** Lines printed above the title (a letterhead), none today. */
  letterhead: string[];
};

export const TEMPLATE: ReportTemplate = {
  legend: "Confidential - draft for review by counsel",
  creator: "AI Governance Lab (local)",
  font: "Calibri",
  letterhead: [],
};

/** The legend a document gets: the template's legend in a client matter, none in the study workspace. */
export const legendFor = (inMatter: boolean): string | null => (inMatter ? TEMPLATE.legend : null);
