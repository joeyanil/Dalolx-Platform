import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { recordSecurityEvent } from "@/server/audit/security-event";
import { getClientIp } from "@/server/rate-limit/client-ip";

/**
 * Moderating a testimonial (edit wording, publish, unpublish) is founder/owner only. The `admin` role alone is NOT enough
 * (Invariant 2). Returns a 403 response (and records the attempt) or null when the caller may proceed.
 */
export async function requireFounderOrOwner(
  request: NextRequest,
  supabase: { rpc: (fn: string) => PromiseLike<{ data: unknown }> },
  admin: SupabaseClient,
  userId: string,
  attempt: string,
): Promise<NextResponse | null> {
  const { data } = await supabase.rpc("fn_is_founder_or_owner");
  if (data === true) return null;
  await recordSecurityEvent(admin, { userId, eventType: "forbidden_testimonial_moderation", ip: getClientIp(request), metadata: { attempt } });
  return NextResponse.json({ error: "forbidden" }, { status: 403 });
}

/** Public pages that show testimonials; a withdrawal or unpublish must disappear immediately, not after the 5-minute cache. */
export async function refreshPublicTestimonials(): Promise<void> {
  try {
    const { revalidatePath } = await import("next/cache");
    revalidatePath("/");
  } catch (err) {
    console.error("revalidatePath failed", err);
  }
}
