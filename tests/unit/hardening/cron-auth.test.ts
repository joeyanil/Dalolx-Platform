/**
 * Phase 10 — the cron dispatcher runs with the service role and can mutate
 * files.lifecycle_state platform-wide, so its bearer check is a security boundary.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { timingSafeEqual } from "@/lib/timing-safe";

const adminFrom = vi.fn();
vi.mock("@/server/supabase/admin-client", () => ({ createAdminClient: () => ({ from: adminFrom }) }));
vi.mock("@/server/notifications/events", () => ({ emitNotificationEvent: vi.fn(async () => {}) }));
vi.mock("@/server/jobs/orphan-reconciliation", () => ({ runOrphanReconciliation: vi.fn(async () => ({})) }));

import { POST } from "@/app/api/cron/[job]/route";

const call = (auth?: string, job = "orphan_reconciliation") =>
  POST(
    new NextRequest(`http://localhost/api/cron/${job}`, { method: "POST", headers: auth ? { authorization: auth } : {} }),
    { params: Promise.resolve({ job }) },
  );

describe("timingSafeEqual", () => {
  it("is true only for identical strings", () => {
    expect(timingSafeEqual("Bearer abc", "Bearer abc")).toBe(true);
    expect(timingSafeEqual("Bearer abc", "Bearer abd")).toBe(false);
  });
  it("handles different lengths and empty/unicode input without throwing", () => {
    expect(timingSafeEqual("a", "ab")).toBe(false);
    expect(timingSafeEqual("ab", "a")).toBe(false);
    expect(timingSafeEqual("", "")).toBe(true);
    expect(timingSafeEqual("", "x")).toBe(false);
    expect(timingSafeEqual("é", "é")).toBe(true);
    expect(timingSafeEqual("é", "e")).toBe(false);
  });
});

describe("POST /api/cron/:job authorization", () => {
  const original = process.env.CRON_SECRET;
  beforeEach(() => adminFrom.mockReset());
  afterEach(() => {
    if (original === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = original;
  });

  it("fails CLOSED when CRON_SECRET is not configured — even for 'Bearer undefined' / 'Bearer '", async () => {
    delete process.env.CRON_SECRET;
    for (const h of ["Bearer undefined", "Bearer ", "Bearer", undefined]) {
      expect((await call(h)).status).toBe(401);
    }
    expect(adminFrom).not.toHaveBeenCalled();
  });

  it("rejects a missing header, a wrong secret, a prefix of the secret, and a longer string", async () => {
    process.env.CRON_SECRET = "s3cret-value";
    for (const h of [undefined, "Bearer wrong", "Bearer s3cret", "Bearer s3cret-value-extra", "s3cret-value", "bearer s3cret-value"]) {
      expect((await call(h)).status).toBe(401);
    }
    expect(adminFrom).not.toHaveBeenCalled(); // no DB access before auth passes
  });

  it("accepts the exact secret and proceeds to the job (404 for an unknown job type proves it got past auth)", async () => {
    process.env.CRON_SECRET = "s3cret-value";
    expect((await call("Bearer s3cret-value", "no_such_job")).status).toBe(404);
  });
});
