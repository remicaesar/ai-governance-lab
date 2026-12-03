/**
 * npm run signal-map:view — writes docs/SIGNAL_MAP_VIEW.md, the readable view
 * of the obligation-to-signal map and the crosswalk (docs/SIGNAL_MAP.md).
 * `-- --check` compares instead of writing and exits 1 when the file is stale.
 */
import fs from "node:fs";
import path from "node:path";
import { renderSignalMapView, SIGNAL_MAP_VIEW_PATH } from "@/lib/signal-map/view";

const file = path.join(process.cwd(), SIGNAL_MAP_VIEW_PATH);
const view = renderSignalMapView();
if (process.argv.includes("--check")) {
  const current = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  if (current !== view) {
    console.error(`${SIGNAL_MAP_VIEW_PATH} is out of date: run npm run signal-map:view.`);
    process.exit(1);
  }
  console.log(`${SIGNAL_MAP_VIEW_PATH} is up to date.`);
} else {
  fs.writeFileSync(file, view);
  console.log(`Wrote ${SIGNAL_MAP_VIEW_PATH}.`);
}
