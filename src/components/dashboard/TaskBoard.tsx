"use client";
import { useMemo, useState } from "react";
import { CheckSquare } from "lucide-react";
import { CountUp } from "@/components/dashboard/ui/CountUp";
import { ProgressBar } from "@/components/dashboard/ui/ProgressBar";
import { cn } from "@/lib/cn";
import { EmptyState } from "@/components/foundations/EmptyState";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { countOverdue, filterTasks, groupByStatus, TASK_STATUSES, TASK_STATUS_LABEL, type BoardTask } from "@/domain/tasks/board";
import { AddTaskForm, TaskCard, type ProjectOption, type TeamOption } from "./TaskControls";

const FIELD =
  "clay-well min-h-[44px] px-3 py-2 text-body-sm text-dash-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dash-accent";
const LANE_HINT: Record<string, string> = {
  todo: "Nothing waiting. Add a task, or pull one from Doing.",
  in_progress: "Nothing in progress. Start one from To do.",
  done: "Finished tasks collect here.",
};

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
  const doneCount = groups.done.length;

  return (
    <div className="flex flex-col gap-6">
      {canManage && <AddTaskForm projects={projects} members={members} />}

      {visible.length > 0 && (
        <section aria-label="Progress" className="clay p-4 sm:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-body-sm font-semibold text-dash-text"><span className="tabular-nums"><CountUp value={doneCount} /> of {visible.length}</span> {visible.length === 1 ? "task" : "tasks"} done</p>
            <p className="text-caption text-dash-text-3">{overdue > 0 ? `${overdue} past due, start there` : "Nothing is overdue"}</p>
          </div>
          <ProgressBar className="mt-3" size="sm" value={(doneCount / visible.length) * 100} label="Tasks done" />
        </section>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Show tasks" className="clay-well inline-flex gap-1 p-1.5">
          {(["mine", "all"] as const).map((s) => (
            <button key={s} type="button" aria-pressed={scope === s} onClick={() => setScope(s)}
              className={cn("min-h-[44px] cursor-pointer rounded-full px-5 text-body-sm font-semibold transition-colors", scope === s ? "clay-accent" : "text-dash-text-2 hover:text-dash-text")}>
              {s === "mine" ? "Mine" : "All"}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-body-sm text-dash-text">
          <span>Project</span>
          <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className={FIELD} aria-label="Filter by project">
            <option value="">All projects</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
        </label>
        {overdue > 0 && <StatusBadge label={`${overdue} overdue`} tone="error" />}
      </div>

      {visible.length === 0 ? (
        <EmptyState icon={<CheckSquare className="h-6 w-6" />} title={scope === "mine" ? "Nothing assigned to you" : "No tasks"} description={scope === "mine" ? "You're clear. Switch to All to see what the rest of the team is doing." : canManage ? "Add the first task above and give it an owner and a date." : "When a project manager adds tasks, they show up here."} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          {TASK_STATUSES.map((status) => (
            <section key={status} aria-label={TASK_STATUS_LABEL[status]} className="clay-well flex flex-col gap-3 p-3 sm:p-4">
              <h2 className="flex items-center justify-between text-h4 font-semibold text-dash-text">
                {TASK_STATUS_LABEL[status]} <span className="clay grid h-7 min-w-[28px] place-items-center rounded-full px-2 text-caption tabular-nums text-dash-text-2">{groups[status].length}</span>
              </h2>
              {groups[status].length === 0 ? (
                <p className="rounded-2xl border border-dashed border-dash-line px-3 py-6 text-center text-caption text-dash-text-2">{LANE_HINT[status]}</p>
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
