"use client";
import { useMemo, useState } from "react";
import { CheckSquare } from "lucide-react";
import { EmptyState } from "@/components/foundations/EmptyState";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { countOverdue, filterTasks, groupByStatus, TASK_STATUSES, TASK_STATUS_LABEL, type BoardTask } from "@/domain/tasks/board";
import { AddTaskForm, TaskCard, type ProjectOption, type TeamOption } from "./TaskControls";

const FIELD =
  "rounded-md border border-border-subtle bg-surface px-3 py-2 text-body-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-border-subtle-dark dark:bg-surface-dark dark:text-text-primary-dark";

/**
 * Internal task board: three columns on a wide screen, stacked groups on a phone (same markup, the grid collapses).
 * Filters (Mine / All, project) are client-side over the rows the server already loaded — clients never receive tasks.
 */
export function TaskBoard({ tasks, today, userId, canManage, projects, members }: {
  tasks: BoardTask[]; today: string; userId: string; canManage: boolean; projects: ProjectOption[]; members: TeamOption[];
}) {
  const [scope, setScope] = useState<"mine" | "all">("all");
  const [projectId, setProjectId] = useState("");
  const visible = useMemo(() => filterTasks(tasks, { scope, projectId: projectId || null, userId }), [tasks, scope, projectId, userId]);
  const groups = useMemo(() => groupByStatus(visible, today), [visible, today]);
  const overdue = countOverdue(visible, today);

  return (
    <div className="flex flex-col gap-6">
      {canManage && <AddTaskForm projects={projects} members={members} />}

      <div className="flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Show tasks" className="inline-flex overflow-hidden rounded-md border border-border-subtle dark:border-border-subtle-dark">
          {(["mine", "all"] as const).map((s) => (
            <button key={s} type="button" aria-pressed={scope === s} onClick={() => setScope(s)}
              className={`px-3 py-1.5 text-body-sm ${scope === s ? "bg-action text-background dark:bg-action-dark dark:text-action" : "bg-surface text-text-primary dark:bg-surface-dark dark:text-text-primary-dark"}`}>
              {s === "mine" ? "Mine" : "All"}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-body-sm text-text-primary dark:text-text-primary-dark">
          <span>Project</span>
          <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className={FIELD} aria-label="Filter by project">
            <option value="">All projects</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
        </label>
        {overdue > 0 && <StatusBadge label={`${overdue} overdue`} tone="error" />}
      </div>

      {visible.length === 0 ? (
        <EmptyState icon={<CheckSquare className="h-6 w-6" />} title={scope === "mine" ? "Nothing assigned to you" : "No tasks"} description={canManage ? "Add a task above." : "Tasks a project manager creates will show up here."} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          {TASK_STATUSES.map((status) => (
            <section key={status} aria-label={TASK_STATUS_LABEL[status]} className="flex flex-col gap-3">
              <h2 className="flex items-center justify-between text-h4 font-medium text-text-primary dark:text-text-primary-dark">
                {TASK_STATUS_LABEL[status]} <span className="text-caption text-text-secondary dark:text-text-secondary-dark">{groups[status].length}</span>
              </h2>
              {groups[status].length === 0 ? (
                <p className="text-caption text-text-secondary dark:text-text-secondary-dark">Nothing here.</p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {groups[status].map((t) => <TaskCard key={t.id} task={t} today={today} userId={userId} canManage={canManage} members={members} />)}
                </ul>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
