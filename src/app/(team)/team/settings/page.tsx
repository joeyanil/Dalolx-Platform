import { redirect } from "next/navigation";
import { getUserContext } from "@/server/auth/user-context";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { SettingsForm } from "@/components/dashboard/SettingsForm";
import { AccountSections } from "@/server/account/AccountSections";

export default async function TeamSettingsPage() {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login?next=/team/settings");

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Profile & settings" description="Your name, your password and which updates reach you. What clients see is your display name only." />
      <AccountSections loginNext="/team/settings" allowDeletion={false} />
      <SettingsForm />
    </div>
  );
}
