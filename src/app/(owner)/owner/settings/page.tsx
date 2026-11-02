import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { getUserContext } from "@/server/auth/user-context";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { Card } from "@/components/foundations/Card";
import { SystemSettingEditor } from "@/components/dashboard/SystemSettingEditor";
import { TransferOwnershipForm } from "@/components/dashboard/TransferOwnershipForm";
import { AccountSections } from "@/server/account/AccountSections";

export default async function OwnerSettingsPage() {
  const supabase = await createServerSupabaseClient();
  const ctx = await getUserContext();
  // system_settings_read RLS (0013) already filters is_sensitive rows to
  // owner/founder only — a plain client-founder or team member simply
  // never reaches this page (route-level gate in the (owner)/owner
  // layout), and a non-owner founder additionally won't see is_sensitive
  // rows even if they did.
  const { data: settings, error: settingsError } = await supabase
    .from("system_settings")
    .select("key, value, is_sensitive, updated_at")
    .order("key");
  if (settingsError) throw new Error("Could not load system settings.");

  // Ownership transfer is owner-only (POST /api/owner/transfer enforces
  // this itself), but the (owner)/owner layout deliberately also admits any
  // founder — this section must only render for the actual current owner,
  // not every founder who can reach this route.
  let candidates: { userId: string; name: string }[] = [];
  if (ctx?.isOwner) {
    const admin = createAdminClient();
    const { data: memberships } = await admin
      .from("user_roles")
      .select("user_id, roles(key), profiles(full_name, display_name)");
    const seen = new Set<string>();
    candidates = (memberships ?? [])
      .filter((m) => {
        const role = Array.isArray(m.roles) ? m.roles[0] : m.roles;
        return role?.key && role.key !== "client" && m.user_id !== ctx.id;
      })
      .filter((m) => {
        if (seen.has(m.user_id as string)) return false;
        seen.add(m.user_id as string);
        return true;
      })
      .map((m) => {
        const profile = Array.isArray(m.profiles) ? m.profiles[0] : m.profiles;
        return { userId: m.user_id as string, name: profile?.display_name || profile?.full_name || "Unnamed" };
      });
  }

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="System settings" />

      <div className="divide-y divide-border-subtle border-t border-border-subtle dark:divide-border-subtle-dark dark:border-border-subtle-dark">
        {(settings ?? []).map((s) => (
          <div key={s.key} className="flex items-center justify-between gap-4 py-4">
            <div>
              <div className="flex items-center gap-2">
                <p className="font-mono text-body-sm text-text-primary dark:text-text-primary-dark">{s.key}</p>
                {s.is_sensitive && <StatusBadge label="owner only" tone="warning" />}
              </div>
              <p className="mt-0.5 text-caption text-text-tertiary">Updated {new Date(s.updated_at).toLocaleDateString()}</p>
            </div>
            <SystemSettingEditor settingKey={s.key} initialValue={JSON.stringify(s.value)} />
          </div>
        ))}
      </div>

      {ctx?.isOwner && (
        <Card>
          <h2 className="mb-1 text-h4 font-medium text-text-primary dark:text-text-primary-dark">Transfer ownership</h2>
          <p className="mb-4 text-body-sm text-text-secondary dark:text-text-secondary-dark">
            Hands sole platform ownership to another team member. Requires your password.
          </p>
          <TransferOwnershipForm candidates={candidates} />
        </Card>
      )}

      <h2 className="text-h3 font-medium text-text-primary dark:text-text-primary-dark">Your account</h2>
      <AccountSections loginNext="/owner/settings" allowDeletion={false} />
    </div>
  );
}
