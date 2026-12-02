/**
 * `npm run demo:seed` (docs/DEPLOY_RAILWAY.md): creates one demo matter from
 * the fictional acme-support-agent fixture, so the hosted demo has a matter to
 * show. Everything in it is fictional; it is safe to run repeatedly.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import * as c from "@/lib/services/compliance";
import { DEMO_MATTER_SLUG, seedDemoMatter } from "@/lib/services/demo-seed";
import { MatterStore } from "@/lib/services/matters";
import * as ra from "@/lib/services/repo-assessment";

const dirs: string[] = [];
const tempMatters = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-demo-"));
  dirs.push(dir);
  return new MatterStore(path.join(dir, "matters"));
};
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

describe("demo seed", () => {
  it("creates a fictional demo matter with the Acme organisation and a completed scan of the fixture repository", async () => {
    const store = tempMatters();
    const result = await seedDemoMatter(store);
    expect(result.action).toBe("created");
    expect(store.exists(DEMO_MATTER_SLUG)).toBe(true);
    const info = store.list().find((m) => m.slug === DEMO_MATTER_SLUG)!;
    expect(info.name).toMatch(/demo/i);
    expect(info.clientName).toMatch(/fictional/i);
    expect(info.description).toMatch(/fictional/i);

    const db = store.db(DEMO_MATTER_SLUG);
    const orgs = c.listOrganizations(db);
    expect(orgs.map((o) => o.orgType)).toEqual(["fictional"]);
    const [conn] = ra.listConnections(db);
    // The fixture is copied into the matter's own files folder, so the demo does not depend on the code checkout.
    expect(conn.localPath.startsWith(fs.realpathSync(store.paths(DEMO_MATTER_SLUG).files))).toBe(true);
    const scan = ra.latestCompletedScan(db, conn.id);
    expect(scan?.status).toBe("completed");
    expect(ra.listFindings(db, scan!.id).length).toBeGreaterThan(0);
    store.closeAll();
  });

  it("leaves an existing demo matter unchanged on a second run", async () => {
    const store = tempMatters();
    await seedDemoMatter(store);
    const again = await seedDemoMatter(store);
    expect(again.action).toBe("unchanged");
    expect(ra.listConnections(store.db(DEMO_MATTER_SLUG))).toHaveLength(1);
    store.closeAll();
  });
});
