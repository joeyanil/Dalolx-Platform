import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { emitNotificationEvent } from "./events";
import { waitingParty, WAITING_ON_LABEL, type HoldRung, type WaitingOn } from "@/domain/projects/hold-ladder";

async function getOrganizationMemberIds(admin: SupabaseClient, organizationId: string): Promise<string[]> {
  const { data } = await admin.from("organization_members").select("user_id").eq("organization_id", organizationId);
  return (data ?? []).map((m) => m.user_id as string);
}

async function getProjectTeamMemberIds(admin: SupabaseClient, projectId: string): Promise<string[]> {
  const { data } = await admin.from("project_members").select("user_id").eq("project_id", projectId);
  return (data ?? []).map((m) => m.user_id as string);
}

async function getProjectOrgMemberIds(admin: SupabaseClient, projectId: string): Promise<string[]> {
  const { data: project } = await admin.from("projects").select("organization_id").eq("id", projectId).maybeSingle();
  if (!project) return [];
  return getOrganizationMemberIds(admin, project.organization_id as string);
}

// Permission-scoped recipients for org-wide (not project-scoped) team
// events — payments are scoped to an organization, never a project
// (blueprint §13 finding #7, see the comment above notifyPaymentVerified),
// so "which team members care" can't be derived from project_members at
// all here. Two queries rather than one nested embed: supabase-js's embed
// syntax for a 3-level join (user_roles -> roles -> role_permissions ->
// permissions) is fragile to get right without a live schema to test
// against; resolving role_id -> user_id separately is slower but always
// correct. The current owner is unioned in separately since owner
// authority is deliberately NOT an RBAC role (Invariant 1) — an owner with
// no matching role_permissions row must still be notified.
async function getUsersWithPermissionIds(admin: SupabaseClient, permissionKey: string): Promise<string[]> {
  const [{ data: permission }, { data: owners }] = await Promise.all([
    admin.from("permissions").select("id").eq("key", permissionKey).maybeSingle(),
    admin.from("system_owners").select("user_id"),
  ]);
  const ownerIds = (owners ?? []).map((o) => o.user_id as string);
  if (!permission) return [...new Set(ownerIds)];

  const { data: roleLinks } = await admin.from("role_permissions").select("role_id").eq("permission_id", permission.id);
  const roleIds = (roleLinks ?? []).map((r) => r.role_id as string);
  if (roleIds.length === 0) return [...new Set(ownerIds)];

  const { data: userLinks } = await admin.from("user_roles").select("user_id").in("role_id", roleIds);
  return [...new Set([...(userLinks ?? []).map((u) => u.user_id as string), ...ownerIds])];
}

// Literal "all founders" (03_API_CONTRACTS.md §12's ownership-transfer row),
// distinct from getUsersWithPermissionIds: that helper answers "who holds
// this permission" (founder + whichever roles were granted it, plus the
// owner unioned in since owner authority sits outside RBAC per Invariant 1).
// Ownership transfer is the one event the contract scopes to the `founder`
// role by name, not a permission — a future admin/PM granted manage_projects
// should NOT be pulled into this list, so this deliberately does not reuse
// that helper or union in system_owners.
async function getFounderIds(admin: SupabaseClient): Promise<string[]> {
  const { data } = await admin.from("user_roles").select("user_id, roles!inner(key)").eq("roles.key", "founder");
  return [...new Set((data ?? []).map((r) => r.user_id as string))];
}

// ---------------------------------------------------------------------------
// Payments (payments.organization_id, not project_id — deliberate, blueprint
// §13 finding #7: one payment can span multiple invoices/projects for the
// same org, so the client-facing recipients are the whole org, same
// boundary every other client-facing surface in this app already uses).
// ---------------------------------------------------------------------------
export async function notifyPaymentVerified(admin: SupabaseClient, paymentId: string) {
  const { data: payment } = await admin.from("payments").select("organization_id, amount, currency").eq("id", paymentId).maybeSingle();
  if (!payment) return;
  const recipients = await getOrganizationMemberIds(admin, payment.organization_id as string);
  await emitNotificationEvent(admin, {
    eventType: "payment.verified",
    entityType: "payments",
    entityId: paymentId,
    priority: "important",
    title: "Payment verified",
    body: `Your payment of ${payment.amount} ${payment.currency} has been verified.`,
    link: "/dashboard/payments",
    recipientUserIds: recipients,
  });
}

export async function notifyPaymentRejected(admin: SupabaseClient, paymentId: string, reason: string) {
  const { data: payment } = await admin.from("payments").select("organization_id, amount, currency").eq("id", paymentId).maybeSingle();
  if (!payment) return;
  const recipients = await getOrganizationMemberIds(admin, payment.organization_id as string);
  await emitNotificationEvent(admin, {
    eventType: "payment.rejected",
    entityType: "payments",
    entityId: paymentId,
    // Critical (06 §10): a rejected payment needs the client's attention
    // regardless of their notification preferences.
    priority: "critical",
    title: "Payment could not be verified",
    body: reason,
    link: "/dashboard/payments",
    recipientUserIds: recipients,
  });
}

