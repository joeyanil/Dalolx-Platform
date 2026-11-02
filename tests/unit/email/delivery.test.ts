import { beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.fn();
vi.mock("@/server/notifications/email/sender", async () => {
  const actual = await vi.importActual<typeof import("@/server/notifications/email/sender")>("@/server/notifications/email/sender");
  return { ...actual, sendNotificationEmail: (...a: unknown[]) => send(...a) };
});
import { EmailSendError } from "@/server/notifications/email/sender";
import { attemptEmailDelivery, queueAndSendEmail } from "@/server/notifications/email/delivery";

function fakeAdmin(opts: { email?: string | null; insertError?: boolean; userError?: boolean } = {}) {
  const updates: { patch: Record<string, unknown>; id: string }[] = [];
  const inserts: Record<string, unknown>[] = [];
  const email = opts.email === undefined ? "user@example.com" : opts.email;
  const admin = {
    auth: { admin: { getUserById: vi.fn(async () => (opts.userError ? { data: null, error: new Error("auth down") } : { data: { user: email ? { email } : null }, error: null })) } },
    from: vi.fn(() => ({
      update: (patch: Record<string, unknown>) => ({ eq: async (_c: string, id: string) => { updates.push({ patch, id }); return { error: null }; } }),
      insert: (row: Record<string, unknown>) => { inserts.push(row); return { select: () => ({ single: async () => (opts.insertError ? { data: null, error: { message: "db" } } : { data: { id: "row-1" }, error: null }) }) }; },
    })),
  };
  return { admin: admin as never, updates, inserts, getUser: admin.auth.admin.getUserById };
}
const row = (over = {}) => ({ id: "d1", user_id: "u1", subject: "S", body: "B", link: "/x", attempts: 0, ...over });

beforeEach(() => { send.mockReset(); vi.spyOn(console, "error").mockImplementation(() => {}); });

describe("attemptEmailDelivery", () => {
  it("success: marks the row sent and counts the attempt", async () => {
    send.mockResolvedValue({ providerMessageId: "m1" });
    const { admin, updates } = fakeAdmin();
    expect(await attemptEmailDelivery(admin, row())).toEqual({ sent: true });
    expect(updates[0]!.patch).toMatchObject({ status: "sent", attempts: 1, last_error: null });
    expect(updates[0]!.patch.sent_at).toBeTruthy();
    expect(send.mock.calls[0]![0]).toMatchObject({ to: "user@example.com", subject: "S", body: "B", link: "/x" });
  });

  it("a transient failure stays pending with a backoff time in the future", async () => {
    send.mockRejectedValue(new EmailSendError("rate limited", 429, "rate_limit_exceeded"));
    const { admin, updates } = fakeAdmin();
    const before = Date.now();
    expect(await attemptEmailDelivery(admin, row())).toEqual({ sent: false, errorClass: "transient" });
    const p = updates[0]!.patch;
    expect(p).toMatchObject({ status: "pending", attempts: 1, permanent_failure: false });
    expect(new Date(p.next_attempt_at as string).getTime()).toBeGreaterThanOrEqual(before + 5 * 60_000 - 1000);
  });

  it("the 5th failed attempt is final, not retried again", async () => {
    send.mockRejectedValue(new EmailSendError("server error", 500));
    const { admin, updates } = fakeAdmin();
    await attemptEmailDelivery(admin, row({ attempts: 4 }));
    expect(updates[0]!.patch).toMatchObject({ status: "failed", attempts: 5, permanent_failure: false });
    expect(updates[0]!.patch.next_attempt_at).toBeUndefined();
  });

  it("an invalid-address rejection fails permanently on the first attempt", async () => {
    send.mockRejectedValue(new EmailSendError("bad address", 422, "validation_error"));
    const { admin, updates } = fakeAdmin();
    expect(await attemptEmailDelivery(admin, row())).toEqual({ sent: false, errorClass: "permanent" });
    expect(updates[0]!.patch).toMatchObject({ status: "failed", permanent_failure: true, attempts: 1 });
  });

  it("a config failure (bad key) is reported as config and keeps retrying", async () => {
    send.mockRejectedValue(new EmailSendError("API key invalid", 403, "invalid_api_key"));
    const { admin, updates } = fakeAdmin();
    expect(await attemptEmailDelivery(admin, row())).toEqual({ sent: false, errorClass: "config" });
    expect(updates[0]!.patch).toMatchObject({ status: "pending" });
  });

  it("a user with no address (deleted/anonymised) is closed out as undeliverable with no send and no alert noise", async () => {
    const { admin, updates } = fakeAdmin({ email: null });
    expect(await attemptEmailDelivery(admin, row())).toEqual({ sent: false, errorClass: "permanent" });
    expect(send).not.toHaveBeenCalled();
    expect(updates[0]!.patch).toMatchObject({ status: "failed", permanent_failure: true });
    expect(updates[0]!.patch.alerted_at).toBeTruthy(); // pre-marked: not a platform fault
  });

  it("an auth lookup failure is a transient failure of the attempt, not a crash", async () => {
    const { admin, updates } = fakeAdmin({ userError: true });
    expect((await attemptEmailDelivery(admin, row())).errorClass).toBe("transient");
    expect(updates[0]!.patch.status).toBe("pending");
  });

  it("never stores a recipient address in last_error", async () => {
    send.mockRejectedValue(new Error("mailbox user@example.com does not exist"));
    const { admin, updates } = fakeAdmin();
    await attemptEmailDelivery(admin, row());
    expect(String(updates[0]!.patch.last_error)).not.toContain("user@example.com");
    expect(String(updates[0]!.patch.last_error)).toContain("[email]");
  });
});

describe("queueAndSendEmail", () => {
  it("records the delivery WITHOUT the recipient address, then attempts it", async () => {
    send.mockResolvedValue({ providerMessageId: "m" });
    const { admin, inserts } = fakeAdmin();
    await queueAndSendEmail(admin, { userId: "u1", eventType: "project.on_hold", subject: "S", body: "B", link: "/l" });
    expect(inserts[0]).toEqual({ user_id: "u1", event_type: "project.on_hold", subject: "S", body: "B", link: "/l" });
    expect(JSON.stringify(inserts[0])).not.toContain("@");
    expect(send).toHaveBeenCalledTimes(1);
  });
  it("if the queue row cannot be written it still sends directly, and logs", async () => {
    send.mockResolvedValue({ providerMessageId: "m" });
    const { admin } = fakeAdmin({ insertError: true });
    await queueAndSendEmail(admin, { userId: "u1", eventType: "e", subject: "S", body: "B" });
    expect(send).toHaveBeenCalledTimes(1);
    expect(console.error).toHaveBeenCalled();
  });
  it("never throws, even if everything fails", async () => {
    send.mockRejectedValue(new Error("down"));
    const { admin } = fakeAdmin({ insertError: true });
    await expect(queueAndSendEmail(admin, { userId: "u1", eventType: "e", subject: "S", body: "B" })).resolves.toBeUndefined();
  });
});
