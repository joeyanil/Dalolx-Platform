/**
 * Phase 10 — 04_AUTH_SECURITY_SPEC.md §7: rate limiting on registration, login, password-reset
 * requests, project submission, message sending and file-upload requests; plus reauthentication.
 * tests/unit/rate-limit/limiter.test.ts proves the limiter's arithmetic. THIS file proves each
 * ROUTE is wired to it correctly: right setting, right counted event, right key (IP / account /
 * user), a 429 when blocked, and — the part that matters — NO downstream side effect once blocked.
 * (Message sending is DB-enforced by fn_check_message_rate_limit; supabase/tests/12 covers it.)
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { check, signIn, signUp, resetForEmail, inserts, rpcFn } = vi.hoisted(() => ({
  check: vi.fn(),
  signIn: vi.fn(async (..._a: unknown[]) => ({ data: { user: { id: "u1" } }, error: null as unknown })),
  signUp: vi.fn(async (..._a: unknown[]) => ({ data: { user: null }, error: null as unknown })),
  resetForEmail: vi.fn(async (..._a: unknown[]) => ({ error: null })),
  inserts: [] as { table: string; row: Record<string, unknown> }[],
  rpcFn: vi.fn(async (..._a: unknown[]) => ({ data: true, error: null })),
}));

vi.mock("@/server/rate-limit/limiter", () => ({ checkRateLimit: check }));
vi.mock("@/server/supabase/admin-client", () => ({
  createAdminClient: () => ({
    auth: { resetPasswordForEmail: resetForEmail },
    from: (table: string) => ({
      insert: (row: Record<string, unknown>) => {
        inserts.push({ table, row });
        const r = { error: null, data: { id: "row1" } };
        return Object.assign(Promise.resolve(r), { select: () => ({ single: async () => r }) });
      },
    }),
    rpc: rpcFn,
  }),
}));
vi.mock("@/server/supabase/server-client", () => ({
  createServerSupabaseClient: async () => ({
    auth: {
      signInWithPassword: signIn,
      signUp,
      getUser: async () => ({ data: { user: { id: "u1", email: "u1@x.test", email_confirmed_at: "2026-01-01" } } }),
    },
    rpc: rpcFn,
  }),
}));
vi.mock("@/server/security/turnstile", () => ({ verifyTurnstile: async () => ({ ok: true }) }));
vi.mock("@/server/files/presign", () => ({ generateStorageKey: () => "k", createUploadUrl: vi.fn(async () => "https://r2.test/put") }));
vi.mock("@/server/notifications/domain-events", () => ({ notifyProjectSubmitted: vi.fn(async () => {}) }));

import { POST as login } from "@/app/api/auth/login/route";
import { POST as register } from "@/app/api/auth/register/route";
import { POST as resetRequest } from "@/app/api/auth/password-reset/request/route";
import { POST as reauth } from "@/app/api/auth/reauthenticate/route";
import { POST as uploadUrl } from "@/app/api/files/upload-url/route";
import { POST as intake } from "@/app/api/projects/route";

const req = (path: string, body: unknown) =>
  new NextRequest(`http://localhost${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.7" },
    body: JSON.stringify(body),
  });

const allow = () => check.mockResolvedValue({ allowed: true });
const blockSetting = (key: string) =>
  check.mockImplementation(async (_a: unknown, o: { settingKey: string }) => ({ allowed: o.settingKey !== key }));
const keysChecked = () => check.mock.calls.map((c) => (c[1] as { settingKey: string }).settingKey);

beforeEach(() => {
  check.mockReset(); signIn.mockClear(); signUp.mockClear(); resetForEmail.mockClear(); rpcFn.mockClear();
  inserts.length = 0;
  allow();
});

describe("login", () => {
  const body = { email: "victim@x.test", password: "pw" };
  it("blocked by the per-IP budget → 429, password never checked", async () => {
    blockSetting("rate_limit.login_attempts_per_15min_per_ip");
    expect((await login(req("/api/auth/login", body))).status).toBe(429);
    expect(signIn).not.toHaveBeenCalled();
  });
  it("blocked by the per-ACCOUNT budget → 429, password never checked", async () => {
    blockSetting("rate_limit.login_attempts_per_15min");
    expect((await login(req("/api/auth/login", body))).status).toBe(429);
    expect(signIn).not.toHaveBeenCalled();
  });
  it("only FAILED logins count toward the budget (a successful login never trips it)", async () => {
    await login(req("/api/auth/login", body));
    for (const c of check.mock.calls) expect((c[1] as { countedEventTypes: string[] }).countedEventTypes).toEqual(["login_failure"]);
  });
  it("F-10: the account key is normalised — case/whitespace variants share ONE budget", async () => {
    for (const email of ["VICTIM@x.test", "  Victim@X.test ", "victim@x.test"]) await login(req("/api/auth/login", { email, password: "pw" }));
    const accountKeys = check.mock.calls
      .filter((c) => (c[1] as { settingKey: string }).settingKey === "rate_limit.login_attempts_per_15min")
      .map((c) => (c[1] as { email: string }).email);
    expect(new Set(accountKeys)).toEqual(new Set(["victim@x.test"]));
  });
  it("a failed login is recorded with the normalised email, and the password is never logged", async () => {
    signIn.mockResolvedValueOnce({ data: { user: null as never }, error: { message: "bad" } });
    await login(req("/api/auth/login", { email: "VICTIM@x.test", password: "hunter2" }));
    const ev = inserts.find((i) => i.table === "security_events" && i.row.event_type === "login_failure");
    expect(ev?.row.metadata).toEqual({ email: "victim@x.test" });
    expect(JSON.stringify(inserts)).not.toContain("hunter2");
  });
});

describe("registration", () => {
  const body = { email: "new@x.test", password: "Abcdefghij12", fullName: "N" };
  it("blocked → 429, no account is created and no attempt is double-counted", async () => {
    blockSetting("rate_limit.registration_per_hour_per_ip");
    expect((await register(req("/api/auth/register", body))).status).toBe(429);
    expect(signUp).not.toHaveBeenCalled();
    expect(inserts).toHaveLength(0);
  });
  it("is keyed per IP and counts registration_attempted", async () => {
    await register(req("/api/auth/register", body));
    expect(check).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      settingKey: "rate_limit.registration_per_hour_per_ip", countedEventTypes: ["registration_attempted"], ip: "203.0.113.7",
    }));
  });
});

describe("password-reset request", () => {
  it("blocked → 429 and NO email is sent", async () => {
    blockSetting("rate_limit.password_reset_per_hour");
    expect((await resetRequest(req("/api/auth/password-reset/request", { email: "v@x.test" }))).status).toBe(429);
    expect(resetForEmail).not.toHaveBeenCalled();
    expect(inserts).toHaveLength(0);
  });
  it("is keyed on the normalised email so variants cannot multiply the budget", async () => {
    await resetRequest(req("/api/auth/password-reset/request", { email: " V@X.test " }));
    expect(check).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ email: "v@x.test", countedEventTypes: ["password_reset_requested"] }));
  });
});

describe("reauthentication", () => {
  it("blocked → 429 and the password is NOT re-verified (no guessing oracle past the limit)", async () => {
    blockSetting("rate_limit.login_attempts_per_15min");
    expect((await reauth(req("/api/auth/reauthenticate", { currentPassword: "x" }))).status).toBe(429);
    expect(signIn).not.toHaveBeenCalled();
  });
  it("is keyed per USER and counts only reauthentication_failure", async () => {
    await reauth(req("/api/auth/reauthenticate", { currentPassword: "x" }));
    expect(check).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ userId: "u1", countedEventTypes: ["reauthentication_failure"] }));
  });
});

describe("file-upload requests", () => {
  const body = { category: "message_attachment", mimeType: "image/png", sizeBytes: 1000 };
  it("blocked → 429, no files row and no presigned URL", async () => {
    blockSetting("rate_limit.file_upload_per_hour");
    expect((await uploadUrl(req("/api/files/upload-url", body))).status).toBe(429);
    expect(inserts.filter((i) => i.table === "files")).toHaveLength(0);
  });
  it("is keyed per user", async () => {
    await uploadUrl(req("/api/files/upload-url", body));
    expect(check).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ settingKey: "rate_limit.file_upload_per_hour", userId: "u1" }));
  });
});

describe("public project intake", () => {
  const body = {
    organizationName: "C", contactName: "N", contactEmail: "n@x.test", title: "T",
    commercialModel: "fixed_project", deliveryModel: "build_and_handoff",
  };
  it("is rate limited per IP, and a blocked call writes nothing", async () => {
    blockSetting("rate_limit.public_intake_per_day_per_ip");
    const res = await intake(req("/api/projects", body));
    // 400 would mean my fixture body is wrong, not that the limiter works — fail loudly in that case.
    expect([429]).toContain(res.status);
    expect(inserts).toHaveLength(0);
    expect(keysChecked()).toContain("rate_limit.public_intake_per_day_per_ip");
  });
});
