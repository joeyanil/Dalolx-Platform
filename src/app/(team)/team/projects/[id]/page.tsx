import { notFound } from "next/navigation";
import Link from "next/link";
import { MessageSquare } from "lucide-react";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { SectionHeader } from "@/components/dashboard/ui/SectionHeader";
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
import { ProjectJourney } from "@/components/dashboard/ui/ProjectJourney";
import { ProgressBar } from "@/components/dashboard/ui/ProgressBar";
import { NEXT_ACTION, formatDate, formatMoney, statusLabel, statusTone } from "@/lib/project-status";
import { ResolveDisputeForm } from "@/components/dashboard/DisputeControls";
import { DISPUTE_FIELDS, type DisputeRow } from "@/domain/projects/disputes";

// What the team does next at each stage (the client-facing line says what the client does).
const TEAM_NEXT: Record<string, string> = {
  submitted: "Read the request, then move it to consultation.",
  under_review: "Finish reviewing, then move it to consultation.",
  consultation: "Talk it through with the client, then build the quote.",
  quote_sent: "The quote is with the client. Follow up if it goes quiet.",
  awaiting_approval: "Waiting for the client to accept. Nothing to do yet.",
  approved: "Generate the contract and send it.",
  deposit_pending: "Waiting on the deposit. Verify it as soon as proof arrives.",
  in_progress: "Build, then deliver the next milestone.",
  milestone_review: "The client is reviewing a milestone. Be ready to answer questions.",
  revision_requested: "The client asked for changes. Fix them and deliver again.",
  on_hold: "Paused. Check why, and release it when the blocker clears.",
  disputed: "A founder resolves the dispute. Keep the thread calm and factual.",
  completed: "Done. Ask the client for a testimonial.",
};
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

  const approvedCount = (milestones?.length ?? 0) > 0 ? (milestones ?? []).filter((m) => m.status === "approved").length : null;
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
        back={{ href: "/team/projects", label: "All projects" }}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ChangeRequestForm projectId={project.id} />
            {conversation && (
              <Link
                href={`/team/messages/${conversation.id}`}
                className="clay clay-press inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full px-5 text-body-sm font-semibold text-dash-text"
              >
                <MessageSquare className="h-4 w-4" aria-hidden="true" /> Messages
              </Link>
            )}
          </div>
        }
      />

      <section aria-label="Where this project stands" className="clay p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <StatusBadge label={statusLabel(project.status)} tone={statusTone(project.status)} />
            <p className="mt-2 text-h4 font-bold text-dash-text [text-wrap:balance]">{TEAM_NEXT[project.status] ?? NEXT_ACTION[project.status] ?? ""}</p>
            <p className="text-caption text-dash-text-3">Opened {formatDate(project.created_at)}</p>
          </div>
          {approvedCount !== null && <p className="text-body-sm tabular-nums text-dash-text-2">{approvedCount} of {milestones?.length} milestones approved</p>}
        </div>
        <ProjectJourney status={project.status} className="mt-5" />
        {approvedCount !== null && <ProgressBar className="mt-5" size="sm" value={(approvedCount / (milestones?.length ?? 1)) * 100} label="Milestones approved" />}
        {canManageProjects && (
          <div className="mt-5 border-t border-dash-line/60 pt-4">
            <ProjectHoldControl projectId={project.id} status={project.status} waitingOn={(project as { waiting_on?: string | null }).waiting_on ?? null} />
          </div>
        )}
      </section>

      <nav aria-label="On this page" className="clay-well -mt-2 flex flex-wrap gap-1 p-1.5">
        {[
          ...(canManageQuotes ? [["quote", "Quote"]] : []),
          ...(canManageProjects ? [["team", "Team"]] : []),
          ["timeline", "Timeline"], ["tasks", "Tasks"], ["milestones", "Milestones"],
          ...(changeRequests && changeRequests.length > 0 ? [["changes", "Changes"]] : []),
        ].map(([sid, label]) => (
          <a key={sid} href={`#${sid}`} className="inline-flex min-h-[44px] cursor-pointer items-center rounded-full px-4 text-body-sm font-semibold text-dash-text-2 transition-colors hover:text-dash-text">{label}</a>
        ))}
      </nav>

      <DisputePanel
        audience="team"
        disputes={(disputes ?? []) as DisputeRow[]}
        openAction={(d) =>
          isFounderOrOwner === true ? (
            <ResolveDisputeForm disputeId={d.id} hasMilestone={d.milestone_id !== null} />
          ) : (
            <p className="text-caption text-dash-text-2">Only a founder or the owner can resolve a dispute.</p>
          )
        }
      />

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-8">
          {canManageQuotes && (
            <Card id="quote" className="scroll-mt-24">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-h4 font-semibold text-dash-text">Quote</h2>
                {!quoteAccepted && <QuoteBuilderForm projectId={project.id} />}
              </div>
              {activeQuote && latestVersion ? (
                <div className="mt-3 flex items-center justify-between">
                  <div>
                    <p className="text-h3 font-semibold text-dash-text">
                      {formatMoney(Number(latestVersion.total), latestVersion.currency)}
                    </p>
                    <p className="text-body-sm text-dash-text-2">Version {latestVersion.version_number}, {latestVersion.deposit_percent}% deposit</p>
                  </div>
                  <StatusBadge label={activeQuote.status} tone={activeQuote.status === "accepted" ? "success" : "warning"} />
                </div>
              ) : (
                <p className="mt-2 text-body-sm text-dash-text-3">No quote yet. Once the scope is clear, build one and the client sees it straight away.</p>
              )}

              {canGenerateContract && (
                <div className="mt-4 flex justify-end">
                  <ContractGenerateAction projectId={project.id} />
                </div>
              )}
              {latestContractVersion && (
                <p className="mt-2 text-right text-caption text-dash-text-3">
                  Contract v{latestContractVersion.version_number}: {latestContractVersion.state.replace(/_/g, " ")}
                </p>
              )}
            </Card>
          )}
          <div id="milestones" className="scroll-mt-24">
            <SectionHeader title="Milestones" hint={approvedCount !== null ? `${approvedCount} of ${milestones?.length} approved` : undefined} />
            {!milestones || milestones.length === 0 ? (
              <div>
                <EmptyState title="No milestones yet" description="Milestones are created once the quote is accepted and the contract is in place." />
              </div>
            ) : (
              <div className="clay divide-y divide-dash-line/60">
                {milestones.map((m) => {
                  const deliverables = (m.milestone_deliverables as unknown as Array<{ file_id: string | null; description: string | null }> | null) ?? [];
                  return (
                    <div key={m.id} className="flex flex-col gap-3 px-4 py-4 sm:px-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-body font-medium text-dash-text">{m.sequence}. {m.title}</p>
                          <p className="text-caption text-dash-text-3">{formatMoney(Number(m.amount), latestVersion?.currency ?? "USD")}</p>
                        </div>
                        <StatusBadge label={statusLabel(m.status)} tone={MILESTONE_TONE[m.status] ?? "neutral"} />
                      </div>

                      {deliverables.length > 0 && (
                        <div className="flex flex-col gap-1.5 rounded-2xl bg-dash-soft px-3 py-2">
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
          {taskUser && (
            <div id="tasks" className="scroll-mt-24"><ProjectTasksCard projectId={project.id as string} tasks={projectTasks} today={todayIso()} userId={taskUser.id} canManage={canManageTaskBoard} members={taskMembers} /></div>
          )}
          {changeRequests && changeRequests.length > 0 && (
            <div id="changes" className="scroll-mt-24">
              <SectionHeader title="Change requests" />
              <div className="clay divide-y divide-dash-line/60">
                {changeRequests.map((cr) => (
                  <div key={cr.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
                    <div>
                      <p className="text-body text-dash-text">{cr.description}</p>
                      <p className="text-caption text-dash-text-3">{formatDate(cr.created_at)}</p>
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
        <div className="flex min-w-0 flex-col gap-8">
          {canManageProjects && (
            <Card id="team" className="scroll-mt-24">
              <h2 className="mb-3 text-h4 font-semibold text-dash-text">Team</h2>
              <div className="flex flex-col gap-2">
                {(assignedMembers ?? []).map((m) => {
                  const profile = Array.isArray(m.profiles) ? m.profiles[0] : m.profiles;
                  return (
                    <div key={m.user_id as string} className="flex items-center justify-between text-body-sm">
                      <span className="text-dash-text">{profile?.display_name || profile?.full_name || "Unnamed"}</span>
                      <StatusBadge label={m.role_on_project as string} tone="neutral" />
                    </div>
                  );
                })}
                {(assignedMembers ?? []).length === 0 && <p className="text-body-sm text-dash-text-3">No one is assigned yet. Add someone below so the client knows who is on it.</p>}
              </div>
              {assignCandidates.length > 0 && (
                <div className="mt-4 border-t border-dash-line pt-4">
                  <AssignMemberForm projectId={project.id} candidates={assignCandidates} />
                </div>
              )}
            </Card>
          )}
          <div id="timeline" className="scroll-mt-24"><ProjectTimeline events={timelineEvents} audience="team" /></div>
        </div>
      </div>
    </div>
  );
}
