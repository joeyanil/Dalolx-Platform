import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { ServiceCatalogueManager } from "@/components/dashboard/ServiceCatalogueManager";

// The public Services page and the home page read this catalogue; nothing was shipped in it by default, so this screen is where the
// owner builds it. Each service says honestly where it stands (available now, company capability, coming soon).
export default async function OwnerServicesPage() {
  const supabase = await createServerSupabaseClient();
  const [{ data: categories, error: e1 }, { data: services, error: e2 }] = await Promise.all([
    supabase.from("service_categories").select("id, name, slug, description").order("sort_order", { ascending: true }).order("name", { ascending: true }),
    supabase.from("services").select("id, category_id, name, slug, description, status").order("name", { ascending: true }),
  ]);
  if (e1 || e2) throw new Error("Could not load the service catalogue.");
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Services" description="This is the catalogue visitors see on the public Services page. Edit a card and the site updates the moment you save, so read it twice." />
      <ServiceCatalogueManager categories={categories ?? []} services={(services ?? []) as never} />
    </div>
  );
}
