/** Where `npm run tide:checker` writes the Action's checker bundle (git-ignored under build/; built into the hosted image by `npm run build`). */
import path from "node:path";

export const CHECKER_FILE_NAME = "aigl-tide-check.mjs";
export const checkerPath = (cwd: string = process.cwd()) => path.join(cwd, "build", "tide", CHECKER_FILE_NAME);
