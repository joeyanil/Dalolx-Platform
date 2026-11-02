/**
 * Phase 11 — the scheduled-job runner (01_SYSTEM_ARCHITECTURE.md §7): lease, due-ness, failure
 * recording, and "never fail silently" alerting. Uses a fake admin client that records every call.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const emit = vi.fn(async (..._a: unknown[]) => {});
vi.mock("@/server/notifications/events", () => ({ emitNotificationEvent: (...a: unknown[]) => emit(...a) }));

import { runJob, runDueJobs } from "@/server/jobs/runner";
import type { JobDefinition } from "@/server/jobs/types";

interface FakeOpts {
  lease?: string | null;
  leaseError?: boolean;
  lastSuccessAt?: string | null;
  history?: string[]; // run statuses, newest first
}

function fakeAdmin(o: FakeOpts = {}) {
  const updates: { patch: Record<string, unknown>; id: string }[] = [];
  const rpc = vi.fn(async () =>
    o.leaseError ? { data: null, error: { message: "boom" } } : { data: o.lease === undefined ? "run-1" : o.lease, error: null });

  const from = vi.fn((table: string) => {
    // alert-recipient lookups (src/server/jobs/system-alerts.ts)
    if (table === "user_roles") return { select: () => ({ eq: async () => ({ data: [{ user_id: "founder-1" }] }) }) };
    if (table === "system_owners") return { select: async () => ({ data: [{ user_id: "owner-1" }] }) };

    // job_runs
    let mode: "select" | "update" = "select";
    let patch: Record<string, unknown> = {};
    let onlySucceeded = false;
    const chain = {
      select: () => chain,
      update: (p: Record<string, unknown>) => { mode = "update"; patch = p; return chain; },
      eq: (col: string, val: string) => {
        if (mode === "update" && col === "id") { updates.push({ patch, id: val }); return Promise.resolve({ error: null }); }
        if (col === "status" && val === "succeeded") onlySucceeded = true;
        return chain;
      },
      order: () => chain,
      limit: () =>
        Promise.resolve({
          data: onlySucceeded
            ? (o.lastSuccessAt ? [{ started_at: o.lastSuccessAt }] : [])
            : (o.history ?? []).map((status) => ({ status })),
          error: null,
        }),
    };
    return chain;
  });
  return { admin: { rpc, from } as never, rpc, updates };
}

const job = (over: Partial<JobDefinition> = {}): JobDefinition => ({
  type: "t_job", intervalMinutes: 60, leaseMinutes: 30, failureAlertThreshold: 3,
  run: async () => ({ result: { n: 1 } }), ...over,
});

beforeEach(() => emit.mockClear());

describe("runJob", () => {
  it("takes the lease first, with the job's lease length", async () => {
    const { admin, rpc } = fakeAdmin();
    await runJob(admin, job());
    expect(rpc).toHaveBeenCalledWith("fn_acquire_job_lease", { p_job_type: "t_job", p_lease_minutes: 30 });
  });

  it("does NOT run the job when another run holds the lease", async () => {
    const run = vi.fn(async () => ({ result: {} }));
    const { admin, updates } = fakeAdmin({ lease: null });
    const report = await runJob(admin, job({ run }));
    expect(report.status).toBe("skipped_locked");
    expect(run).not.toHaveBeenCalled();
    expect(updates).toHaveLength(0);
  });

  it("records success and returns the job's result", async () => {
    const { admin, updates } = fakeAdmin();
    const report = await runJob(admin, job());
    expect(report).toMatchObject({ status: "succeeded", jobRunId: "run-1", result: { n: 1 } });
    expect(updates[0]).toMatchObject({ id: "run-1", patch: { status: "succeeded" } });
  });

  it("records a failure with a truncated message, never throws, and does not alert below the threshold", async () => {
    const { admin, updates } = fakeAdmin({ history: ["failed", "succeeded"] });
    const report = await runJob(admin, job({ run: async () => { throw new Error("x".repeat(900)); } }));
    expect(report.status).toBe("failed");
    expect((updates[0]!.patch.error as string).length).toBe(500);
    expect(emit).not.toHaveBeenCalled();
  });

  it("raises ONE Critical alert exactly when the failure streak reaches the threshold", async () => {
    const failing = job({ run: async () => { throw new Error("nope"); } });
    await runJob(fakeAdmin({ history: ["failed", "failed", "failed", "succeeded"] }).admin, failing);
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit.mock.calls[0]![1]).toMatchObject({
      eventType: "system.job_failed", priority: "critical", recipientUserIds: ["founder-1", "owner-1"],
    });
    emit.mockClear();
    // 4th consecutive failure: already alerted at the 3rd, so no repeat during a long outage
    await runJob(fakeAdmin({ history: ["failed", "failed", "failed", "failed"] }).admin, failing);
    expect(emit).not.toHaveBeenCalled();
  });

  it("raises the job's own alerts only AFTER recording success, as Critical", async () => {
    const { admin, updates } = fakeAdmin();
    emit.mockImplementationOnce(async () => { expect(updates[0]?.patch.status).toBe("succeeded"); });
    await runJob(admin, job({ run: async () => ({ result: {}, alerts: [{ eventType: "system.file_drift_detected", title: "drift" }] }) }));
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit.mock.calls[0]![1]).toMatchObject({ eventType: "system.file_drift_detected", priority: "critical", entityId: "run-1" });
  });

  it("reports failure (not a crash) if the lease RPC itself errors, without running the job", async () => {
    const run = vi.fn();
    const report = await runJob(fakeAdmin({ leaseError: true }).admin, job({ run }));
    expect(report.status).toBe("failed");
    expect(run).not.toHaveBeenCalled();
  });
});

describe("runDueJobs", () => {
  const now = new Date("2026-10-04T12:00:00Z");
  const minsAgo = (m: number) => new Date(now.getTime() - m * 60_000).toISOString();

  it("runs a job that has never succeeded", async () => {
    expect(await runDueJobs(fakeAdmin({ lastSuccessAt: null }).admin, [job()], now)).toHaveLength(1);
  });
  it("skips a job whose last success is inside its interval", async () => {
    expect(await runDueJobs(fakeAdmin({ lastSuccessAt: minsAgo(30) }).admin, [job()], now)).toHaveLength(0);
  });
  it("runs a job once its interval has elapsed", async () => {
    expect(await runDueJobs(fakeAdmin({ lastSuccessAt: minsAgo(61) }).admin, [job()], now)).toHaveLength(1);
  });
  it("tolerates cron jitter: a 60-min job that last started 59 min ago is due (else it drifts to 75)", async () => {
    expect(await runDueJobs(fakeAdmin({ lastSuccessAt: minsAgo(59) }).admin, [job()], now)).toHaveLength(1);
  });
  it("one failing job does not stop the next one", async () => {
    const second = vi.fn(async () => ({ result: {} }));
    const reports = await runDueJobs(
      fakeAdmin().admin,
      [job({ type: "a", run: async () => { throw new Error("x"); } }), job({ type: "b", run: second })],
      now,
    );
    expect(reports.map((r) => r.status)).toEqual(["failed", "succeeded"]);
    expect(second).toHaveBeenCalled();
  });
});
