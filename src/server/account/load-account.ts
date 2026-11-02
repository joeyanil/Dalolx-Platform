import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface AccountProfile {
  userId: string;
  email: string;
  fullName: string;
  displayName: string;
  phone: string;
  locale: string;
  company: null | { id: string; name: string; country: string; preferredCurrency: string; preferredLanguage: string; canEdit: boolean };
}

/** Everything the Profile/Settings screens show, read with the USER's client so RLS decides what they may see. */
export async function loadAccountProfile(supabase: SupabaseClient, user: { id: string; email?: string | null }): Promise<AccountProfile> {
  const { data: profile } = await supabase.from("profiles").select("full_name, display_name, phone, locale").eq("id", user.id).maybeSingle();

  // A client's company: their client-kind organization membership (a team member has none, only the dalolx org).
  const { data: memberships } = await supabase
    .from("organization_members")
    .select("org_role, organizations!inner(id, name, kind, country, preferred_currency, preferred_language)")
    .eq("user_id", user.id)
    .eq("organizations.kind", "client")
    .limit(1);
  const m = (memberships ?? [])[0] as unknown as undefined | {
    org_role: string;
    organizations: { id: string; name: string; country: string | null; preferred_currency: string | null; preferred_language: string | null };
  };

  return {
    userId: user.id,
    email: user.email ?? "",
    fullName: profile?.full_name ?? "",
    displayName: profile?.display_name ?? "",
    phone: profile?.phone ?? "",
    locale: profile?.locale ?? "en",
    company: m ? {
      id: m.organizations.id, name: m.organizations.name, country: m.organizations.country ?? "",
      preferredCurrency: m.organizations.preferred_currency ?? "", preferredLanguage: m.organizations.preferred_language ?? "",
      canEdit: m.org_role === "org_admin",
    } : null,
  };
}
