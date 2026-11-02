import { notFound } from "next/navigation";
import Link from "next/link";
import { MessageSquare } from "lucide-react";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { Card } from "@/components/foundations/Card";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { EmptyState } from "@/components/foundations/EmptyState";
import { QuoteBuilderForm } from "@/components/dashboard/QuoteBuilderForm";
import { ContractGenerateAction } from "@/components/dashboard/ContractGenerateAction";
import { MilestoneDeliverForm } from "@/components/dashboard/MilestoneDeliverForm";
import { ChangeRequestForm } from "@/components/dashboard/ChangeRequestForm";
import { ChangeRequestDecisionButtons } from "@/components/dashboard/ChangeRequestDecisionButtons";
import { ProjectHoldControl } from "@/components/dashboard/ProjectHoldControl";
import { AssignMemberForm } from "@/components/dashboard/AssignMemberForm";
import { DownloadFileButton } from "@/components/dashboard/DownloadFileButton";
import { DisputePanel } from "@/components/dashboard/DisputePanel";
import { ProjectTasksCard } from "@/components/dashboard/ProjectTasksCard";
import { ProjectTimeline } from "@/components/dashboard/ProjectTimeline";
import { loadTeamTimeline } from "@/server/projects/timeline";
import { todayIso, isTaskStatus, type BoardTask } from "@/domain/tasks/board";
import { listTeamMembers, canManageTasks } from "@/server/tasks/guard";
import { ResolveDisputeForm } from "@/components/dashboard/DisputeControls";
import { DISPUTE_FIELDS, type DisputeRow } from "@/domain/projects/disputes";

const MILESTONE_TONE: Record<string, "neutral" | "success" | "warning" | "error" | "info"> = {
  pending: "neutral",
  in_progress: "info",
  delivered: "warning",
  approved: "success",
  revision_requested: "warning",
  disputed: "error",
};

const CHANGE_REQUEST_TONE: Record<string, "neutral" | "success" | "warning" | "error" | "info"> = {
  pending: "warning",
  approved: "success",
  rejected: "error",
};

