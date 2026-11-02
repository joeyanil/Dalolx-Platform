import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { recordSecurityEvent } from "@/server/audit/security-event";
import { getClientIp } from "@/server/rate-limit/client-ip";

type Rpc = { rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown }> };

/** Project-management permission, or founder/owner (an owner with no role row would fail `fn_has_permission` alone). The database functions re-check. */
export async function canManageTasks(supabase: Rpc): Promise<boolean> {
  const { data: perm } = await supabase.rpc("fn_has_permission", { p_key: "manage_projects" });
  if (perm === true) return true;
  const { data: founder } = await supabase.rpc("fn_is_founder_or_owner");
  return founder === true;
}

/** Any team member (or founder/owner). Clients are refused before the database is even called. */
export async function isTeamActor(supabase: Rpc): Promise<boolean> {
  const { data: team } = await supabase.rpc("fn_is_team");
  if (team === true) return true;
  const { data: founder } = await supabase.rpc("fn_is_founder_or_owner");
  return founder === true;
}

export async function refuseTaskManagement(request: NextRequest, admin: SupabaseClient, userId: string, attempt: string): Promise<NextResponse> {
  await recordSecurityEvent(admin, { userId, eventType: "forbidden_task_management", ip: getClientIp(request), metadata: { attempt } });
  return NextResponse.json({ error: "forbidden" }, { status: 403 });
}

/** Database refusals from the task functions → safe public errors (never the raw message). */
export const TASK_ERROR_PATTERNS = [
  { test: /only project managers|only the team|only the assignee/i, status: 403, message: "forbidden" },
  { test: /task not found/i, status: 404, message: "task not found" },
  { test: /project not found/i, status: 404, message: "project not found" },
  { test: /team member/i, status: 422, message: "a task can only be assigned to a team member" },
  { test: /title must|due date|status must/i, status: 400, message: "invalid input" },
];

export interface TeamMemberOption { userId: string; name: string }

/** Everyone who may be assigned a task: users with a non-client role. Names only — no email. */
export async function listTeamMembers(admin: SupabaseClient): Promise<TeamMemberOption[]> {
  const { data } = await admin.from("user_roles").select("user_id, roles(key), profiles(full_name, display_name)");
  const seen = new Set<string>();
  const out: TeamMemberOption[] = [];
  for (const m of data ?? []) {
    const role = Array.isArray(m.roles) ? m.roles[0] : m.roles;
    if (!role?.key || role.key === "client") continue;
    const id = m.user_id as string;
    if (seen.has(id)) continue;
    seen.add(id);
    const profile = Array.isArray(m.profiles) ? m.profiles[0] : m.profiles;
    out.push({ userId: id, name: profile?.display_name || profile?.full_name || "Unnamed" });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
