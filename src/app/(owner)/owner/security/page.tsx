import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { EmptyState } from "@/components/foundations/EmptyState";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { SectionHeader } from "@/components/dashboard/ui/SectionHeader";
import { DataTable } from "@/components/dashboard/ui/DataTable";

export default async function OwnerSecurityPage() {
  const supabase = await createServerSupabaseClient();
  const [{ data: events, error: eventsError }] = await Promise.all([
    supabase.from("security_events").select("id, event_type, user_id, created_at, metadata").order("created_at", { ascending: false }).limit(50),
  ]);

  if (eventsError) throw new Error("Could not load security data.");

  const stamp = (iso: string) => new Date(iso).toISOString().replace("T", " ").slice(0, 16) + " UTC";
  const short = (id: string | null) => (id ? `${id.slice(0, 8)}…` : "system");

  return (
    <div className="flex flex-col gap-10">
      <PageHeader title="Security" description="Sign-ins and moderation events, newest first. If something looks wrong, this is where you will see it first." />

      <section>
        <SectionHeader title="Security events" hint="Latest 50: sign-ins, moderation and similar" />
        {!events || events.length === 0 ? (
          <EmptyState icon={<ShieldAlert className="h-6 w-6" />} title="Nothing logged yet" description="No security events have been recorded yet. Sign-ins and moderation actions will appear here as they happen." />
        ) : (
          <DataTable
            caption="Security events, newest first"
            searchLabel="Search security events"
            pageSize={10}
            columns={[
              { key: "when", label: "When", sortable: true },
              { key: "type", label: "Event", sortable: true, mono: true },
              { key: "who", label: "Person", mono: true },
            ]}
            rows={events.map((e) => ({
              id: e.id as string,
              cells: {
                when: { text: stamp(e.created_at), sort: Date.parse(e.created_at) },
                type: { text: e.event_type as string },
                who: { text: short(e.user_id as string | null) },
              },
            }))}
            primaryKey="type"
            sortKey="when"
            sortDir="desc"
            emptyText="No events match."
          />
        )}
      </section>
    </div>
  );
}
