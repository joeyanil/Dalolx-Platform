import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { updateProfileSchema } from "@/validation/profile";

/**
 * Update the signed-in user's own profile (Master Spec §8.1). The user id comes from the session, never the body, and the
 * write goes through the USER's client so `profiles_self_update` (RLS, 0013) is the authorization: nobody can edit someone
 * else's row even if this route had a bug.
 */
export async function PATCH(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = updateProfileSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "invalid input" }, { status: 400 });

  const d = parsed.data;
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (d.fullName !== undefined) patch.full_name = d.fullName;
  if (d.displayName !== undefined) patch.display_name = d.displayName === "" ? null : d.displayName;
  if (d.phone !== undefined) patch.phone = d.phone === "" ? null : d.phone;
  if (d.locale !== undefined) patch.locale = d.locale;

  const { data, error } = await supabase.from("profiles").update(patch).eq("id", user.id).select("id");
  if (error) return NextResponse.json({ error: "could not save profile" }, { status: 500 });
  if (!data || data.length === 0) return NextResponse.json({ error: "profile not found" }, { status: 404 });
  return NextResponse.json({ status: "saved" });
}