// Master Spec §12.2 lists "New payment proof" under the Important tier for
// the team side — this is the one payment domain event with no prior
// notify* function at all (verified/rejected both existed; submission,
// the thing that actually puts a payment in the team's queue, never fired
// anything). Recipients are whoever holds verify_payments, not "the whole
// team" — a payment queue notification going to an engineer with no
// verification permission would just be noise they can't act on.
export async function notifyPaymentSubmitted(admin: SupabaseClient, paymentId: string) {
  const { data: payment } = await admin.from("payments").select("amount, currency, organizations(name)").eq("id", paymentId).maybeSingle();
  if (!payment) return;
  const org = payment.organizations as unknown as { name: string } | null;
  const recipients = await getUsersWithPermissionIds(admin, "verify_payments");
  await emitNotificationEvent(admin, {
    eventType: "payment.submitted",
    entityType: "payments",
    entityId: paymentId,
    priority: "important",
    title: "New payment to verify",
    body: `${org?.name ?? "A client"} submitted ${payment.amount} ${payment.currency} for verification.`,
    link: "/team/payments",
    recipientUserIds: recipients,
  });
}

// ---------------------------------------------------------------------------
// Milestones
// ---------------------------------------------------------------------------
export async function notifyMilestoneDelivered(admin: SupabaseClient, milestoneId: string) {
  const { data: milestone } = await admin.from("milestones").select("project_id, title").eq("id", milestoneId).maybeSingle();
  if (!milestone) return;
  const recipients = await getProjectOrgMemberIds(admin, milestone.project_id as string);
  await emitNotificationEvent(admin, {
    eventType: "milestone.delivered",
    entityType: "milestones",
    entityId: milestoneId,
    priority: "important",
    title: "A milestone is ready for your review",
    body: `"${milestone.title}" has been delivered and is awaiting your approval.`,
    link: `/dashboard/projects/${milestone.project_id}/milestones`,
    recipientUserIds: recipients,
  });
}

export async function notifyMilestoneApproved(admin: SupabaseClient, milestoneId: string) {
  const { data: milestone } = await admin.from("milestones").select("project_id, title").eq("id", milestoneId).maybeSingle();
  if (!milestone) return;
  const recipients = await getProjectTeamMemberIds(admin, milestone.project_id as string);
  await emitNotificationEvent(admin, {
    eventType: "milestone.approved",
    entityType: "milestones",
    entityId: milestoneId,
    priority: "normal",
    title: "A milestone was approved",
    body: `"${milestone.title}" was approved by the client.`,
    link: `/team/projects/${milestone.project_id}`,
    recipientUserIds: recipients,
  });
}

// Doubles as this platform's "dispute opened" domain event (blueprint Phase
// 7 DoD) — milestones/[id]/dispute is the one place a dispute actually
// originates today; a standalone disputes-creation surface, if one is added
// later, should call this same function rather than a parallel one.
//
// Recipients: 03_API_CONTRACTS.md §7 says "Critical notification to
// founders" — the people who can actually act on it, i.e. resolve it via
// POST /api/disputes/:id/resolve, which is gated on manage_projects (see
// that route). Previously this used getProjectTeamMemberIds (the whole
// assigned project team, engineers/designers included), which is the wrong
// audience for the exact reason notifyPaymentSubmitted's own comment already
// states for a structurally identical case: someone with no authority to
// act on the thing being notified about just gets noise, not something
// useful. Fixed to match the permission the resolving route itself checks,
// not the broader "everyone on this project" set.
export async function notifyDisputeOpened(admin: SupabaseClient, milestoneId: string, comment: string | null) {
  const { data: milestone } = await admin.from("milestones").select("project_id, title").eq("id", milestoneId).maybeSingle();
  if (!milestone) return;
  const recipients = await getUsersWithPermissionIds(admin, "manage_projects");
  await emitNotificationEvent(admin, {
    eventType: "dispute.opened",
    entityType: "milestones",
    entityId: milestoneId,
    priority: "critical",
    title: "A milestone was disputed",
    body: comment ? `"${milestone.title}": ${comment}` : `"${milestone.title}" was disputed by the client.`,
    link: `/team/projects/${milestone.project_id}`,
    recipientUserIds: recipients,
  });
}

// ---------------------------------------------------------------------------
// Quotes / contracts
// ---------------------------------------------------------------------------
export async function notifyQuoteSent(admin: SupabaseClient, quoteVersionId: string) {
  const { data: version } = await admin.from("quote_versions").select("quote_id").eq("id", quoteVersionId).maybeSingle();
  if (!version) return;
  const { data: quote } = await admin.from("quotes").select("project_id").eq("id", version.quote_id as string).maybeSingle();
  if (!quote) return;
  const recipients = await getProjectOrgMemberIds(admin, quote.project_id as string);
  await emitNotificationEvent(admin, {
    eventType: "quote.sent",
    entityType: "quote_versions",
    entityId: quoteVersionId,
    priority: "important",
    title: "You have a new quote to review",
    link: `/dashboard/projects/${quote.project_id}`,
    recipientUserIds: recipients,
  });
}

