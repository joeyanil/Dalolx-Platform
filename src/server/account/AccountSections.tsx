import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { loadAccountProfile } from "./load-account";
import { ProfileForm } from "@/components/dashboard/ProfileForm";
import { ChangePasswordForm } from "@/components/dashboard/ChangePasswordForm";
import { DeleteAccountPanel } from "@/components/dashboard/DeleteAccountPanel";

/**
 * The account half of every Settings page (Master Spec §8.1 Profile + Settings): profile, company (clients), password and,
 * for CLIENT accounts only, deletion. Team, founder and owner accounts are never self-deletable (04 §6 / Master Spec §4.5), so
 * the panel is not even shown to them; the API refuses them regardless.
 */
export async function AccountSections({ loginNext, allowDeletion }: { loginNext: string; allowDeletion: boolean }) {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(loginNext)}`);
  const profile = await loadAccountProfile(supabase, user);
  return (
    <>
      <ProfileForm profile={profile} />
      <ChangePasswordForm />
      {allowDeletion && <DeleteAccountPanel />}
    </>
  );
}
