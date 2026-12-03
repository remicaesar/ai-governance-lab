/**
 * The detector registry. A detector is a pure function from one text file to
 * hits; it has an id and a version that are stored on every finding, so a
 * finding can always be traced to the rule that produced it. Adding a
 * detector means adding it here and a test in tests/unit/repo-scan-detectors.
 */
import type { Detector } from "../types";
import { agentToolsDetectors } from "./agent-tools";
import { dataDetectors } from "./data";
import { deployDetectors } from "./deploy";
import { envDetectors } from "./env";
import { governanceDetectors } from "./governance";
import { importsDetectors } from "./imports";
import { manifestsDetectors } from "./manifests";
import { endpointDetectors } from "./endpoints";
import { mcpDetectors } from "./mcp";
import { mlDetectors } from "./ml";
import { oversightDetectors } from "./oversight";
import { promptDetectors } from "./prompts";

export const DETECTORS: Detector[] = [...manifestsDetectors, ...importsDetectors, ...mcpDetectors, ...agentToolsDetectors, ...oversightDetectors, ...dataDetectors, ...envDetectors, ...deployDetectors, ...mlDetectors, ...endpointDetectors, ...promptDetectors, ...governanceDetectors];

export function detectorsFor(path: string, detectors: Detector[] = DETECTORS): Detector[] {
  return detectors.filter((d) => d.matches(path));
}