export async function notifyContractSent(admin: SupabaseClient, contractVersionId: string) {
  const { data: version } = await admin.from("contract_versions").select("contract_id").eq("id", contractVersionId).maybeSingle();
  if (!version) return;
  const { data: contract } = await admin.from("contracts").select("project_id").eq("id", version.contract_id as string).maybeSingle();
  if (!contract) return;
  const recipients = await getProjectOrgMemberIds(admin, contract.project_id as string);
  await emitNotificationEvent(admin, {
    eventType: "contract.sent",
    entityType: "contract_versions",
    entityId: contractVersionId,
    priority: "important",
    title: "You have a contract to review",
    link: `/dashboard/projects/${contract.project_id}`,
    recipientUserIds: recipients,
  });
}

export async function notifyContractAccepted(admin: SupabaseClient, contractVersionId: string) {
  const { data: version } = await admin.from("contract_versions").select("contract_id").eq("id", contractVersionId).maybeSingle();
  if (!version) return;
  const { data: contract } = await admin.from("contracts").select("project_id").eq("id", version.contract_id as string).maybeSingle();
  if (!contract) return;
  const recipients = await getProjectTeamMemberIds(admin, contract.project_id as string);
  await emitNotificationEvent(admin, {
    eventType: "contract.accepted",
    entityType: "contract_versions",
    entityId: contractVersionId,
    priority: "important",
    title: "A contract was accepted",
    link: `/team/projects/${contract.project_id}`,
    recipientUserIds: recipients,
  });
}

// ---------------------------------------------------------------------------
// Messaging — recipients mirror fn_is_conversation_participant's own
// definition (0024/0025) rather than assuming conversation_members is
// populated: project conversations only get a conversation_members row
// lazily (0023 §comment), so deriving recipients from project_members +
// organization_members is the only way this works for a project thread's
// very first message.
// ---------------------------------------------------------------------------
export async function notifyNewMessage(admin: SupabaseClient, conversationId: string, senderId: string, messageBody: string) {
  const { data: conversation } = await admin.from("conversations").select("type, project_id").eq("id", conversationId).maybeSingle();
  if (!conversation) return;

  const bodyPreview = messageBody.slice(0, 140);
  const base = {
    eventType: "message.new",
    entityType: "conversations",
    entityId: conversationId,
    priority: "normal" as const,
    title: "New message",
    body: bodyPreview,
  };

  if (conversation.type === "direct") {
    // Post-2025-09-12 DM eligibility (0025): a direct conversation is
    // always exactly one project-assigned (team) member + one org (client)
    // member, so membership rows alone tell us which link each side wants
    // — no separate role lookup needed.
    const { data: members } = await admin
      .from("conversation_members")
      .select("user_id")
      .eq("conversation_id", conversationId)
      .is("left_at", null);
    const otherMemberIds = (members ?? []).map((m) => m.user_id as string).filter((id) => id !== senderId);
    if (otherMemberIds.length === 0) return;
    const teamIds = (await Promise.all(otherMemberIds.map(async (id) => {
      const { data } = await admin.from("project_members").select("user_id").eq("user_id", id).limit(1).maybeSingle();
      return data ? id : null;
    }))).filter((id): id is string => id !== null);
    const clientIds = otherMemberIds.filter((id) => !teamIds.includes(id));

    await Promise.all([
      teamIds.length ? emitNotificationEvent(admin, { ...base, link: `/team/messages/${conversationId}`, recipientUserIds: teamIds }) : Promise.resolve(),
      clientIds.length ? emitNotificationEvent(admin, { ...base, link: `/dashboard/messages/${conversationId}`, recipientUserIds: clientIds }) : Promise.resolve(),
    ]);
    return;
  }

  const [team, org] = await Promise.all([
    getProjectTeamMemberIds(admin, conversation.project_id as string),
    getProjectOrgMemberIds(admin, conversation.project_id as string),
  ]);
  const teamRecipients = team.filter((id) => id !== senderId);
  const clientRecipients = org.filter((id) => id !== senderId);

  await Promise.all([
    teamRecipients.length ? emitNotificationEvent(admin, { ...base, link: `/team/messages/${conversationId}`, recipientUserIds: teamRecipients }) : Promise.resolve(),
    clientRecipients.length ? emitNotificationEvent(admin, { ...base, link: `/dashboard/messages/${conversationId}`, recipientUserIds: clientRecipients }) : Promise.resolve(),
  ]);
}

