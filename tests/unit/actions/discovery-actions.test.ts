import fs from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { submit, withTempData } from "./harness";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", async () => (await import("./harness")).nextCacheMock);
vi.mock("next/headers", async () => (await import("./harness")).nextHeadersMock);
vi.mock("next/navigation", async () => (await import("./harness")).nextNavigationMock);

import { acceptCandidateAction, dismissCandidateAction } from "@/app/actions/policy";
import { getDb } from "@/lib/db";
import * as s from "@/lib/db/schema";
import { frSearchUrl } from "@/lib/monitoring/adapters/federal-register";
import { discover } from "@/lib/monitoring/discover";
import { getCandidate, listCandidates } from "@/lib/services/monitoring";
import { fakeHttp } from "../source-fixtures";

withTempData();

const result = (o: Awaited<ReturnType<typeof submit>>) => (o.kind === "result" ? o.result : { ok: false, message: `redirect ${o.url}` });
const body = fs.readFileSync(path.join(process.cwd(), "tests", "fixtures", "monitoring", "federal-register-search-trimmed.json"));

beforeAll(async () => {
  const http = fakeHttp({ [frSearchUrl("2026-10-18")]: { body, contentType: "application/json" } });
  await discover(getDb(), { http, adapters: ["us-federal-register"], since: "2026-10-18", now: () => new Date("2026-11-17T09:00:00Z") });
});

describe("discovery queue forms with real form data", () => {
  it("accept form: creates an UNVERIFIED development linked to the chosen library source", async () => {
    const c = listCandidates(getDb(), { status: "open" }).find((x) => x.candidateKey === "fr:2026-22615")!;
    // The fields the accept form on /policy/discovery sends, as the page pre-fills them.
    const fields = { id: c.id, title: c.title, eventType: c.eventType, eventDate: c.eventDate, instrumentStatus: "", sourceId: "", summary: "", decidedBy: "" };
    const missingName = result(await submit(acceptCandidateAction, fields));
    expect(missingName.ok).toBe(false);
    expect(missingName.message).toMatch(/decidedBy: Record who decided/);
    expect(getCandidate(getDb(), c.id)!.status).toBe("open");

    const r = result(await submit(acceptCandidateAction, { ...fields, instrumentStatus: "Proposed priorities (comment period)", sourceId: "us-federal-register-index", summary: "Proposed priorities mentioning AI.", decidedBy: "Test Owner" }));
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/^Accepted: development #\d+ recorded as UNVERIFIED/);
    const dev = getDb()
      .select()
      .from(s.regulatoryDevelopments)
      .all()
      .find((d) => d.id === getCandidate(getDb(), c.id)!.developmentId)!;
    expect(dev).toMatchObject({ verificationStatus: "UNVERIFIED", origin: "monitor", sourceId: "us-federal-register-index", url: c.url, instrumentStatus: "Proposed priorities (comment period)", eventDate: "2026-11-05" });

    const twice = result(await submit(acceptCandidateAction, { ...fields, decidedBy: "Test Owner" }));
    expect(twice).toEqual({ ok: false, message: "That candidate was already accepted." });
  });

  it("dismiss form: needs a reason and a name, then records them", async () => {
    const c = listCandidates(getDb(), { status: "open" })[0];
    const devs = getDb().select().from(s.regulatoryDevelopments).all().length;
    const bad = result(await submit(dismissCandidateAction, { id: c.id, reason: "", decidedBy: "Test Owner" }));
    expect(bad.ok).toBe(false);
    expect(bad.message).toMatch(/reason: Give a reason/);
    const r = result(await submit(dismissCandidateAction, { id: c.id, reason: "Mentions AI only in passing.", decidedBy: "Test Owner" }));
    expect(r).toEqual({ ok: true, message: "Candidate dismissed and the reason recorded." });
    expect(getCandidate(getDb(), c.id)).toMatchObject({ status: "dismissed", resolution: "Mentions AI only in passing.", resolvedBy: "Test Owner", developmentId: null });
    expect(getDb().select().from(s.regulatoryDevelopments).all()).toHaveLength(devs);
  });
});
