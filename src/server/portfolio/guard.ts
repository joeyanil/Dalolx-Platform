import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { recordSecurityEvent } from "@/server/audit/security-event";
import { getClientIp } from "@/server/rate-limit/client-ip";

/**
 * Editing case studies and their images is founder/owner only (Invariant 2: the `admin` role alone is NOT enough; RLS backs this).
 * Returns a 403 response (and records the attempt) or null when the caller may proceed.
 */
export async function requireFounderForPortfolio(
  request: NextRequest,
  supabase: { rpc: (fn: string) => PromiseLike<{ data: unknown }> },
  admin: SupabaseClient,
  userId: string,
  attempt: string,
): Promise<NextResponse | null> {
  const { data } = await supabase.rpc("fn_is_founder_or_owner");
  if (data === true) return null;
  await recordSecurityEvent(admin, { userId, eventType: "forbidden_portfolio_edit", ip: getClientIp(request), metadata: { attempt } });
  return NextResponse.json({ error: "forbidden" }, { status: 403 });
}

/**
 * The home page, the portfolio list and every case-study page are cached for 300 s. `site-content` does not revalidate them,
 * so a change here (unpublish, new image, edited text) calls revalidatePath explicitly — same approach as Phase 1's testimonials.
 */
export async function refreshPublicPortfolio(): Promise<void> {
  try {
    const { revalidatePath } = await import("next/cache");
    revalidatePath("/");
    revalidatePath("/portfolio");
    revalidatePath("/portfolio/[slug]", "page");
  } catch (err) {
    console.error("revalidatePath failed", err);
  }
}