// ---------------------------------------------------------------------------
// Projects — 03_API_CONTRACTS.md §3. Recipients for submission/assignment
// mirror the manage_projects permission the relevant routes themselves gate
// on (projects/[id]/consultation, projects/[id]/assign), same reasoning as
// notifyPaymentSubmitted/notifyDisputeOpened: notify whoever can act, not
// "the whole team."
// ---------------------------------------------------------------------------
export async function notifyProjectSubmitted(admin: SupabaseClient, projectId: string) {
  const { data: project } = await admin.from("projects").select("title").eq("id", projectId).maybeSingle();
  if (!project) return;
  const recipients = await getUsersWithPermissionIds(admin, "manage_projects");
  await emitNotificationEvent(admin, {
    eventType: "project.submitted",
    entityType: "projects",
    entityId: projectId,
    priority: "important",
    title: "New project request",
    body: `"${project.title}" was submitted and is awaiting review.`,
    link: `/team/projects/${projectId}`,
    recipientUserIds: recipients,
  });
}

export async function notifyProjectConsultationScheduled(admin: SupabaseClient, projectId: string) {
  const { data: project } = await admin.from("projects").select("title").eq("id", projectId).maybeSingle();
  if (!project) return;
  const recipients = await getProjectOrgMemberIds(admin, projectId);
  await emitNotificationEvent(admin, {
    eventType: "project.consultation_scheduled",
    entityType: "projects",
    entityId: projectId,
    priority: "important",
    title: "Your project has moved to consultation",
    body: `"${project.title}" is now in the consultation stage.`,
    link: `/dashboard/projects/${projectId}`,
    recipientUserIds: recipients,
  });
}

// Single, named recipient (the assignee) — not project_members as a whole,
// unlike most functions above. 03_API_CONTRACTS.md §3 names this
// specifically as "notification to assignee," singular.
export async function notifyProjectMemberAssigned(admin: SupabaseClient, projectId: string, assigneeUserId: string) {
  const { data: project } = await admin.from("projects").select("title").eq("id", projectId).maybeSingle();
  if (!project) return;
  await emitNotificationEvent(admin, {
    eventType: "project.member_assigned",
    entityType: "projects",
    entityId: projectId,
    priority: "normal",
    title: "You've been assigned to a project",
    body: `You were assigned to "${project.title}".`,
    link: `/team/projects/${projectId}`,
    recipientUserIds: [assigneeUserId],
  });
}

// ---------------------------------------------------------------------------
// Change requests — 03_API_CONTRACTS.md §3.
// ---------------------------------------------------------------------------
export async function notifyChangeRequestSubmitted(admin: SupabaseClient, changeRequestId: string) {
  const { data: cr } = await admin.from("change_requests").select("description").eq("id", changeRequestId).maybeSingle();
  if (!cr) return;
  const recipients = await getUsersWithPermissionIds(admin, "manage_projects");
  await emitNotificationEvent(admin, {
    eventType: "change_request.submitted",
    entityType: "change_requests",
    entityId: changeRequestId,
    priority: "important",
    title: "New change request",
    body: (cr.description as string).slice(0, 140),
    link: "/team/requests",
    recipientUserIds: recipients,
  });
}

// "notification to client+assignee" (03_API_CONTRACTS.md §3): change_requests
// has no dedicated assignee column (02_DATABASE_SPEC.md §7) — the two real
// stakeholders are the client org on that project, and whoever originally
// filed the request if that was a team member (requested_by can be either,
// per the creation route's own "client or team" authz). Split into two
// emitNotificationEvent calls with different links, same shape
// notifyNewMessage already uses for its team-vs-client split, rather than
// sending everyone the client-side link.
export async function notifyChangeRequestDecided(admin: SupabaseClient, changeRequestId: string, decision: "approved" | "rejected") {
  const { data: cr } = await admin.from("change_requests").select("project_id, requested_by").eq("id", changeRequestId).maybeSingle();
  if (!cr) return;
  const projectId = cr.project_id as string;
  const requester = cr.requested_by as string;

  const [clientRecipients, requesterMembership] = await Promise.all([
    getProjectOrgMemberIds(admin, projectId),
    admin.from("project_members").select("user_id").eq("project_id", projectId).eq("user_id", requester).limit(1).maybeSingle(),
  ]);
  const teamRecipients = requesterMembership.data ? [requester] : [];

  const title = decision === "approved" ? "A change request was approved" : "A change request was declined";
  const base = { eventType: "change_request.decided", entityType: "change_requests", entityId: changeRequestId, priority: "important" as const, title };

  await Promise.all([
    clientRecipients.length ? emitNotificationEvent(admin, { ...base, link: `/dashboard/projects/${projectId}`, recipientUserIds: [...new Set(clientRecipients)] }) : Promise.resolve(),
    teamRecipients.length ? emitNotificationEvent(admin, { ...base, link: `/team/projects/${projectId}`, recipientUserIds: teamRecipients }) : Promise.resolve(),
  ]);
}

