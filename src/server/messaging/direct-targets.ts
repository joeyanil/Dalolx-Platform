import type { SupabaseClient } from "@supabase/supabase-js";

export interface DirectMessageTarget { userId: string; name: string; roleLabel: string; projects: string[] }

interface Row { user_id?: unknown; name?: unknown; role_label?: unknown; projects?: unknown }

/** Pure: keeps only well-formed rows, one per person, sorted by name. */
export function shapeDirectMessageTargets(rows: Row[] | null | undefined): DirectMessageTarget[] {
  const seen = new Set<string>();
  const out: DirectMessageTarget[] = [];
  for (const r of rows ?? []) {
    if (typeof r.user_id !== "string" || seen.has(r.user_id)) continue;
    seen.add(r.user_id);
    out.push({
      userId: r.user_id,
      name: typeof r.name === "string" && r.name.trim() ? r.name : "Unnamed",
      roleLabel: typeof r.role_label === "string" ? r.role_label : "",
      projects: Array.isArray(r.projects) ? r.projects.filter((p): p is string => typeof p === "string") : [],
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The people `userId` may start a one-to-one conversation with — exactly the people POST /api/conversations/direct would accept
 * (the database function applies the same predicate), and nobody else. `userId` must be the signed-in user's id, never request input.
 */
export async function listDirectMessageTargets(admin: SupabaseClient, userId: string): Promise<DirectMessageTarget[]> {
  const { data, error } = await admin.rpc("fn_list_direct_message_targets", { p_actor: userId });
  if (error) throw new Error("Could not load who you can message.");
  return shapeDirectMessageTargets(data as Row[] | null);
}
