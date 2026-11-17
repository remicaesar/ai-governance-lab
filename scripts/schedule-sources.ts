/**
 * Optional weekly schedule for the source refresh on macOS (launchd).
 * NOT installed by default; nothing runs unless the owner installs it.
 *   npm run sources:schedule                  print the job it would install
 *   npm run sources:schedule -- --install     install it for this user (Mondays 09:00)
 *   npm run sources:schedule -- --uninstall   remove it
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { resolveDataLocation } from "@/lib/db/open";
import { readTemplate, renderSchedule, SCHEDULE_LABEL } from "@/lib/sources/schedule";

const arg = process.argv[2] ?? "";
const repoDir = process.cwd();
const plistPath = path.join(os.homedir(), "Library", "LaunchAgents", `${SCHEDULE_LABEL}.plist`);
const uid = String(process.getuid?.() ?? "");

function npmPath(): string {
  const candidate = path.join(path.dirname(process.execPath), "npm");
  if (fs.existsSync(candidate)) return candidate;
  return execFileSync("/usr/bin/which", ["npm"], { encoding: "utf8" }).trim();
}

const loc = resolveDataLocation();
const env = Object.fromEntries(["AIGL_DB_PATH", "AIGL_DATA_DIR", "AIGL_MATTERS_DIR"].flatMap((k) => (process.env[k] ? [[k, path.resolve(process.env[k]!)]] : [])));
const plist = renderSchedule(readTemplate(repoDir), {
  repoDir,
  npm: npmPath(),
  path: [path.dirname(process.execPath), "/usr/bin", "/bin", "/usr/sbin", "/sbin"].join(":"),
  log: path.join(loc.sourceReportsDir, "launchd.log"),
  env,
});

if (process.platform !== "darwin" && arg) {
  console.error("The schedule uses launchd and is available on macOS only. Run npm run sources:refresh -- --due-only from cron or by hand instead.");
  process.exit(1);
}

if (arg === "--install") {
  fs.mkdirSync(path.dirname(plistPath), { recursive: true });
  fs.mkdirSync(loc.sourceReportsDir, { recursive: true });
  fs.writeFileSync(plistPath, plist, "utf8");
  execFileSync("/bin/launchctl", ["bootstrap", `gui/${uid}`, plistPath], { stdio: "inherit" });
  console.log(`Installed ${plistPath}: weekly refresh of the sources that are due (Mondays 09:00). Remove it with npm run sources:schedule -- --uninstall.`);
} else if (arg === "--uninstall") {
  try {
    execFileSync("/bin/launchctl", ["bootout", `gui/${uid}/${SCHEDULE_LABEL}`], { stdio: "inherit" });
  } catch {
    console.log("The job was not loaded.");
  }
  if (fs.existsSync(plistPath)) fs.rmSync(plistPath);
  console.log(`Removed ${plistPath}.`);
} else if (!arg) {
  console.log(`Not installed. This is the job --install would write to ${plistPath}:\n`);
  console.log(plist);
} else {
  console.error(`Unknown option ${arg}. Use --install or --uninstall, or no option to print the job.`);
  process.exit(1);
}
