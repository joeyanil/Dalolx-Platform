import { beforeEach, describe, expect, it, vi } from "vitest";

const attempt = vi.fn();
vi.mock("@/server/notifications/email/delivery", () => ({ attemptEmailDelivery: (...a: unknown[]) => attempt(...a) }));
import { runEmailRetry } from "@/server/jobs/email-retry";

interface Opts { claimed?: unknown[]; claimError?: boolean; recentConfigAlert?: boolean; dead?: { id: string; permanent_failure: boolean }[] }
function fakeAdmin(o: Opts = {}) {
  const alertedUpdates: string[][] = [];
  const admin = {
    rpc: vi.fn(async () => (o.claimError ? { data: null, error: { message: "boom" } } : { data: o.claimed ?? [], error: null })),
    from: vi.fn((table: string) => {
      if (table === "notification_events") return { select: () => ({ eq: () => ({ gte: async () => ({ count: o.recentConfigAlert ? 1 : 0 }) }) }) };
      return {
        select: () => ({ eq: () => ({ is: () => ({ limit: async () => ({ data: o.dead ?? [] }) }) }) }),
        update: () => ({ in: async (_c: string, ids: string[]) => { alertedUpdates.push(ids); return { error: null }; } }),
      };
    }),
  };
  return { admin: admin as never, alertedUpdates };
}
const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `d${i}`, user_id: "u", subject: "s", body: "b", link: null, attempts: 1 }));

beforeEach(() => attempt.mockReset());

describe("runEmailRetry", () => {
  it("does nothing, quietly, when nothing is due", async () => {
    const { admin } = fakeAdmin();
    const r = await runEmailRetry(admin);
    expect(r.result).toMatchObject({ claimed: 0, sent: 0 });
    expect(r.alerts).toEqual([]);
  });

  it("tallies sent / will-retry / failed", async () => {
    attempt.mockResolvedValueOnce({ sent: true }).mockResolvedValueOnce({ sent: false, errorClass: "transient" }).mockResolvedValueOnce({ sent: false, errorClass: "permanent" });
    const r = await runEmailRetry(fakeAdmin({ claimed: rows(3) }).admin);
    expect(r.result).toMatchObject({ claimed: 3, sent: 1, willRetry: 1, failed: 1 });
  });

  it("a config failure raises an immediate misconfiguration alert", async () => {
    attempt.mockResolvedValue({ sent: false, errorClass: "config" });
    const r = await runEmailRetry(fakeAdmin({ claimed: rows(2) }).admin);
    expect(r.alerts.map((a) => a.eventType)).toEqual(["system.email_misconfigured"]);
  });

  it("…but not again within the quiet period (no alert storm every 15 minutes)", async () => {
    attempt.mockResolvedValue({ sent: false, errorClass: "config" });
    const r = await runEmailRetry(fakeAdmin({ claimed: rows(2), recentConfigAlert: true }).admin);
    expect(r.alerts).toEqual([]);
  });

  it("emails that will never be delivered are reported ONCE: one summary, and each row is marked alerted", async () => {
    const dead = [{ id: "x1", permanent_failure: false }, { id: "x2", permanent_failure: true }, { id: "x3", permanent_failure: false }];
    const { admin, alertedUpdates } = fakeAdmin({ dead });
    const r = await runEmailRetry(admin);
    expect(alertedUpdates).toEqual([["x1", "x2", "x3"]]);
    expect(r.alerts).toHaveLength(1);
    expect(r.alerts[0]).toMatchObject({ eventType: "system.email_delivery_failed" });
    expect(r.alerts[0]!.title).toContain("3 notification emails");
    expect(r.alerts[0]!.body).toContain("2 gave up after all retries");
  });

  it("throws if the queue cannot be claimed, so the runner records a failed run and counts the streak", async () => {
    await expect(runEmailRetry(fakeAdmin({ claimError: true }).admin)).rejects.toThrow(/could not claim/);
  });
});
