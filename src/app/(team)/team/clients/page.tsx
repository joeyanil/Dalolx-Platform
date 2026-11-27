import { Users } from "lucide-react";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { EmptyState } from "@/components/foundations/EmptyState";
import { ClientOrganizationList } from "@/components/dashboard/ClientOrganizationList";
import { loadClientOrganizations } from "@/server/organizations/clients-overview";

export default async function TeamClientsPage() {
  const supabase = await createServerSupabaseClient();
  const [organizations, { data: canManage }] = await Promise.all([
    loadClientOrganizations(createAdminClient()),
    supabase.rpc("fn_is_founder_or_owner"),
  ]);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Clients" description={organizations.length > 0 ? `${organizations.length} ${organizations.length === 1 ? "organization" : "organizations"}. Open one to see its people.` : "Organizations that have registered."} />
      {organizations.length === 0 ? (
        <EmptyState icon={<Users className="h-6 w-6" />} title="No clients yet" description="When a company signs up, it appears here with its people and its projects. You can open one to see who is on the account." />
      ) : (
        <ClientOrganizationList organizations={organizations} canManage={canManage === true} />
      )}
    </div>
  );
}