// ---------------------------------------------------------------------------
// Quotes — the client's response, as opposed to notifyQuoteSent (the team's
// side, already wired). Recipients hold manage_quotes_contracts, the
// permission POST /api/quotes[/:id/send] itself requires — same
// act-on-it-or-don't-notify reasoning as the other permission-scoped
// recipients in this file.
// ---------------------------------------------------------------------------
export async function notifyQuoteResponded(admin: SupabaseClient, quoteVersionId: string, decision: "accept" | "request_changes" | "decline") {
  const { data: version } = await admin.from("quote_versions").select("quote_id").eq("id", quoteVersionId).maybeSingle();
  if (!version) return;
  const { data: quote } = await admin.from("quotes").select("project_id").eq("id", version.quote_id as string).maybeSingle();
  if (!quote) return;
  const recipients = await getUsersWithPermissionIds(admin, "manage_quotes_contracts");
  const title = decision === "accept" ? "A quote was accepted" : decision === "decline" ? "A quote was declined" : "A client requested changes to a quote";
  await emitNotificationEvent(admin, {
    eventType: "quote.responded",
    entityType: "quote_versions",
    entityId: quoteVersionId,
    priority: "important",
    title,
    link: `/team/projects/${quote.project_id}`,
    recipientUserIds: recipients,
  });
}

// ---------------------------------------------------------------------------
// Refunds — 03_API_CONTRACTS.md §5. refunds has no organization_id of its
// own (02_DATABASE_SPEC.md §7); resolved via the payment it refunds, same
// join shape notifyPaymentVerified/Rejected already use.
// ---------------------------------------------------------------------------
export async function notifyRefundIssued(admin: SupabaseClient, refundId: string) {
  const { data: refund } = await admin.from("refunds").select("payment_id, amount").eq("id", refundId).maybeSingle();
  if (!refund) return;
  const { data: payment } = await admin.from("payments").select("organization_id, currency").eq("id", refund.payment_id as string).maybeSingle();
  if (!payment) return;
  const recipients = await getOrganizationMemberIds(admin, payment.organization_id as string);
  await emitNotificationEvent(admin, {
    eventType: "refund.issued",
    entityType: "refunds",
    entityId: refundId,
    priority: "important",
    title: "A refund was issued",
    body: `${refund.amount} ${payment.currency} has been refunded to you.`,
    link: "/dashboard/payments",
    recipientUserIds: recipients,
  });
}

// ---------------------------------------------------------------------------
// Milestone revision requests — the third of the three client decisions on
// a delivered milestone (approve/request-revision/dispute); approve and
// dispute already had notify* functions, this was the one gap. Recipients
// are the assigned project team (milestones carry no per-row assignee column
// — 02_DATABASE_SPEC.md §6 — so "assigned engineer" resolves to
// project_members, same as notifyMilestoneApproved's own recipient set).
// ---------------------------------------------------------------------------
export async function notifyMilestoneRevisionRequested(admin: SupabaseClient, milestoneId: string, comment: string | null) {
  const { data: milestone } = await admin.from("milestones").select("project_id, title").eq("id", milestoneId).maybeSingle();
  if (!milestone) return;
  const recipients = await getProjectTeamMemberIds(admin, milestone.project_id as string);
  await emitNotificationEvent(admin, {
    eventType: "milestone.revision_requested",
    entityType: "milestones",
    entityId: milestoneId,
    priority: "important",
    title: "A revision was requested",
    body: comment ? `"${milestone.title}": ${comment}` : `The client requested revisions on "${milestone.title}".`,
    link: `/team/projects/${milestone.project_id}`,
    recipientUserIds: recipients,
  });
}

// ---------------------------------------------------------------------------
// Ownership transfer — 03_API_CONTRACTS.md §12, Invariant 1's single most
// sensitive mutation. This is the gap handleOwnershipTransferRequest's own
// comment names explicitly ("requires domain-events.ts... Phase 7... not
// yet reached"). Critical per Master Spec §12.2 ("critical permission
// change"); recipients are getFounderIds, not getUsersWithPermissionIds —
// see that helper's own comment for why this one stays role-scoped.
// ---------------------------------------------------------------------------
export async function notifyOwnershipTransferred(admin: SupabaseClient, newOwnerUserId: string) {
  const recipients = await getFounderIds(admin);
  await emitNotificationEvent(admin, {
    eventType: "system.ownership_transferred",
    entityType: "system_owners",
    entityId: newOwnerUserId,
    priority: "critical",
    title: "Platform ownership was transferred",
    link: "/owner/settings",
    recipientUserIds: recipients,
  });
}

