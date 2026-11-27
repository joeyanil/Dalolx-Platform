import { Card } from "@/components/foundations/Card";
import { sortTasks, countOverdue, type BoardTask } from "@/domain/tasks/board";
import { AddTaskForm, TaskCard, type TeamOption } from "./TaskControls";

/** Compact internal "Tasks" card for the TEAM project page. Never rendered on a client page. */
export function ProjectTasksCard({ projectId, tasks, today, userId, canManage, members }: {
  projectId: string; tasks: BoardTask[]; today: string; userId: string; canManage: boolean; members: TeamOption[];
}) {
  const sorted = sortTasks(tasks, today);
  const overdue = countOverdue(tasks, today);
  return (
    <Card>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-h4 font-semibold text-dash-text">Tasks</h2>
        <span className="text-caption text-dash-text-2">
          {tasks.filter((t) => t.status !== "done").length} open{overdue > 0 ? `, ${overdue} overdue` : ""}
        </span>
      </div>
      {sorted.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-dash-line px-4 py-6 text-center text-body-sm text-dash-text-2">No tasks on this project yet.{canManage ? " Add the first one below." : ""}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {sorted.map((t) => <TaskCard key={t.id} flat task={t} today={today} userId={userId} canManage={canManage} members={members} />)}
        </ul>
      )}
      {canManage && (
        <div className="mt-4 border-t border-dash-line/60 pt-4">
          <AddTaskForm projects={[]} members={members} fixedProjectId={projectId} />
        </div>
      )}
    </Card>
  );
}
