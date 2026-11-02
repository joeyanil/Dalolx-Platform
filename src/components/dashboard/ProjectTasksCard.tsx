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
        <h2 className="text-h4 font-medium text-text-primary dark:text-text-primary-dark">Tasks</h2>
        <span className="text-caption text-text-secondary dark:text-text-secondary-dark">
          {tasks.filter((t) => t.status !== "done").length} open{overdue > 0 ? ` · ${overdue} overdue` : ""}
        </span>
      </div>
      {sorted.length === 0 ? (
        <p className="text-body-sm text-text-tertiary">No tasks on this project yet.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {sorted.map((t) => <TaskCard key={t.id} task={t} today={today} userId={userId} canManage={canManage} members={members} />)}
        </ul>
      )}
      {canManage && (
        <div className="mt-4 border-t border-border-subtle pt-4 dark:border-border-subtle-dark">
          <AddTaskForm projects={[]} members={members} fixedProjectId={projectId} />
        </div>
      )}
    </Card>
  );
}
