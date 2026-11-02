import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { checkRateLimit } from "@/server/rate-limit/limiter";

// A purpose-built fake shaped exactly like what checkRateLimit calls:
// system_settings.select().eq().maybeSingle(), and security_events
// .select().in().gte().eq() (thenable) / .insert(). Faithfully mocking the
// real chainable postgrest-js builder in general is out of scope for a unit
// test of pure logic — this fake exercises the exact call shape the
// function under test actually makes, not a generic client simulator.
function fakeAdmin(opts: {
  settingValue?: unknown;
  settingError?: unknown;
  count?: number;
  countError?: unknown;
  insertError?: unknown;
  onInsert?: (row: Record<string, unknown>) => void;
}) {
  return {
    from(table: string) {
      if (table === "system_settings") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: "settingValue" in opts ? { value: opts.settingValue } : null,
                error: opts.settingError ?? null,
              }),
            }),
          }),
        };
      }
      if (table === "security_events") {
        return {
          select: () => {
            const builder: Record<string, unknown> & { then: (resolve: (v: unknown) => void) => void } = {
              in: () => builder,
              gte: () => builder,
              eq: () => builder,
              then: (resolve) => resolve({ count: opts.count ?? 0, error: opts.countError ?? null }),
            };
            return builder;
          },
          insert: async (row: Record<string, unknown>) => {
            opts.onInsert?.(row);
            return { error: opts.insertError ?? null };
          },
        };
      }
      throw new Error(`unexpected table in test: ${table}`);
    },
  } as unknown as SupabaseClient;
}

const baseScope = {
  settingKey: "rate_limit.test_key",
  fallbackLimit: 5,
  windowMs: 60_000,
  countedEventTypes: ["login_failure"],
  exceededEventType: "login_rate_limit_exceeded",
};

describe("checkRateLimit", () => {
  it("allows the request when the count is under the configured limit", async () => {
    const admin = fakeAdmin({ settingValue: 5, count: 2 });
    const result = await checkRateLimit(admin, { ...baseScope, ip: "1.2.3.4" });
    expect(result).toEqual({ allowed: true, limit: 5, count: 2 });
  });

  it("blocks the request once the count reaches the limit, and logs the exceeded event", async () => {
    const inserted: Record<string, unknown>[] = [];
    const admin = fakeAdmin({ settingValue: 5, count: 5, onInsert: (row) => inserted.push(row) });
    const result = await checkRateLimit(admin, { ...baseScope, ip: "1.2.3.4" });
    expect(result.allowed).toBe(false);
    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toMatchObject({ event_type: "login_rate_limit_exceeded", ip: "1.2.3.4" });
  });

  it("does not log an exceeded event when the request is allowed", async () => {
    const inserted: Record<string, unknown>[] = [];
    const admin = fakeAdmin({ settingValue: 5, count: 0, onInsert: (row) => inserted.push(row) });
    await checkRateLimit(admin, { ...baseScope, ip: "1.2.3.4" });
    expect(inserted).toHaveLength(0);
  });

  it("reads the numeric threshold from system_settings rather than always using the fallback", async () => {
    const admin = fakeAdmin({ settingValue: 2, count: 2 });
    const result = await checkRateLimit(admin, { ...baseScope, fallbackLimit: 999, ip: "1.2.3.4" });
    expect(result.limit).toBe(2);
    expect(result.allowed).toBe(false);
  });

  it("falls back to fallbackLimit when the system_settings row is missing", async () => {
    const admin = fakeAdmin({ settingError: { message: "not found" }, count: 3 });
    const result = await checkRateLimit(admin, { ...baseScope, fallbackLimit: 10, ip: "1.2.3.4" });
    expect(result.limit).toBe(10);
    expect(result.allowed).toBe(true);
  });

  it("falls back to fallbackLimit when the stored value is not a usable positive number", async () => {
    const admin = fakeAdmin({ settingValue: "not-a-number", count: 1 });
    const result = await checkRateLimit(admin, { ...baseScope, fallbackLimit: 7, ip: "1.2.3.4" });
    expect(result.limit).toBe(7);
  });

  it("fails OPEN (allowed: true) when the count query itself errors, rather than locking everyone out", async () => {
    const admin = fakeAdmin({ settingValue: 5, countError: { message: "db hiccup" } });
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await checkRateLimit(admin, { ...baseScope, ip: "1.2.3.4" });
    expect(result.allowed).toBe(true);
    consoleSpy.mockRestore();
  });

  it("scopes by email when only email is provided, matching case-insensitively via lowercasing", async () => {
    const admin = fakeAdmin({ settingValue: 3, count: 1 });
    const result = await checkRateLimit(admin, { ...baseScope, email: "Person@Example.com" });
    expect(result).toEqual({ allowed: true, limit: 3, count: 1 });
  });

  it("scopes by userId when only userId is provided", async () => {
    const admin = fakeAdmin({ settingValue: 3, count: 1 });
    const result = await checkRateLimit(admin, { ...baseScope, userId: "user-123" });
    expect(result).toEqual({ allowed: true, limit: 3, count: 1 });
  });

  it("throws when no scope dimension is provided", async () => {
    const admin = fakeAdmin({ settingValue: 3, count: 0 });
    await expect(checkRateLimit(admin, { ...baseScope })).rejects.toThrow(/exactly one/);
  });

  it("throws when more than one scope dimension is provided at once", async () => {
    const admin = fakeAdmin({ settingValue: 3, count: 0 });
    await expect(
      checkRateLimit(admin, { ...baseScope, ip: "1.2.3.4", email: "a@b.com" })
    ).rejects.toThrow(/exactly one/);
  });
});
