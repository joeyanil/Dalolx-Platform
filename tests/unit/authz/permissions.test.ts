import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { hasPermission } from "@/server/authz/permissions";

function fakeSupabase(rpcResult: { data: unknown; error: unknown }): SupabaseClient {
  return {
    rpc: async (fn: string, args: Record<string, unknown>) => {
      expect(fn).toBe("fn_has_permission");
      expect(args).toEqual({ p_key: "manage_system_settings" });
      return rpcResult;
    },
  } as unknown as SupabaseClient;
}

describe("hasPermission", () => {
  it("returns true when fn_has_permission returns true", async () => {
    const supabase = fakeSupabase({ data: true, error: null });
    await expect(hasPermission(supabase, "manage_system_settings")).resolves.toBe(true);
  });

  it("returns false when fn_has_permission returns false", async () => {
    const supabase = fakeSupabase({ data: false, error: null });
    await expect(hasPermission(supabase, "manage_system_settings")).resolves.toBe(false);
  });

  it("returns false (not throws) when the RPC errors", async () => {
    const supabase = fakeSupabase({ data: null, error: { message: "boom" } });
    await expect(hasPermission(supabase, "manage_system_settings")).resolves.toBe(false);
  });

  it("treats any non-true data value as false, not just null", async () => {
    const supabase = fakeSupabase({ data: undefined, error: null });
    await expect(hasPermission(supabase, "manage_system_settings")).resolves.toBe(false);
  });
});
