import { beforeEach, describe, expect, it, vi } from "vitest";

const notify = vi.fn(async (..._a: unknown[]) => {});
vi.mock("@/server/notifications/domain-events", () => ({ notifyProjectHoldRung: (...a: unknown[]) => notify(...a) }));

import { runOnHoldReminders } from "@/server/jobs/on-hold-reminders";

const now = new Date("2026-10-20T12:00:00Z");
const ago = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
const hold = (over: Record<string, unknown> = {}) => ({
  project_id: "p1", title: "Site", waiting_on: "client", hold_started_at: ago(3), ladder_stage: 0, ...over,
});

function fakeAdmin(holds: unknown[], opts: { setting?: unknown; wins?: boolean; listError?: boolean } = {}) {
  const advance = vi.fn(async (_p: Record<string, unknown>) => ({ data: opts.wins ?? true, error: null }));
  const rpc = vi.fn(async (name: string, args?: Record<string, unknown>) =>
    name === "fn_list_on_hold_projects"
      ? (opts.listError ? { data: null, error: { message: "boom" } } : { data: holds, error: null })
      : advance(args ?? {}));
  const from = vi.fn(() => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: opts.setting === undefined ? { value: [2, 5, 10] } : { value: opts.setting } }) }) }) }));
  return { admin: { rpc, from } as never, advance };
}

beforeEach(() => notify.mockClear());

describe("runOnHoldReminders", () => {
  it("sends nothing for a hold younger than the first rung", async () => {
    const { admin, advance } = fakeAdmin([hold({ hold_started_at: ago(1) })]);
    const r = await runOnHoldReminders(admin, now);
    expect(notify).not.toHaveBeenCalled();
    expect(advance).not.toHaveBeenCalled();
    expect(r).toMatchObject({ holdsChecked: 1, rungsSent: [] });
  });

  it("day 3: advances 0 -> 1 first, then sends the rung-1 reminder", async () => {
    const { admin, advance } = fakeAdmin([hold()]);
    const r = await runOnHoldReminders(admin, now);
    expect(advance).toHaveBeenCalledWith({ p_project_id: "p1", p_hold_started_at: ago(3), p_from: 0, p_to: 1 });
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls[0]![2]).toBe(1);
    expect(notify.mock.calls[0]![1]).toEqual({ id: "p1", title: "Site", waitingOn: "client" });
    expect(r.rungsSent).toEqual([{ rung: 1, count: 1 }]);
  });

  it("does not re-send a rung that was already sent for this hold", async () => {
    const { admin, advance } = fakeAdmin([hold({ ladder_stage: 1 })]);
    await runOnHoldReminders(admin, now);
    expect(advance).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  it("when another run already advanced the ladder (lost the compare-and-set), sends NOTHING", async () => {
    const { admin } = fakeAdmin([hold()], { wins: false });
    const r = await runOnHoldReminders(admin, now);
    expect(notify).not.toHaveBeenCalled();
    expect(r.rungsSent).toEqual([]);
  });

  it("after downtime a day-12 hold at stage 0 jumps to rung 3, not 1-2-3", async () => {
    const { admin, advance } = fakeAdmin([hold({ hold_started_at: ago(12) })]);
    await runOnHoldReminders(admin, now);
    expect(advance).toHaveBeenCalledTimes(1);
    expect(advance.mock.calls[0]![0]).toMatchObject({ p_from: 0, p_to: 3 });
    expect(notify.mock.calls.map((c) => c[2])).toEqual([3]);
  });

  it("uses the configured ladder; an invalid setting falls back to 2/5/10", async () => {
    await runOnHoldReminders(fakeAdmin([hold({ hold_started_at: ago(1.5) })], { setting: [1, 3, 6] }).admin, now);
    expect(notify.mock.calls[0]![2]).toBe(1);
    notify.mockClear();
    await runOnHoldReminders(fakeAdmin([hold({ hold_started_at: ago(1.5) })], { setting: "nonsense" }).admin, now);
    expect(notify).not.toHaveBeenCalled(); // default needs 2 days
  });

  it("handles several holds independently", async () => {
    const { admin } = fakeAdmin([
      hold({ project_id: "a", hold_started_at: ago(2.5) }),
      hold({ project_id: "b", hold_started_at: ago(6) }),
      hold({ project_id: "c", hold_started_at: ago(0.5) }),
    ]);
    const r = await runOnHoldReminders(admin, now);
    expect(r.holdsChecked).toBe(3);
    expect(r.rungsSent).toEqual([{ rung: 1, count: 1 }, { rung: 2, count: 1 }]);
  });

  it("throws if the hold list cannot be read, so the runner records a failure (no silent no-op)", async () => {
    await expect(runOnHoldReminders(fakeAdmin([], { listError: true }).admin, now)).rejects.toThrow(/could not list held projects/);
  });
});
