/**
 * Run by scripts/start-hosted.sh before the server starts: refuses to start
 * the hosted demo unless AIGL_HOSTED=1 and the password hash, the session
 * secret and an absolute data directory are all set (lib/hosted/config.ts),
 * then makes sure the data directory exists. Prints no secret.
 */
import fs from "node:fs";
import { HostedConfigError, readHostedConfig } from "@/lib/hosted/config";

function fail(message: string): never {
  console.error(`hosted start refused: ${message}`);
  process.exit(1);
}

try {
  const config = readHostedConfig(process.env);
  if (config.mode !== "hosted") fail("this start command is for the hosted demo only; set AIGL_HOSTED=1 (locally, use `npm run start`).");
  fs.mkdirSync(config.dataDir, { recursive: true });
  fs.accessSync(config.dataDir, fs.constants.W_OK);
  console.log(`hosted demo: data in ${config.dataDir}; login required`);
} catch (e) {
  if (e instanceof HostedConfigError) fail(e.message);
  fail(e instanceof Error ? e.message : String(e));
}
