import Link from "next/link";
import { ClipboardList, ArrowRight } from "lucide-react";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { EmptyState } from "@/components/foundations/EmptyState";
import { ChangeRequestDecisionButtons } from "@/components/dashboard/ChangeRequestDecisionButtons";
import { MoveToConsultationButton } from "@/components/dashboard/MoveToConsultationButton";

const CR_STATUS_TONE: Record<string, "neutral" | "success" | "warning" | "error" | "info"> = {
  pending: "warning",
  approved: "success",
  rejected: "error",
};

// Master Spec §8.2's "Requests" row: "Incoming project requests" — this
// previously only showed change_requests, so brand-new SUBMITTED/
// UNDER_REVIEW project submissions (the literal example the spec names)
// had no dedicated triage inbox anywhere; a founder had to scan the whole
// Projects list to spot them. Both are genuinely "an incoming request from
// a client needing a team decision," so they're grouped on one page rather
// than dropping the already-working change-request review UI.
export default async function TeamRequestsPage() {
  const supabase = await createServerSupabaseClient();
  const [{ data: newProjects, error: projectsError }, { data: changeRequests, error: crError }, { data: canManageProjects }] = await Promise.all([
    supabase
      .from("projects")
      .select("id, title, status, created_at, organizations(name)")
      .in("status", ["submitted", "under_review"])
      .order("created_at", { ascending: false }),
    supabase
      .from("change_requests")
      .select("id, description, status, created_at, projects(id, title)")
      .order("created_at", { ascending: false }),
    supabase.rpc("fn_has_permission", { p_key: "manage_projects" }),
  ]);

  if (projectsError || crError) throw new Error("Could not load requests.");

  const pendingChangeRequests = (changeRequests ?? []).filter((r) => r.status === "pending");
  const decidedChangeRequests = (changeRequests ?? []).filter((r) => r.status !== "pending");

  return (
    <div className="flex flex-col gap-10">
      <PageHeader title="Requests" description="Incoming project requests awaiting a decision." />

      <div>
        <h2 className="text-h4 font-medium text-text-primary dark:text-text-primary-dark">New project requests</h2>
        {!newProjects || newProjects.length === 0 ? (
          <div className="mt-4">
            <EmptyState icon={<ClipboardList className="h-6 w-6" />} title="No new requests" description="New client project submissions will show up here for triage." />
          </div>
        ) : (
          <div className="mt-4 divide-y divide-border-subtle border-t border-border-subtle dark:divide-border-subtle-dark dark:border-border-subtle-dark">
            {newProjects.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-4 py-4">
                <div className="min-w-0">
                  <Link href={`/team/projects/${p.id}`} className="text-body font-medium text-text-primary hover:underline dark:text-text-primary-dark">
                    {p.title}
                  </Link>
                  <p className="text-caption text-text-tertiary">
                    {(p.organizations as unknown as { name: string } | null)?.name ?? "—"} · {new Date(p.created_at).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <StatusBadge label={p.status.replace(/_/g, " ")} tone="info" />
                  {canManageProjects && <MoveToConsultationButton projectId={p.id} />}
                  <Link href={`/team/projects/${p.id}`} className="text-text-tertiary hover:text-text-primary dark:hover:text-text-primary-dark">
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <h2 className="text-h4 font-medium text-text-primary dark:text-text-primary-dark">Change requests</h2>
        {pendingChangeRequests.length === 0 && decidedChangeRequests.length === 0 ? (
          <div className="mt-4">
            <EmptyState icon={<ClipboardList className="h-6 w-6" />} title="No change requests" description="Requests clients submit against a project will show up here." />
          </div>
        ) : (
          <div className="mt-4 divide-y divide-border-subtle border-t border-border-subtle dark:divide-border-subtle-dark dark:border-border-subtle-dark">
            {[...pendingChangeRequests, ...decidedChangeRequests].map((r) => {
              const project = Array.isArray(r.projects) ? r.projects[0] : r.projects;
              return (
                <div key={r.id} className="flex items-start justify-between gap-4 py-4">
                  <div>
                    <p className="text-caption text-text-tertiary">{project?.title ?? "Unknown project"}</p>
                    <p className="mt-1 text-body text-text-primary dark:text-text-primary-dark">{r.description}</p>
                    <p className="mt-1 text-caption text-text-tertiary">{new Date(r.created_at).toLocaleDateString()}</p>
                  </div>
                  {r.status === "pending" ? (
                    <ChangeRequestDecisionButtons requestId={r.id} />
                  ) : (
                    <StatusBadge label={r.status} tone={CR_STATUS_TONE[r.status] ?? "neutral"} />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
