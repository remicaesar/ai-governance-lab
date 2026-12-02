/**
 * npm run demo:seed — creates the fictional demo matter (lib/services/demo-seed.ts)
 * in the matters directory in use (AIGL_DATA_DIR/matters on the hosted demo).
 * Safe to run repeatedly; an existing demo matter is left unchanged.
 */
import { displayPath, resolveMattersDir } from "@/lib/db/open";
import { seedDemoMatter } from "@/lib/services/demo-seed";
import { MatterStore } from "@/lib/services/matters";

async function main() {
  const dir = resolveMattersDir();
  const store = new MatterStore(dir);
  try {
    const r = await seedDemoMatter(store);
    console.log(r.action === "created" ? `created demo matter "${r.slug}" in ${displayPath(dir)} (${r.findings} scan findings; all fictional)` : `demo matter "${r.slug}" already exists in ${displayPath(dir)}; left unchanged`);
  } finally {
    store.closeAll();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
