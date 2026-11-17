/**
 * Discovery ("monitoring") types shared by the adapters, the discovery run
 * and the candidate queue. Pure: no network and no database.
 */
import type { DevelopmentEventType, Jurisdiction } from "@/lib/models/taxonomy";

export const ADAPTER_IDS = ["us-federal-register", "eu-cellar", "uk-govuk", "tr-resmi-gazete"] as const;
export type AdapterId = (typeof ADAPTER_IDS)[number];

export const CANDIDATE_KINDS = ["development", "newer_version"] as const;
export type CandidateKind = (typeof CANDIDATE_KINDS)[number];
export const CANDIDATE_KIND_LABELS: Record<CandidateKind, string> = {
  development: "Possible development",
  newer_version: "Newer version of a library record",
};

export const CANDIDATE_STATUSES = ["open", "accepted", "dismissed"] as const;
export type CandidateStatus = (typeof CANDIDATE_STATUSES)[number];

/** What an adapter reports about one document it found on an official endpoint. */
export type MonitoringCandidate = {
  adapter: AdapterId;
  /** Stable identity across runs, e.g. "fr:2026-23370". */
  candidateKey: string;
  kind: CandidateKind;
  jurisdiction: Jurisdiction;
  title: string;
  /** Suggested from the document's own metadata; the person accepting decides. */
  eventType: DevelopmentEventType;
  eventDate: string;
  url: string;
  /** The library record the candidate concerns (the watched act, for newer_version). */
  relatedSourceId: string | null;
  retrievedAt: string;
  /** SHA-256 of the endpoint response the candidate was read from, for audit. */
  contentHash: string;
  /** Verbatim text from the official response supporting the title, date and type. */
  evidenceExcerpt: string;
};

/** One request an adapter made, for the run report. */
export type AdapterRequest = { url: string; status: number | null; bytes: number | null; problem: string | null };

/** A library record whose CELEX number the EU adapter watches for amending acts and new consolidated versions. */
/** publicationDate: the act's OJ date, when recorded; its first "consolidated version" restates that text and is not reported. */
export type WatchedAct = { sourceId: string; celex: string; title: string; publicationDate?: string | null };

export type AdapterContext = {
  /** The client to use: politeHttp(defaultHttp) in the CLI, recorded fixtures in tests. */
  http: import("@/lib/sources/http-types").Http;
  /** ISO date (YYYY-MM-DD): report documents dated on or after it. */
  since: string;
  /** ISO date (YYYY-MM-DD) of the run. */
  today: string;
  now: () => Date;
  /** CELEX numbers already in the library (fetch targets): never reported as new. */
  knownCelex: Set<string>;
  watched: WatchedAct[];
};

/**
 * problems: requests that failed or were blocked (the run may have missed documents); notes: other facts worth reporting.
 * readThrough: set when a read cap stopped the adapter before the end of its window (it reads oldest first): the date of the
 * last document or day it read; the next run continues from that date.
 */
export type AdapterResult = { candidates: MonitoringCandidate[]; requests: AdapterRequest[]; problems: string[]; notes: string[]; readThrough?: string };

export interface MonitoringAdapter {
  readonly id: AdapterId;
  readonly label: string;
  readonly jurisdiction: Jurisdiction;
  /** The official endpoint it queries, for the UI and the report. */
  readonly endpoint: string;
  /** What it looks for, in one sentence. */
  readonly scope: string;
  poll(ctx: AdapterContext): Promise<AdapterResult>;
}
