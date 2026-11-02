import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/server/supabase/admin-client";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { z } from "zod";

const paramsSchema = z.object({ id: z.string().uuid() });

// 03_API_CONTRACTS.md §3. Was an empty stub directory (only the assign/ and
// consultation/ sub-routes existed under it) despite being named in the
// contract with its own auth/authz/error row — the same empty-stub shape
// found and closed for /api/organizations/:id. The client and team
// dashboard project pages already read this data directly via RSC + the
// user-scoped client rather than through a REST call, which is a fine
// pattern for a page but doesn't satisfy "GET /api/projects/:id" as a
// contracted endpoint in its own right, so it's added here rather than left
// implicit in a page component.
//
// RLS (projects_read, migration 0013) is the real gate — fn_is_org_member
// OR fn_is_team — so a null result already means either "doesn't exist" or
// "you can't see it," both correctly returned as 404 per
// 12_TESTING_ACCEPTANCE_SPEC.md §2.6's explicit "403, or a non-revealing
// 404, chosen consistently," matching this route family's established
// choice of 404.
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!paramsSchema.safeParse({ id }).success) {
    return NextResponse.json({ error: "invalid project id" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const [{ data: project }, { data: requirements }, { data: statusHistory }] = await Promise.all([
    supabase
      .from("projects")
      .select("id, organization_id, title, description, status, commercial_model, delivery_model, resume_state, waiting_on, created_at, updated_at")
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("project_requirements")
      .select("business_goal, required_features, preferred_technology, estimated_budget, estimated_budget_currency, expected_timeline")
      .eq("project_id", id)
      .maybeSingle(),
    // RLS: the raw history (with the internal reason) is team-only since 0060, so for a client this is an empty list;
    // clients get the anonymous timeline below instead.
    supabase
      .from("project_status_history")
      .select("from_status, to_status, reason, created_at")
      .eq("project_id", id)
      .order("created_at", { ascending: true }),
  ]);

  // project_requirements/project_status_history share the same
  // fn_is_project_accessible RLS predicate as projects_read itself (0013),
  // so a missing `project` row is the single authoritative "not
  // found/not accessible" signal — the other two queries can't leak
  // anything a null project didn't already gate.
  if (!project) return NextResponse.json({ error: "project not found" }, { status: 404 });

  // Clients never receive `reason` or an actor: they get status + date only, from the membership-checked database function.
  if ((statusHistory ?? []).length === 0) {
    const { data: safe } = await createAdminClient().rpc("fn_project_timeline", { p_actor: user.id, p_project_id: id });
    return NextResponse.json({ project, requirements: requirements ?? null, statusHistory: ((safe ?? []) as Array<{ to_status: string; created_at: string }>).map((h) => ({ to_status: h.to_status, created_at: h.created_at })) });
  }
  return NextResponse.json({ project, requirements: requirements ?? null, statusHistory: statusHistory ?? [] });
}
