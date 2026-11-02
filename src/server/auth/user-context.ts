import "server-only";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { isOwner } from "@/server/auth/owner";

export interface UserContext {
  id: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  isTeam: boolean;
  isOwner: boolean;
  roleKeys: string[];
  /** First organization this user belongs to, if a client. A user with
   *  multiple orgs is out of scope for the nav (not modeled anywhere else
   *  in the spec package either) — the dashboard itself still scopes every
   *  query correctly regardless of what the nav shows. */
  organizationId: string | null;
}

/** Returns null if there is no session — callers redirect to /login. This
 *  is a UX convenience for rendering the right nav/shell; it is never the
 *  authorization boundary itself (RLS is, per every route handler already
 *  built) so a wrong answer here can only under-show a link, never grant
 *  access a table policy wouldn't already allow. */
export async function getUserContext(): Promise<UserContext | null> {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const admin = createAdminClient();
  const [{ data: profile }, { data: roleRows }, { data: orgRow }, ownerFlag] = await Promise.all([
    admin.from("profiles").select("full_name, display_name").eq("id", user.id).maybeSingle(),
    admin.from("user_roles").select("roles(key)").eq("user_id", user.id),
    admin.from("organization_members").select("organization_id").eq("user_id", user.id).limit(1).maybeSingle(),
    isOwner(user.id),
  ]);

  const roleKeys = (roleRows ?? [])
    .map((r) => (r as unknown as { roles: { key: string } | null }).roles?.key)
    .filter((k): k is string => Boolean(k));

  return {
    id: user.id,
    email: user.email ?? "",
    emailVerified: Boolean(user.email_confirmed_at),
    displayName: profile?.display_name || profile?.full_name || user.email || "there",
    isTeam: roleKeys.some((k) => k !== "client"),
    isOwner: ownerFlag,
    roleKeys,
    organizationId: orgRow?.organization_id ?? null,
  };
}
