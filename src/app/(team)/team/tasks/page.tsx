import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { TaskBoard } from "@/components/dashboard/TaskBoard";
import { todayIso, isTaskStatus, type BoardTask } from "@/domain/tasks/board";
import { listTeamMembers, canManageTasks } from "@/server/tasks/guard";

type Named<T> = T | T[] | null;
const one = <T,>(v: Named<T>): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);

export default async function TeamTasksPage() {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/team/tasks");

  const [{ data: rows, error }, { data: projects }, canManage] = await Promise.all([
    supabase.from("project_tasks").select("id, title, status, due_date, assignee_id, project_id, projects(title)").order("due_date", { ascending: true, nullsFirst: false }),
    supabase.from("projects").select("id, title").order("title"),
    canManageTasks(supabase),
  ]);
  if (error) throw new Error("Could not load tasks.");

  // Team names (no emails). The admin client is used only for this name lookup, after the RLS-scoped read above succeeded for a team member.
  const members = await listTeamMembers(createAdminClient());
  const nameById = new Map(members.map((m) => [m.userId, m.name]));

  const tasks: BoardTask[] = (rows ?? []).filter((r) => isTaskStatus(r.status)).map((r) => ({
    id: r.id as string,
    title: r.title as string,
    status: r.status as BoardTask["status"],
    dueDate: (r.due_date as string | null) ?? null,
    assigneeId: (r.assignee_id as string | null) ?? null,
    assigneeName: r.assignee_id ? (nameById.get(r.assignee_id as string) ?? "Unnamed") : null,
    projectId: r.project_id as string,
    projectTitle: one(r.projects as Named<{ title: string }>)?.title ?? "Unknown project",
  }));

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Tasks" description="The team's work, by stage. Move a card when you start or finish it. Clients never see any of this." />
      <TaskBoard tasks={tasks} today={todayIso()} userId={user.id} canManage={canManage} projects={projects ?? []} members={members} />
    </div>
  );
}
