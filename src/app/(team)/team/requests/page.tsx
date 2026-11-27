import Link from "next/link";
import { ClipboardList, ArrowRight } from "lucide-react";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { EmptyState } from "@/components/foundations/EmptyState";
import { ChangeRequestDecisionButtons } from "@/components/dashboard/ChangeRequestDecisionButtons";
import { MoveToConsultationButton } from "@/components/dashboard/MoveToConsultationButton";
import { Reveal } from "@/components/dashboard/ui/Reveal";
import { SectionHeader } from "@/components/dashboard/ui/SectionHeader";
import { relativeDays } from "@/lib/project-status";

const CR_STATUS_TONE: Record<string, "neutral" | "success" | "warning" | "error" | "info"> = {
  pending: "warning",
  approved: "success",
  rejected: "error",
};

// Triage inbox: brand-new project requests (oldest first, so nobody waits longest) and client change requests that need a decision.
// Anything waiting more than two days is marked, so the queue tells you where to start.
const STALE_DAYS = 2;
const ageDays = (iso: string) => Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);

export default async function TeamRequestsPage() {
  const supabase = await createServerSupabaseClient();
  const [{ data: newProjects, error: projectsError }, { data: changeRequests, error: crError }, { data: canManageProjects }] = await Promise.all([
    supabase
      .from("projects")
      .select("id, title, status, created_at, organizations(name)")
      .in("status", ["submitted", "under_review"])
      .order("created_at", { ascending: true }),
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
      <PageHeader title="Requests" description={(newProjects?.length ?? 0) + pendingChangeRequests.length === 0 ? "Nothing is waiting on a decision. New requests appear here the moment a client sends one." : `${(newProjects?.length ?? 0) + pendingChangeRequests.length} waiting on a decision. The longest-waiting come first.`} />

      <section aria-label="New project requests">
        <SectionHeader title="New project requests" hint={newProjects && newProjects.length > 0 ? `${newProjects.length} waiting, longest first` : undefined} />
        {!newProjects || newProjects.length === 0 ? (
          <EmptyState icon={<ClipboardList className="h-6 w-6" />} title="No new requests" description="Every project request has been picked up. The next one lands here as soon as a client sends it." />
        ) : (
          <ul className="clay clay-stagger divide-y divide-dash-line/60 p-2">
            {newProjects.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3 sm:p-4">
                <div className="min-w-0">
                  <Link href={`/team/projects/${p.id}`} className="text-body font-semibold text-dash-text hover:text-dash-accent hover:underline">{p.title}</Link>
                  <p className="text-caption text-dash-text-2">
                    {(p.organizations as unknown as { name: string } | null)?.name ?? "Client"}, sent {relativeDays(p.created_at)}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-3">
                  {ageDays(p.created_at) >= STALE_DAYS && <StatusBadge label={`Waiting ${ageDays(p.created_at)} days`} tone="warning" />}
                  <StatusBadge label={p.status === "submitted" ? "New" : "In review"} tone="info" />
                  {canManageProjects && <MoveToConsultationButton projectId={p.id} />}
                  <Link href={`/team/projects/${p.id}`} aria-label={`Open ${p.title}`} className="clay clay-press inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-dash-text-2 hover:text-dash-text">
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Reveal><section aria-label="Change requests">
        <SectionHeader title="Change requests" hint={pendingChangeRequests.length > 0 ? `${pendingChangeRequests.length} waiting for a decision` : undefined} />
        {pendingChangeRequests.length === 0 && decidedChangeRequests.length === 0 ? (
          <EmptyState icon={<ClipboardList className="h-6 w-6" />} title="No change requests" description="When a client asks for something to change on a running project, it appears here for you to approve or decline." />
        ) : (
          <ul className="clay divide-y divide-dash-line/60 p-2">
            {[...pendingChangeRequests, ...decidedChangeRequests].map((r) => {
              const project = Array.isArray(r.projects) ? r.projects[0] : r.projects;
              return (
                <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 rounded-2xl p-3 sm:p-4">
                  <div className="min-w-0 flex-1">
                    <p className="text-caption text-dash-text-3">{project?.title ?? "A project"}, asked {relativeDays(r.created_at)}</p>
                    <p className="mt-1 text-body text-dash-text">{r.description}</p>
                  </div>
                  {r.status === "pending" ? <ChangeRequestDecisionButtons requestId={r.id} /> : <StatusBadge label={r.status === "approved" ? "Approved" : r.status === "rejected" ? "Declined" : r.status} tone={CR_STATUS_TONE[r.status] ?? "neutral"} />}
                </li>
              );
            })}
          </ul>
        )}
      </section></Reveal>
    </div>
  );
}
