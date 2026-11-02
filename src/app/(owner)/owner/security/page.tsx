import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { EmptyState } from "@/components/foundations/EmptyState";
import { ShieldAlert } from "lucide-react";

export default async function OwnerSecurityPage() {
  const supabase = await createServerSupabaseClient();
  const [{ data: events, error: eventsError }, { data: auditLog, error: auditError }] = await Promise.all([
    supabase.from("security_events").select("id, event_type, user_id, created_at, metadata").order("created_at", { ascending: false }).limit(50),
    supabase.from("audit_logs").select("id, action, actor_id, entity_type, entity_id, created_at").order("created_at", { ascending: false }).limit(50),
  ]);

  if (eventsError || auditError) throw new Error("Could not load security data.");

  return (
    <div className="flex flex-col gap-10">
      <PageHeader title="Security" description="Recent security events and privileged actions." />

      <section>
        <h2 className="text-h4 font-medium text-text-primary dark:text-text-primary-dark">Security events</h2>
        {!events || events.length === 0 ? (
          <div className="mt-4">
            <EmptyState icon={<ShieldAlert className="h-6 w-6" />} title="Nothing logged yet" description="Login attempts, moderation actions, and other security events will appear here." />
          </div>
        ) : (
          <div className="mt-4 divide-y divide-border-subtle border-t border-border-subtle text-body-sm dark:divide-border-subtle-dark dark:border-border-subtle-dark">
            {events.map((e) => (
              <div key={e.id} className="flex items-center justify-between gap-4 py-3">
                <span className="font-mono text-caption text-text-primary dark:text-text-primary-dark">{e.event_type}</span>
                <span className="shrink-0 text-caption text-text-tertiary">{new Date(e.created_at).toLocaleString()}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="text-h4 font-medium text-text-primary dark:text-text-primary-dark">Audit log</h2>
        {!auditLog || auditLog.length === 0 ? (
          <div className="mt-4">
            <EmptyState title="Nothing logged yet" description="Privileged actions (payment verification, contract signing, moderation) will appear here." />
          </div>
        ) : (
          <div className="mt-4 divide-y divide-border-subtle border-t border-border-subtle text-body-sm dark:divide-border-subtle-dark dark:border-border-subtle-dark">
            {auditLog.map((a) => (
              <div key={a.id} className="flex items-center justify-between gap-4 py-3">
                <span className="text-text-primary dark:text-text-primary-dark">{a.action.replace(/_/g, " ").toLowerCase()}</span>
                <span className="shrink-0 text-caption text-text-tertiary">{new Date(a.created_at).toLocaleString()}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
