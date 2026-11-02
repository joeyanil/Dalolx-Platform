import type { SupabaseClient } from "@supabase/supabase-js";
import { buildTimeline, type ClientTimelineEvent, type HistoryRow, type MilestoneFact, type TeamTimelineEvent } from "@/domain/projects/timeline";
import { shapeProjectTeam, type ProjectTeamMember } from "@/domain/projects/project-team";

/**
 * Client view. The database function checks that `actorId` belongs to the project's organization and returns only status + date;
 * `actorId` must be the signed-in user's id, never request input.
 */
export async function loadClientTimeline(admin: SupabaseClient, actorId: string, projectId: string, milestones: MilestoneFact[]): Promise<ClientTimelineEvent[]> {
  const { data, error } = await admin.rpc("fn_project_timeline", { p_actor: actorId, p_project_id: projectId });
  if (error) throw new Error("Could not load the project timeline.");
  return buildTimeline((data ?? []) as HistoryRow[], milestones, "client");
}

/** Team view: reads the history through the caller's own (RLS-scoped, team-only) client and resolves actor names. */
export async function loadTeamTimeline(supabase: SupabaseClient, projectId: string, milestones: MilestoneFact[]): Promise<TeamTimelineEvent[]> {
  const { data, error } = await supabase.from("project_status_history").select("to_status, created_at, reason, actor_id").eq("project_id", projectId);
  if (error) throw new Error("Could not load the project timeline.");
  const rows = (data ?? []) as Array<{ to_status: string; created_at: string; reason: string | null; actor_id: string | null }>;
  const ids = [...new Set(rows.map((r) => r.actor_id).filter((x): x is string => Boolean(x)))];
  const names = new Map<string, string>();
  if (ids.length) {
    const { data: profiles } = await supabase.from("profiles").select("id, full_name, display_name").in("id", ids);
    for (const p of profiles ?? []) names.set(p.id as string, (p.display_name as string | null) || (p.full_name as string | null) || "Unnamed");
  }
  return buildTimeline(rows.map((r) => ({ to_status: r.to_status, created_at: r.created_at, reason: r.reason, actor_name: r.actor_id ? names.get(r.actor_id) ?? "Unknown" : "System" })), milestones, "team");
}

export async function loadProjectTeam(admin: SupabaseClient, actorId: string, projectId: string): Promise<ProjectTeamMember[]> {
  const { data, error } = await admin.rpc("fn_project_team", { p_actor: actorId, p_project_id: projectId });
  if (error) throw new Error("Could not load the project team.");
  return shapeProjectTeam(data as Array<Record<string, unknown>> | null);
}
