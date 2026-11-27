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
      <PageHeader title="Profile & settings" description="Your details, your company and how we reach you. Changes save as soon as you confirm them." />
      <nav aria-label="On this page" className="clay-well -mt-2 flex w-fit max-w-full flex-wrap gap-1 p-1.5">
        {[["account", "Account"], ["organization", "Organization"], ["preferences", "Notifications"]].map(([id, label]) => (
          <a key={id} href={`#${id}`} className="inline-flex min-h-[44px] cursor-pointer items-center rounded-full px-4 text-body-sm font-semibold text-dash-text-2 transition-colors hover:text-dash-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-dash-accent">{label}</a>
        ))}
      </nav>
      <div id="account" className="scroll-mt-24"><AccountSections loginNext="/dashboard/settings" allowDeletion={true} /></div>
      <div id="organization" className="scroll-mt-24"><OrganizationMembersPanel organizations={organizations} /></div>
      <div id="preferences" className="scroll-mt-24"><SettingsForm /></div>
    </div>
  );
}
