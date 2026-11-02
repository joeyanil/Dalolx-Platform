import "server-only";
import { createAdminClient } from "@/server/supabase/admin-client";

/**
 * Guard for the sensitive actions named in 04_AUTH_SECURITY_SPEC.md §6.
 * Call at the top of a sensitive route handler, after the normal auth/authz
 * checks — this is an ADDITIONAL gate, not a replacement for them.
 * Consumed by POST /api/refunds, POST /api/owner/transfer (and its
 * canonical alias POST /api/system-owners/transfer, same underlying
 * handler), and PATCH /api/system-settings/[key] for is_sensitive=true keys.
 */
export async function requireStepUp(userId: string, request: Request): Promise<boolean> {
  const cookieHeader = request.headers.get("cookie") ?? "";
  const match = cookieHeader.match(/dalolx_step_up=([^;]+)/);
  const rawToken = match?.[1];
  if (!rawToken) return false;

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("fn_verify_reauth_token", {
    p_user_id: userId,
    p_raw_token: rawToken,
  });
  if (error) return false;
  return data === true;
}
