import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { grantFileAccessToOrganization } from "@/server/files/grant-access";

/**
 * Message attachments have the exact same files_read RLS gap
 * grant-access.ts's own header comment describes for contracts/milestones:
 * `files_read` (migration 0013) only ever lets a row through for
 * fn_is_team(), the uploader themselves, or an explicit file_access grant —
 * nothing is keyed off conversation membership at all. A team member who
 * attaches a file to a message is therefore invisible to the client on the
 * other end of that conversation unless this runs — the exact
 * "team-uploads-something-for-a-client" flow the original hand-off's own
 * critical-rules section says to grep for in any new feature that adds one.
 *
 * Unlike contract generation / milestone delivery, a conversation doesn't
 * carry organization_id directly, so the org has to be resolved first:
 *
 * - 'project' conversation: the project's own organization_id — identical
 *   to how milestones/contracts already resolve it.
 * - 'direct' conversation: no organization_id on the row. Per DM eligibility
 *   (06_MESSAGING_NOTIFICATION_SPEC.md §11 / migration 0025), exactly one of
 *   the two members is an organization_members party and the other is a
 *   project_members party sharing a project with them — this resolves the
 *   SAME relationship fn_is_project_team_counterpart checks (in whichever
 *   direction actually holds, since the caller here doesn't know a priori
 *   which of the two member is "team" and which is "client").
 *
 * Best-effort by design, matching the milestone/contract call sites: if no
 * organization can be resolved (shouldn't happen for a conversation that
 * passed DM-eligibility or project-membership checks to exist at all), this
 * silently no-ops rather than failing the send — a missing grant means a
 * client can't yet open the attachment, not that the message itself is lost.
 */
export async function grantMessageAttachmentAccess(
  admin: SupabaseClient,
  conversationId: string,
  fileIds: string[],
  actorId: string
): Promise<void> {
  if (fileIds.length === 0) return;

  const { data: conversation } = await admin
    .from("conversations")
    .select("type, project_id")
    .eq("id", conversationId)
    .maybeSingle();
  if (!conversation) return;

  const organizationId = await resolveOrganizationId(admin, conversation as { type: string; project_id: string | null }, conversationId);
  if (!organizationId) return;

  await Promise.all(
    fileIds.map((fileId) => grantFileAccessToOrganization(admin, fileId, organizationId, actorId))
  );
}

async function resolveOrganizationId(
  admin: SupabaseClient,
  conversation: { type: string; project_id: string | null },
  conversationId: string
): Promise<string | null> {
  if (conversation.type === "project") {
    if (!conversation.project_id) return null;
    const { data: project } = await admin
      .from("projects")
      .select("organization_id")
      .eq("id", conversation.project_id)
      .maybeSingle();
    return (project?.organization_id as string | undefined) ?? null;
  }

  // 'direct' — resolve via the two members, same predicate
  // fn_is_project_team_counterpart uses, just returning the org id instead
  // of a boolean and checked in both directions.
  const { data: members } = await admin
    .from("conversation_members")
    .select("user_id")
    .eq("conversation_id", conversationId);
  const userIds = [...new Set((members ?? []).map((m) => m.user_id as string))];
  if (userIds.length !== 2) return null;

  const [{ data: orgRows }, { data: projectRows }] = await Promise.all([
    admin.from("organization_members").select("user_id, organization_id").in("user_id", userIds),
    admin.from("project_members").select("user_id, project_id").in("user_id", userIds),
  ]);

  const projectIds = [...new Set((projectRows ?? []).map((p) => p.project_id as string))];
  const { data: projects } = projectIds.length
    ? await admin.from("projects").select("id, organization_id").in("id", projectIds)
    : { data: [] as { id: string; organization_id: string }[] };
  const orgIdByProjectId = new Map((projects ?? []).map((p) => [p.id as string, p.organization_id as string]));

  for (const orgRow of orgRows ?? []) {
    const clientUserId = orgRow.user_id as string;
    const teamUserId = userIds.find((id) => id !== clientUserId);
    if (!teamUserId) continue;
    const isCounterpart = (projectRows ?? []).some(
      (pm) => pm.user_id === teamUserId && orgIdByProjectId.get(pm.project_id as string) === orgRow.organization_id
    );
    if (isCounterpart) return orgRow.organization_id as string;
  }
  return null;
}
