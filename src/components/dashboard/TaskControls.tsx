"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/foundations/Button";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { canMoveTask, isOverdue, quickActions, TASK_STATUS_LABEL, type BoardTask, type TaskStatus } from "@/domain/tasks/board";

const FIELD =
  "rounded-md border border-border-subtle bg-surface px-3 py-2 text-body-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-border-subtle-dark dark:bg-surface-dark dark:text-text-primary-dark";
const LABEL = "text-body-sm font-medium text-text-primary dark:text-text-primary-dark";
const HINT = "text-caption text-text-secondary dark:text-text-secondary-dark";

export interface TeamOption { userId: string; name: string }
export interface ProjectOption { id: string; title: string }

async function call(url: string, method: "POST" | "PATCH" | "DELETE", body?: object): Promise<string | null> {
  try {
    const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    if (res.ok) return null;
    const data = await res.json().catch(() => ({}));
    return typeof data.error === "string" ? data.error : "Something went wrong. Please try again.";
  } catch {
    return "Something went wrong. Please try again.";
  }
}

/** Project managers: add a task. With `fixedProjectId` (project page) the project select is hidden. */
export function AddTaskForm({ projects, members, fixedProjectId }: { projects: ProjectOption[]; members: TeamOption[]; fixedProjectId?: string }) {
  const router = useRouter();
  const [projectId, setProjectId] = useState(fixedProjectId ?? projects[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = title.trim().length >= 2 && title.trim().length <= 140 && projectId !== "" && (dueDate === "" || dueDate >= "2020-01-01");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || loading) return;
    setLoading(true);
    setError(null);
    const err = await call(`/api/projects/${projectId}/tasks`, "POST", { title, assigneeId: assigneeId || null, dueDate: dueDate || null });
    setLoading(false);
    if (err) return setError(err);
    setTitle(""); setAssigneeId(""); setDueDate("");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-md border border-border-subtle p-3 dark:border-border-subtle-dark" aria-label="Add task">
      <div className="grid gap-3 sm:grid-cols-2">
        {!fixedProjectId && (
          <div className="flex flex-col gap-1">
            <label htmlFor="task-project" className={LABEL}>Project</label>
            <select id="task-project" required value={projectId} onChange={(e) => setProjectId(e.target.value)} className={FIELD}>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
          </div>
        )}
        <div className="flex flex-col gap-1">
          <label htmlFor="task-title" className={LABEL}>Task</label>
          <input id="task-title" required minLength={2} maxLength={140} value={title} onChange={(e) => setTitle(e.target.value)} className={FIELD} />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="task-assignee" className={LABEL}>Assign to</label>
          <select id="task-assignee" value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} className={FIELD}>
            <option value="">Unassigned</option>
            {members.map((m) => <option key={m.userId} value={m.userId}>{m.name}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="task-due" className={LABEL}>Due date (optional)</label>
          <input id="task-due" type="date" min="2020-01-01" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={FIELD} />
        </div>
      </div>
      {error && <p role="alert" className="text-caption text-error">{error}</p>}
      <div><Button type="submit" size="sm" loading={loading} disabled={loading || !valid}>Add task</Button></div>
    </form>
  );
}

/** One task: details, overdue badge, quick status buttons (assignee or manager), and — for managers — edit and delete. */
export function TaskCard({ task, today, userId, canManage, members }: { task: BoardTask; today: string; userId: string; canManage: boolean; members: TeamOption[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [title, setTitle] = useState(task.title);
  const [assigneeId, setAssigneeId] = useState(task.assigneeId ?? "");
  const [dueDate, setDueDate] = useState(task.dueDate ?? "");
  const overdue = isOverdue(task, today);
  const movable = canMoveTask(task, userId, canManage);
  const titleValid = title.trim().length >= 2 && title.trim().length <= 140;

  async function run(fn: () => Promise<string | null>, after?: () => void) {
    setBusy(true);
    setError(null);
    const err = await fn();
    setBusy(false);
    if (err) return setError(err);
    after?.();
    router.refresh();
  }
  const move = (to: TaskStatus) => run(() => call(`/api/tasks/${task.id}`, "PATCH", { status: to }));
  const save = () => run(
    () => call(`/api/tasks/${task.id}`, "PATCH", { title, assigneeId: assigneeId || null, dueDate: dueDate || null }),
    () => setEditing(false),
  );

  return (
    <li className="flex flex-col gap-2 rounded-md border border-border-subtle p-3 dark:border-border-subtle-dark" data-task-id={task.id}>
      {!editing ? (
        <>
          <div className="flex items-start justify-between gap-2">
            <p className="text-body-sm font-medium text-text-primary dark:text-text-primary-dark">{task.title}</p>
            {overdue && <StatusBadge label="Overdue" tone="error" />}
          </div>
          <p className={HINT}>
            {task.projectTitle}
            {" · "}{task.assigneeName ?? "Unassigned"}
            {task.dueDate && ` · due ${new Date(`${task.dueDate}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}`}
          </p>
        </>
      ) : (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1"><span className={LABEL}>Task</span><input maxLength={140} value={title} onChange={(e) => setTitle(e.target.value)} className={FIELD} /></label>
          <label className="flex flex-col gap-1">
            <span className={LABEL}>Assign to</span>
            <select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} className={FIELD}>
              <option value="">Unassigned</option>
              {members.map((m) => <option key={m.userId} value={m.userId}>{m.name}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1"><span className={LABEL}>Due date</span><input type="date" min="2020-01-01" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={FIELD} /></label>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {!editing && quickActions(task.status).map((a) => (
          <Button key={a.label} type="button" size="sm" variant="secondary" disabled={busy || !movable} onClick={() => move(a.to)} title={movable ? undefined : "Only the assignee or a project manager can move this task"}>{a.label}</Button>
        ))}
        {canManage && !editing && !confirmingDelete && (
          <>
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setEditing(true)}>Edit</Button>
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmingDelete(true)}>Delete</Button>
          </>
        )}
        {editing && (
          <>
            <Button type="button" size="sm" loading={busy} disabled={busy || !titleValid} onClick={save}>Save</Button>
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => { setEditing(false); setTitle(task.title); setAssigneeId(task.assigneeId ?? ""); setDueDate(task.dueDate ?? ""); }}>Cancel</Button>
          </>
        )}
        {confirmingDelete && (
          <>
            <span className={HINT}>Delete this task?</span>
            <Button type="button" size="sm" variant="destructive" loading={busy} disabled={busy} onClick={() => run(() => call(`/api/tasks/${task.id}`, "DELETE"))}>Yes, delete</Button>
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmingDelete(false)}>Cancel</Button>
          </>
        )}
      </div>
      {error && <p role="alert" className="text-caption text-error">{error}</p>}
    </li>
  );
}

export { TASK_STATUS_LABEL };
