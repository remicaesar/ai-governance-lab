/**
 * Kept for existing references: the reachability report is now
 * `npm run sources:refresh -- --reachability-only`, which fetches each record
 * by its recipe with block-page detection and records nothing. It NEVER
 * changes a verification status.
 *   npm run sources:check            (all records)
 *   npm run sources:check -- eu-ai   (ids containing "eu-ai")
 */
import { spawnSync } from "node:child_process";
import path from "node:path";

const script = path.join(process.cwd(), "scripts", "refresh-sources.ts");
const r = spawnSync(path.join(process.cwd(), "node_modules", ".bin", "tsx"), [script, "--reachability-only", ...process.argv.slice(2)], { stdio: "inherit" });
process.exit(r.status ?? 1);