export default async function TeamProjectDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();

  const [
    { data: project },
    { data: quotes, error: quotesError },
    { data: milestones, error: milestonesError },
    { data: conversation },
    { data: contracts, error: contractsError },
    { data: changeRequests, error: changeRequestsError },
    { data: assignedMembers, error: membersError },
    { data: canManageQuotes },
    { data: canManageMilestones },
    { data: canManageProjects },
    { data: isFounderOrOwner },
    { data: disputes, error: disputesError },
  ] = await Promise.all([
    supabase.from("projects").select("id, title, status, waiting_on, created_at, organization_id, organizations(name)").eq("id", id).maybeSingle(),
    supabase
      .from("quotes")
      .select("id, status, quote_versions(id, version_number, total, currency, deposit_percent, sent_at, accepted_at)")
      .eq("project_id", id)
      .order("created_at", { ascending: false }),
    supabase
      .from("milestones")
      .select("id, title, amount, sequence, status, delivered_at, milestone_deliverables(file_id, description)")
      .eq("project_id", id)
      .order("sequence"),
    supabase.from("conversations").select("id").eq("project_id", id).eq("type", "project").maybeSingle(),
    supabase
      .from("contracts")
      .select("id, status, contract_versions(id, version_number, state)")
      .eq("project_id", id)
      .maybeSingle(),
    supabase.from("change_requests").select("id, description, status, created_at").eq("project_id", id).order("created_at", { ascending: false }),
    supabase.from("project_members").select("user_id, role_on_project, profiles(full_name, display_name)").eq("project_id", id),
    supabase.rpc("fn_has_permission", { p_key: "manage_quotes_contracts" }),
    supabase.rpc("fn_has_permission", { p_key: "manage_milestones" }),
    supabase.rpc("fn_has_permission", { p_key: "manage_projects" }),
    supabase.rpc("fn_is_founder_or_owner"),
    supabase.from("disputes").select(DISPUTE_FIELDS).eq("project_id", id).order("created_at", { ascending: false }),
  ]);

  if (!project) notFound();
  if (quotesError || milestonesError || contractsError || changeRequestsError || membersError || disputesError) {
    throw new Error("Could not load this project's details.");
  }
  const org = project.organizations as unknown as { name: string } | null;

  const activeQuote = quotes?.[0];
  const latestVersion = activeQuote?.quote_versions?.slice().sort((a, b) => b.version_number - a.version_number)?.[0];
  const quoteAccepted = activeQuote?.status === "accepted";

  const contractVersions = (contracts?.contract_versions as unknown as Array<{ id: string; version_number: number; state: string }> | undefined) ?? [];
  const latestContractVersion = contractVersions.slice().sort((a, b) => b.version_number - a.version_number)[0];
  const contractAccepted = latestContractVersion?.state === "accepted";
  const canGenerateContract = quoteAccepted && !contractAccepted && latestContractVersion?.state !== "sent";

  const timelineEvents = await loadTeamTimeline(supabase, id, (milestones ?? []).map((m) => ({ title: m.title as string, delivered_at: (m.delivered_at as string | null) ?? null })));

  // Internal tasks for this project (team pages only — clients never query project_tasks).
  const [{ data: { user: taskUser } }, { data: taskRows }, canManageTaskBoard, taskMembers] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("project_tasks").select("id, title, status, due_date, assignee_id, project_id").eq("project_id", id),
    canManageTasks(supabase),
    listTeamMembers(createAdminClient()),
  ]);
  const taskNames = new Map(taskMembers.map((m) => [m.userId, m.name]));
  const projectTasks: BoardTask[] = (taskRows ?? []).filter((r) => isTaskStatus(r.status)).map((r) => ({
    id: r.id as string, title: r.title as string, status: r.status as BoardTask["status"],
    dueDate: (r.due_date as string | null) ?? null, assigneeId: (r.assignee_id as string | null) ?? null,
    assigneeName: r.assignee_id ? (taskNames.get(r.assignee_id as string) ?? "Unnamed") : null,
    projectId: id, projectTitle: project.title as string,
  }));

  let assignCandidates: { userId: string; name: string }[] = [];
  if (canManageProjects) {
    const admin = createAdminClient();
    const assignedIds = new Set((assignedMembers ?? []).map((m) => m.user_id as string));
    const { data: memberships } = await admin.from("user_roles").select("user_id, roles(key), profiles(full_name, display_name)");
    const seen = new Set<string>();
    assignCandidates = (memberships ?? [])
      .filter((m) => {
        const role = Array.isArray(m.roles) ? m.roles[0] : m.roles;
        return role?.key && role.key !== "client" && !assignedIds.has(m.user_id as string);
      })
      .filter((m) => (seen.has(m.user_id as string) ? false : (seen.add(m.user_id as string), true)))
      .map((m) => {
        const profile = Array.isArray(m.profiles) ? m.profiles[0] : m.profiles;
        return { userId: m.user_id as string, name: profile?.display_name || profile?.full_name || "Unnamed" };
      });
  }

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={project.title}
        description={org?.name ?? undefined}
        actions={
          <div className="flex items-center gap-2">
            <ChangeRequestForm projectId={project.id} />
            {conversation && (
              <Link
                href={`/team/messages/${conversation.id}`}
                className="inline-flex h-9 items-center gap-2 rounded-md border border-border-strong px-3 text-body-sm font-medium text-text-primary hover:bg-background dark:border-border-strong-dark dark:text-text-primary-dark dark:hover:bg-surface-dark-raised"
              >
                <MessageSquare className="h-4 w-4" aria-hidden="true" /> Messages
              </Link>
            )}
          </div>
        }
      />

      <Card>
        <div className="flex items-center justify-between">
          <h2 className="text-h4 font-medium text-text-primary dark:text-text-primary-dark">Status</h2>
          <StatusBadge label={project.status.replace(/_/g, " ")} tone="info" />
        </div>
        {canManageProjects && (
          <div className="mt-3">
            <ProjectHoldControl projectId={project.id} status={project.status} waitingOn={(project as { waiting_on?: string | null }).waiting_on ?? null} />
          </div>
        )}
      </Card>

      <DisputePanel
        audience="team"
        disputes={(disputes ?? []) as DisputeRow[]}
        openAction={(d) =>
          isFounderOrOwner === true ? (
            <ResolveDisputeForm disputeId={d.id} hasMilestone={d.milestone_id !== null} />
          ) : (
            <p className="text-caption text-text-secondary dark:text-text-secondary-dark">Only a founder or the owner can resolve a dispute.</p>
          )
        }
      />

      {canManageQuotes && (
        <Card>
          <div className="flex items-center justify-between">
            <h2 className="text-h4 font-medium text-text-primary dark:text-text-primary-dark">Quote</h2>
            {!quoteAccepted && <QuoteBuilderForm projectId={project.id} />}
          </div>
          {activeQuote && latestVersion ? (
            <div className="mt-3 flex items-center justify-between">
              <div>
                <p className="text-h3 font-semibold text-text-primary dark:text-text-primary-dark">
                  {Number(latestVersion.total).toLocaleString(undefined, { style: "currency", currency: latestVersion.currency })}
                </p>
                <p className="text-body-sm text-text-secondary dark:text-text-secondary-dark">v{latestVersion.version_number} · {latestVersion.deposit_percent}% deposit</p>
              </div>
              <StatusBadge label={activeQuote.status} tone={activeQuote.status === "accepted" ? "success" : "warning"} />
            </div>
          ) : (
            <p className="mt-2 text-body-sm text-text-tertiary">No quote yet.</p>
          )}

          {canGenerateContract && (
            <div className="mt-4 flex justify-end">
              <ContractGenerateAction projectId={project.id} />
            </div>
          )}
          {latestContractVersion && (
            <p className="mt-2 text-right text-caption text-text-tertiary">
              Contract v{latestContractVersion.version_number}: {latestContractVersion.state.replace(/_/g, " ")}
            </p>
          )}
        </Card>
      )}

      {canManageProjects && (
        <Card>
          <h2 className="mb-3 text-h4 font-medium text-text-primary dark:text-text-primary-dark">Team</h2>
          <div className="flex flex-col gap-2">
            {(assignedMembers ?? []).map((m) => {
              const profile = Array.isArray(m.profiles) ? m.profiles[0] : m.profiles;
              return (
                <div key={m.user_id as string} className="flex items-center justify-between text-body-sm">
                  <span className="text-text-primary dark:text-text-primary-dark">{profile?.display_name || profile?.full_name || "Unnamed"}</span>
                  <StatusBadge label={m.role_on_project as string} tone="neutral" />
                </div>
              );
            })}
            {(assignedMembers ?? []).length === 0 && <p className="text-body-sm text-text-tertiary">No one assigned yet.</p>}
          </div>
          {assignCandidates.length > 0 && (
            <div className="mt-4 border-t border-border-subtle pt-4 dark:border-border-subtle-dark">
              <AssignMemberForm projectId={project.id} candidates={assignCandidates} />
            </div>
          )}
        </Card>
      )}

      <ProjectTimeline events={timelineEvents} audience="team" />

      {taskUser && (
        <ProjectTasksCard projectId={project.id as string} tasks={projectTasks} today={todayIso()} userId={taskUser.id} canManage={canManageTaskBoard} members={taskMembers} />
      )}

      <div>
        <h2 className="text-h4 font-medium text-text-primary dark:text-text-primary-dark">Milestones</h2>
        {!milestones || milestones.length === 0 ? (
          <div className="mt-4">
            <EmptyState title="No milestones yet" description="Milestones appear once a quote is accepted and a contract is in place." />
          </div>
        ) : (
          <div className="mt-4 divide-y divide-border-subtle border-t border-border-subtle dark:divide-border-subtle-dark dark:border-border-subtle-dark">
            {milestones.map((m) => {
              const deliverables = (m.milestone_deliverables as unknown as Array<{ file_id: string | null; description: string | null }> | null) ?? [];
              return (
                <div key={m.id} className="flex flex-col gap-3 py-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-body font-medium text-text-primary dark:text-text-primary-dark">{m.sequence}. {m.title}</p>
                      <p className="text-caption text-text-tertiary">{Number(m.amount).toLocaleString(undefined, { style: "currency", currency: "USD" })}</p>
                    </div>
                    <StatusBadge label={m.status.replace(/_/g, " ")} tone={MILESTONE_TONE[m.status] ?? "neutral"} />
                  </div>

                  {deliverables.length > 0 && (
                    <div className="flex flex-col gap-1.5 rounded-md bg-background px-3 py-2 dark:bg-surface-dark-raised">
                      {deliverables.map((d, i) => (
                        <div key={i}>{d.file_id && <DownloadFileButton fileId={d.file_id} label={d.description || `Deliverable ${i + 1}`} />}</div>
                      ))}
                    </div>
                  )}

                  {canManageMilestones && (m.status === "pending" || m.status === "in_progress" || m.status === "revision_requested") && (
                    <MilestoneDeliverForm milestoneId={m.id} />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {changeRequests && changeRequests.length > 0 && (
        <div>
          <h2 className="text-h4 font-medium text-text-primary dark:text-text-primary-dark">Change requests</h2>
          <div className="mt-4 divide-y divide-border-subtle border-t border-border-subtle dark:divide-border-subtle-dark dark:border-border-subtle-dark">
            {changeRequests.map((cr) => (
              <div key={cr.id} className="flex items-center justify-between gap-4 py-4">
                <div>
                  <p className="text-body text-text-primary dark:text-text-primary-dark">{cr.description}</p>
                  <p className="text-caption text-text-tertiary">{new Date(cr.created_at).toLocaleDateString()}</p>
                </div>
                {cr.status === "pending" && canManageProjects ? (
                  <ChangeRequestDecisionButtons requestId={cr.id} />
                ) : (
                  <StatusBadge label={cr.status} tone={CHANGE_REQUEST_TONE[cr.status] ?? "neutral"} />
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
