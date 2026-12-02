/**
 * The hosted demo's matter (`npm run demo:seed`, docs/DEPLOY_RAILWAY.md): one
 * client matter built entirely from the fictional acme-support-agent fixture
 * (tests/fixtures/repos/acme-support-agent) — a fictional organisation, a
 * local connection to a copy of the fixture kept in the matter's own files/
 * folder, and one completed repository scan. Nothing is fetched; the scan
 * reads the copied files as text. Running it again leaves an existing demo
 * matter unchanged.
 */
import fs from "node:fs";
import path from "node:path";
import * as c from "@/lib/services/compliance";
import type { MatterStore } from "@/lib/services/matters";
import * as ra from "@/lib/services/repo-assessment";

export const DEMO_MATTER_SLUG = "demo-acme-support";
export const DEMO_FIXTURE_DIR = path.join(process.cwd(), "tests", "fixtures", "repos", "acme-support-agent");

export type DemoSeedResult = { action: "created" | "unchanged"; slug: string; findings: number };

export async function seedDemoMatter(store: MatterStore, fixtureDir: string = DEMO_FIXTURE_DIR): Promise<DemoSeedResult> {
  if (store.exists(DEMO_MATTER_SLUG)) return { action: "unchanged", slug: DEMO_MATTER_SLUG, findings: 0 };
  if (!fs.existsSync(path.join(fixtureDir, "README.md"))) throw new Error(`The fictional fixture is missing: ${fixtureDir}`);
  const { db } = store.create({
    slug: DEMO_MATTER_SLUG,
    name: "Demo — Acme Support Agent (fictional)",
    clientName: "Acme Support Ltd (fictional)",
    description: "Demo matter for the hosted demo. Every record here is fictional and built from the acme-support-agent test fixture; Acme Support Ltd does not exist. Do not enter client data.",
    confidentiality: "standard",
  });
  try {
    const copy = path.join(store.paths(DEMO_MATTER_SLUG).files, "acme-support-agent");
    fs.cpSync(fixtureDir, copy, { recursive: true });
    const org = c.createOrganization(db, { name: "Acme Support Ltd (fictional)", orgType: "fictional", jurisdiction: "UK" });
    const conn = await ra.addConnection(db, { label: "acme-support-agent (fictional fixture)", localPath: copy, organizationId: org.id }, { allowedRoots: [] });
    const scan = await ra.runScan(db, conn.id);
    return { action: "created", slug: DEMO_MATTER_SLUG, findings: ra.listFindings(db, scan.id).length };
  } catch (e) {
    // Leave no half-built demo matter behind, so the next run starts clean.
    store.delete(DEMO_MATTER_SLUG, DEMO_MATTER_SLUG);
    throw e;
  }
}