// ---------------------------------------------------------------------------
// ON_HOLD reminder ladder (Master Spec §5.3). Called by the on_hold_reminders job, one rung at a time.
//   rung 1  -> reminder to whoever the project is waiting on
//   rung 2  -> second reminder to them, PLUS an escalation flag to the people who manage projects
//   rung 3  -> manual review request to the people who manage projects (the system never cancels or resumes)
// "Waiting on the team / a third party" has no client to remind, so the waiting party is the project team; if no
// one is assigned yet it falls back to the managers, so a hold is never reminded to nobody.
// ---------------------------------------------------------------------------
export async function notifyProjectHoldRung(
  admin: SupabaseClient,
  project: { id: string; title: string; waitingOn: WaitingOn },
  rung: Exclude<HoldRung, 0>,
  heldDays: number,
) {
  const managers = await getUsersWithPermissionIds(admin, "manage_projects");
  let waitingRecipients = waitingParty(project.waitingOn) === "org_members"
    ? await getProjectOrgMemberIds(admin, project.id)
    : await getProjectTeamMemberIds(admin, project.id);
  if (waitingRecipients.length === 0) waitingRecipients = managers;
  const link = (base: "dashboard" | "team") => `/${base}/projects/${project.id}`;
  const days = Math.floor(heldDays);
  const waitingIsClientSide = waitingParty(project.waitingOn) === "org_members";
  const waitingLink = link(waitingIsClientSide ? "dashboard" : "team");

  switch (rung) {
    case 1:
      await emitNotificationEvent(admin, {
        eventType: "project.hold_reminder",
        entityType: "projects",
        entityId: project.id,
        priority: "important",
        title: `Reminder: "${project.title}" is on hold`,
        body: `This project has been on hold for ${days} days, waiting on ${WAITING_ON_LABEL[project.waitingOn]}.`,
        link: waitingLink,
        recipientUserIds: waitingRecipients,
      });
      return;
    case 2:
      await emitNotificationEvent(admin, {
        eventType: "project.hold_reminder",
        entityType: "projects",
        entityId: project.id,
        priority: "important",
        title: `Second reminder: "${project.title}" is still on hold`,
        body: `On hold for ${days} days, waiting on ${WAITING_ON_LABEL[project.waitingOn]}. The team has been alerted.`,
        link: waitingLink,
        recipientUserIds: waitingRecipients,
      });
      await emitNotificationEvent(admin, {
        eventType: "project.hold_escalated",
        entityType: "projects",
        entityId: project.id,
        priority: "important",
        title: `Escalation: "${project.title}" on hold ${days} days`,
        body: `Waiting on ${WAITING_ON_LABEL[project.waitingOn]}; two reminders have gone out. Consider reaching out directly.`,
        link: link("team"),
        recipientUserIds: managers,
      });
      return;
    case 3:
      await emitNotificationEvent(admin, {
        eventType: "project.hold_needs_review",
        entityType: "projects",
        entityId: project.id,
        priority: "important",
        title: `Decision needed: "${project.title}" on hold ${days} days`,
        body: `Reminders have not resolved this hold (waiting on ${WAITING_ON_LABEL[project.waitingOn]}). Please decide: keep waiting, resume, or cancel. Nothing happens automatically.`,
        link: link("team"),
        recipientUserIds: managers,
      });
      return;
  }
}

// Immediate notice to the client's organisation when the team puts a project on hold, so a status change is never a
// surprise (Phase 11 owner decision). Always the client side, whoever the project is waiting on. The team's own
// free-text hold reason is deliberately NOT included: it may be internal.
export async function notifyProjectOnHold(admin: SupabaseClient, projectId: string, waitingOn: WaitingOn) {
  const { data: project } = await admin.from("projects").select("title").eq("id", projectId).maybeSingle();
  if (!project) return;
  const recipients = await getProjectOrgMemberIds(admin, projectId);
  await emitNotificationEvent(admin, {
    eventType: "project.on_hold",
    entityType: "projects",
    entityId: projectId,
    priority: "important",
    title: `Your project has been put on hold`,
    body: waitingOn === "client"
      ? `"${project.title}" is on hold, waiting on your input. We will remind you if it is still needed.`
      : `"${project.title}" is on hold, waiting on ${WAITING_ON_LABEL[waitingOn]}. We will keep you updated.`,
    link: `/dashboard/projects/${projectId}`,
    recipientUserIds: recipients,
  });
}

// ---------------------------------------------------------------------------
// Milestone review reminders (Master Spec §5.4). Called by the milestone_reminders job.
//   reminder  -> the client's organisation, `leadDays` before the review deadline (Important)
//   overdue   -> CRITICAL to the people who manage projects ("escalation notice if deadline lapses"), and an Important
//                heads-up to the client that the window passed. Silence is NEVER treated as approval, and this says so.
// ---------------------------------------------------------------------------
export async function notifyMilestoneReviewReminder(
  admin: SupabaseClient,
  m: { milestoneId: string; projectId: string; milestoneTitle: string; projectTitle: string; deadline: Date },
) {
  const recipients = await getProjectOrgMemberIds(admin, m.projectId);
  await emitNotificationEvent(admin, {
    eventType: "milestone.review_reminder",
    entityType: "milestones",
    entityId: m.milestoneId,
    priority: "important",
    title: `Please review: "${m.milestoneTitle}"`,
    body: `"${m.milestoneTitle}" on "${m.projectTitle}" is waiting for your review. The review period ends on ${m.deadline.toISOString().slice(0, 10)}. You can approve it, request a revision, or raise a concern.`,
    link: `/dashboard/projects/${m.projectId}/milestones`,
    recipientUserIds: recipients,
  });
}

