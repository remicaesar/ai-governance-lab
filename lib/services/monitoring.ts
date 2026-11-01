/**
 * Future-ready adapter for automated official-source monitoring.
 *
 * NOT IMPLEMENTED. No adapter fetches anything in this release. The interface
 * documents what a real adapter must provide before it may be enabled: a
 * retrieval step against an official endpoint, a verification step that
 * checks the retrieved document, and a candidate record that a human reviews
 * before it enters the database as a regulatory development.
 */

export type MonitoringCandidate = {
  jurisdiction: string;
  title: string;
  eventType: string;
  eventDate: string;
  url: string;
  retrievedAt: string;
  contentHash: string; // hash of the retrieved document, for audit
  evidenceExcerpt: string; // verbatim excerpt supporting the date/type
};

export interface MonitoringAdapter {
  readonly id: string;
  readonly label: string;
  /** Whether a real retrieval + verification pipeline exists for this adapter. */
  readonly implemented: boolean;
  /** Retrieve candidate developments since a date. Must hit an official endpoint. */
  poll(since: string): Promise<MonitoringCandidate[]>;
}

class NotImplementedAdapter implements MonitoringAdapter {
  readonly implemented = false;
  constructor(
    readonly id: string,
    readonly label: string,
    readonly plannedEndpoint: string,
  ) {}
  async poll(): Promise<MonitoringCandidate[]> {
    throw new Error(`${this.label}: automated monitoring is not implemented. Use the manual 'Add development' workflow.`);
  }
}

export const MONITORING_ADAPTERS: (MonitoringAdapter & { plannedEndpoint: string })[] = [
  new NotImplementedAdapter("eu-cellar", "EU Publications Office (Cellar / EUR-Lex)", "https://publications.europa.eu/resource/celex/{CELEX} (content negotiation) and the Cellar SPARQL endpoint"),
  new NotImplementedAdapter("us-federal-register", "US Federal Register API", "https://www.federalregister.gov/api/v1/documents.json"),
  new NotImplementedAdapter("uk-govuk", "GOV.UK Content API", "https://www.gov.uk/api/content/{path}"),
  new NotImplementedAdapter("tr-resmi-gazete", "Türkiye Resmî Gazete", "https://www.resmigazete.gov.tr/ (daily index pages)"),
];
