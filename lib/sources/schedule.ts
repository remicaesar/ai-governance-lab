/**
 * The optional local schedule for the source refresh: a launchd job that
 * runs `npm run sources:refresh -- --due-only` weekly. Rendering is pure and
 * tested; installing is done only by `npm run sources:schedule -- --install`,
 * which the owner runs (it is never installed automatically).
 */
import fs from "node:fs";
import path from "node:path";

export const SCHEDULE_LABEL = "local.ai-governance-lab.sources-refresh";
export const TEMPLATE_PATH = path.join("scripts", "launchd", "sources-refresh.plist.template");

export type ScheduleParams = {
  repoDir: string;
  npm: string;
  path: string;
  log: string;
  /** launchd weekday: 0 or 7 Sunday, 1 Monday … 6 Saturday. */
  weekday?: number;
  hour?: number;
  /** Data-location variables to carry into the job (AIGL_DATA_DIR and friends), when set. */
  env?: Record<string, string>;
};

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function renderSchedule(template: string, p: ScheduleParams): string {
  const weekday = p.weekday ?? 1;
  const hour = p.hour ?? 9;
  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 7) throw new Error("weekday must be 0-7");
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) throw new Error("hour must be 0-23");
  for (const [k, v] of Object.entries({ repoDir: p.repoDir, npm: p.npm, log: p.log })) if (!path.isAbsolute(v)) throw new Error(`${k} must be an absolute path`);
  const extra = Object.entries(p.env ?? {})
    .map(([k, v]) => `    <key>${xml(k)}</key>\n    <string>${xml(v)}</string>\n`)
    .join("");
  const values: Record<string, string> = { LABEL: SCHEDULE_LABEL, REPO_DIR: xml(p.repoDir), NPM: xml(p.npm), PATH: xml(p.path), LOG: xml(p.log), WEEKDAY: String(weekday), HOUR: String(hour), EXTRA_ENV: extra };
  return template.replace(/\{\{([A-Z_]+)\}\}/g, (m, k: string) => {
    if (!(k in values)) throw new Error(`unknown placeholder ${m}`);
    return values[k];
  });
}

export function readTemplate(repoDir: string): string {
  return fs.readFileSync(path.join(repoDir, TEMPLATE_PATH), "utf8");
}