export async function notifyMilestoneReviewOverdue(
  admin: SupabaseClient,
  m: { milestoneId: string; projectId: string; milestoneTitle: string; projectTitle: string; deadline: Date },
) {
  const [managers, clientRecipients] = await Promise.all([
    getUsersWithPermissionIds(admin, "manage_projects"),
    getProjectOrgMemberIds(admin, m.projectId),
  ]);
  await emitNotificationEvent(admin, {
    eventType: "milestone.review_overdue",
    entityType: "milestones",
    entityId: m.milestoneId,
    priority: "critical",
    title: `Client review overdue: "${m.milestoneTitle}"`,
    body: `The review period for "${m.milestoneTitle}" on "${m.projectTitle}" ended on ${m.deadline.toISOString().slice(0, 10)} with no response. The milestone has NOT been approved; contact the client.`,
    link: `/team/projects/${m.projectId}`,
    recipientUserIds: managers,
  });
  await emitNotificationEvent(admin, {
    eventType: "milestone.review_lapsed_client",
    entityType: "milestones",
    entityId: m.milestoneId,
    priority: "important",
    title: `Review period ended: "${m.milestoneTitle}"`,
    body: `The review period for "${m.milestoneTitle}" has ended. Nothing has been approved on your behalf. Please respond when you can, or contact us if you need more time.`,
    link: `/dashboard/projects/${m.projectId}/milestones`,
    recipientUserIds: clientRecipients,
  });
}

// Security notice: tell the user their password changed, so an unexpected change is noticed (Critical, so it always reaches
// the in-app list and cannot be filtered out of the notification centre).
export async function notifyPasswordChanged(admin: SupabaseClient, userId: string) {
  await emitNotificationEvent(admin, {
    eventType: "account.password_changed",
    entityType: "profiles",
    entityId: userId,
    priority: "critical",
    title: "Your password was changed",
    body: "If this was you, no action is needed. If it was not, reset your password immediately and contact us.",
    link: "/login",
    recipientUserIds: [userId],
  });
}

// ---------------------------------------------------------------------------
// Disputes opened from a project, and their resolution (Master Spec §13). Opening is Critical to the people who manage projects;
// the client is told when it is resolved, with the resolution text.
// ---------------------------------------------------------------------------
export async function notifyProjectDisputeOpened(admin: SupabaseClient, disputeId: string) {
  const { data: d } = await admin.from("disputes").select("project_id, reason, projects(title)").eq("id", disputeId).maybeSingle();
  if (!d) return;
  const title = (d.projects as unknown as { title: string } | null)?.title ?? "a project";
  await emitNotificationEvent(admin, {
    eventType: "dispute.opened",
    entityType: "disputes",
    entityId: disputeId,
    priority: "critical",
    title: `A dispute was opened on "${title}"`,
    body: String(d.reason).slice(0, 300),
    link: `/team/projects/${d.project_id}`,
    recipientUserIds: await getUsersWithPermissionIds(admin, "manage_projects"),
  });
}

export async function notifyDisputeResolved(admin: SupabaseClient, disputeId: string) {
  const { data: d } = await admin.from("disputes").select("project_id, resolution, opened_by, projects(title)").eq("id", disputeId).maybeSingle();
  if (!d) return;
  const title = (d.projects as unknown as { title: string } | null)?.title ?? "your project";
  const clientRecipients = await getProjectOrgMemberIds(admin, d.project_id as string);
  await emitNotificationEvent(admin, {
    eventType: "dispute.resolved",
    entityType: "disputes",
    entityId: disputeId,
    priority: "important",
    title: `The dispute on "${title}" has been resolved`,
    body: String(d.resolution ?? "").slice(0, 300),
    link: `/dashboard/projects/${d.project_id}`,
    recipientUserIds: [...new Set([...clientRecipients, d.opened_by as string])],
  });
}

// ---------------------------------------------------------------------------
// Testimonials (Phase 13). Founders/owner moderate, so they are told when feedback arrives; the client is told whenever the team
// edits the wording of their testimonial. Both Standard (normal) priority.
// ---------------------------------------------------------------------------
async function getFounderAndOwnerIds(admin: SupabaseClient): Promise<string[]> {
  const [founders, { data: owners }] = await Promise.all([getFounderIds(admin), admin.from("system_owners").select("user_id")]);
  return [...new Set([...founders, ...(owners ?? []).map((o) => o.user_id as string)])];
}

