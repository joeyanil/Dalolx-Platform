import { redirect } from "next/navigation";
import { getUserContext } from "@/server/auth/user-context";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { SettingsForm } from "@/components/dashboard/SettingsForm";
import { AccountSections } from "@/server/account/AccountSections";
import { OrganizationMembersPanel } from "@/components/dashboard/OrganizationMembersPanel";
import { loadOrganizationOverview } from "@/server/organizations/overview";

export default async function ClientSettingsPage() {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login?next=/dashboard/settings");

  const organizations = await loadOrganizationOverview(ctx.id);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Profile & settings" />
      <AccountSections loginNext="/dashboard/settings" allowDeletion={true} />
      <OrganizationMembersPanel organizations={organizations} />
      <SettingsForm />
    </div>
  );
}
