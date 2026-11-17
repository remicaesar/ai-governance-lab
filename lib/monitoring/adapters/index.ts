/**
 * The discovery adapters, in run order. Used only by the sources:discover CLI
 * (lib/monitoring/discover.ts); the Next.js server lists them through
 * ADAPTER_INFO in lib/services/monitoring.ts and never polls.
 */
import type { AdapterId, MonitoringAdapter } from "../types";
import { cellarAdapter } from "./eu-cellar";
import { federalRegisterAdapter } from "./federal-register";
import { resmiGazeteAdapter } from "./tr-resmi-gazete";
import { govukAdapter } from "./uk-govuk";

export const ADAPTERS: MonitoringAdapter[] = [cellarAdapter, federalRegisterAdapter, govukAdapter, resmiGazeteAdapter];

export function adapterById(id: AdapterId): MonitoringAdapter {
  const a = ADAPTERS.find((x) => x.id === id);
  if (!a) throw new Error(`Unknown adapter ${id}`);
  return a;
}