export async function notifyTestimonialSubmitted(admin: SupabaseClient, testimonialId: string) {
  const { data: t } = await admin.from("testimonials").select("author_name, client_consent_given, projects(title)").eq("id", testimonialId).maybeSingle();
  if (!t) return;
  const title = (t.projects as unknown as { title: string } | null)?.title ?? "a project";
  await emitNotificationEvent(admin, {
    eventType: "testimonial.submitted",
    entityType: "testimonials",
    entityId: testimonialId,
    priority: "normal",
    title: `New client feedback on "${title}"`,
    body: t.client_consent_given ? "The client agreed to it being published." : "Private feedback: the client did not agree to publish it.",
    link: "/team/portfolio",
    recipientUserIds: await getFounderAndOwnerIds(admin),
  });
}

export async function notifyTestimonialEdited(admin: SupabaseClient, testimonialId: string) {
  const { data: t } = await admin.from("testimonials").select("organization_id, project_id").eq("id", testimonialId).maybeSingle();
  if (!t?.organization_id) return;
  await emitNotificationEvent(admin, {
    eventType: "testimonial.edited",
    entityType: "testimonials",
    entityId: testimonialId,
    priority: "normal",
    title: "Dalolx adjusted the wording of your feedback",
    body: "Open the project to see what we publish and what you wrote. You can withdraw your consent at any time.",
    link: t.project_id ? `/dashboard/projects/${t.project_id}` : "/dashboard",
    recipientUserIds: await getOrganizationMemberIds(admin, t.organization_id as string),
  });
}

/** Someone else assigned you a task (self-assignment never notifies). Single recipient: the assignee. */
export async function notifyTaskAssigned(admin: SupabaseClient, taskId: string, assigneeUserId: string) {
  const { data: t } = await admin.from("project_tasks").select("title, projects(title)").eq("id", taskId).maybeSingle();
  if (!t) return;
  const project = (t.projects as unknown as { title: string } | null)?.title ?? "a project";
  await emitNotificationEvent(admin, {
    eventType: "task.assigned",
    entityType: "project_tasks",
    entityId: taskId,
    priority: "normal",
    title: "A task was assigned to you",
    body: `"${t.title}" on ${project}.`,
    link: "/team/tasks",
    recipientUserIds: [assigneeUserId],
  });
}

// ---------------------------------------------------------------------------
// Support requests (Phase 13). A new request goes to whoever handles them (manage_projects holders + founders/owner);
// an answer or a status change goes to the client organization. Both Standard (normal); the email follows the user's preference.
// ---------------------------------------------------------------------------
export async function notifySupportRequestSubmitted(admin: SupabaseClient, requestId: string) {
  const { data: r } = await admin.from("support_requests").select("subject, category, organizations(name)").eq("id", requestId).maybeSingle();
  if (!r) return;
  const org = (r.organizations as unknown as { name: string } | null)?.name ?? "A client";
  const recipients = [...new Set([...(await getUsersWithPermissionIds(admin, "manage_projects")), ...(await getFounderAndOwnerIds(admin))])];
  await emitNotificationEvent(admin, {
    eventType: "support.submitted",
    entityType: "support_requests",
    entityId: requestId,
    priority: "normal",
    title: `New support request from ${org}`,
    body: (r.subject as string).slice(0, 140),
    link: "/team/support",
    recipientUserIds: recipients,
  });
}

export async function notifySupportRequestUpdated(admin: SupabaseClient, requestId: string, change: { responseChanged: boolean }) {
  const { data: r } = await admin.from("support_requests").select("organization_id, subject, status").eq("id", requestId).maybeSingle();
  if (!r) return;
  const status = String(r.status).replace("_", " ");
  await emitNotificationEvent(admin, {
    eventType: "support.updated",
    entityType: "support_requests",
    entityId: requestId,
    priority: "normal",
    title: change.responseChanged ? "Dalolx replied to your support request" : `Your support request is now ${status}`,
    body: (r.subject as string).slice(0, 140),
    link: "/dashboard/support",
    recipientUserIds: await getOrganizationMemberIds(admin, r.organization_id as string),
  });
}

export async function notifyTestimonialReconsented(admin: SupabaseClient, testimonialId: string) {
  const { data: t } = await admin.from("testimonials").select("author_name, projects(title)").eq("id", testimonialId).maybeSingle();
  if (!t) return;
  const title = (t.projects as unknown as { title: string } | null)?.title ?? "a project";
  await emitNotificationEvent(admin, {
    eventType: "testimonial.reconsented",
    entityType: "testimonials",
    entityId: testimonialId,
    priority: "normal",
    title: `A client allowed publishing again: "${title}"`,
    body: "Their feedback is still private until you publish it.",
    link: "/team/portfolio",
    recipientUserIds: await getFounderAndOwnerIds(admin),
  });
}
