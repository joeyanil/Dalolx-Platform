"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/foundations/Button";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { Tick } from "@/components/dashboard/ui/Tick";
import { cn } from "@/lib/cn";
import { canMoveTask, dueLabel, isOverdue, quickActions, TASK_STATUS_LABEL, type BoardTask, type TaskStatus } from "@/domain/tasks/board";

const FIELD =
  "clay-well min-h-[44px] px-3 py-2 text-body-sm text-dash-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dash-accent";
const LABEL = "text-body-sm font-medium text-dash-text";
const HINT = "text-caption text-dash-text-2";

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
  const [open, setOpen] = useState(true);
  const [added, setAdded] = useState<string | null>(null);
  const valid = title.trim().length >= 2 && title.trim().length <= 140 && projectId !== "" && (dueDate === "" || dueDate >= "2020-01-01");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || loading) return;
    setLoading(true);
    setError(null);
    const err = await call(`/api/projects/${projectId}/tasks`, "POST", { title, assigneeId: assigneeId || null, dueDate: dueDate || null });
    setLoading(false);
    if (err) return setError(err);
    setAdded(title.trim()); setTitle(""); setAssigneeId(""); setDueDate("");
    window.setTimeout(() => setAdded(null), 3500);
    router.refresh();
  }

  if (!open && !fixedProjectId) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => setOpen(true)} className="clay-accent clay-press inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full px-6 text-body-sm font-semibold">
          <span aria-hidden="true" className="text-lg leading-none">+</span> Add a task
        </button>
        {added && <p role="status" className="flex items-center gap-2 text-body-sm font-semibold text-dash-good"><Tick />Added &ldquo;{added}&rdquo;</p>}
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="clay clay-rise flex flex-col gap-4 p-4 sm:p-5" aria-label="Add task">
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
          <input id="task-title" required minLength={2} maxLength={140} autoFocus={!fixedProjectId} placeholder="What needs doing?" value={title} onChange={(e) => setTitle(e.target.value)} className={FIELD} />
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
      {error && <p role="alert" className="text-caption text-dash-crit">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" loading={loading} disabled={loading || !valid}>Add task</Button>
        {!fixedProjectId && <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>Close</Button>}
        {added && <p role="status" className="flex items-center gap-2 text-body-sm font-semibold text-dash-good"><Tick />Added &ldquo;{added}&rdquo;</p>}
      </div>
    </form>
  );
}

/** One task: details, overdue badge, quick status buttons (assignee or manager), and — for managers — edit and delete. */
export function TaskCard({ task, today, userId, canManage, members, flat = false }: { task: BoardTask; today: string; userId: string; canManage: boolean; members: TeamOption[]; flat?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [title, setTitle] = useState(task.title);
  const [assigneeId, setAssigneeId] = useState(task.assigneeId ?? "");
  const [dueDate, setDueDate] = useState(task.dueDate ?? "");
  const overdue = isOverdue(task, today);
  const movable = canMoveTask(task, userId, canManage);
  const due = dueLabel(task, today);
  const initial = (task.assigneeName ?? "?").trim().charAt(0).toUpperCase();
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
  // The card slides out of its lane once the server has accepted the move, then the board reloads and it appears in the new lane.
  const move = (to: TaskStatus) => run(() => call(`/api/tasks/${task.id}`, "PATCH", { status: to }), () => setLeaving(true));
  const save = () => run(
    () => call(`/api/tasks/${task.id}`, "PATCH", { title, assigneeId: assigneeId || null, dueDate: dueDate || null }),
    () => setEditing(false),
  );

  return (
    <li className={cn(flat ? "clay-well" : "clay", "clay-rise flex flex-col gap-3 p-4 transition-all duration-300 ease-out", leaving && "pointer-events-none translate-x-4 opacity-0", overdue && "ring-2 ring-dash-crit/40", task.status === "done" && "opacity-80")} data-task-id={task.id}>
      {!editing ? (
        <>
          <div className="flex items-start justify-between gap-2">
            <p className={cn("text-body-sm font-semibold text-dash-text", task.status === "done" && "line-through decoration-dash-text-3")}>{task.title}</p>
            {overdue && <StatusBadge label="Overdue" tone="error" />}
          </div>
          <div className="flex items-center gap-2.5">
            <span aria-hidden="true" className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-full text-caption font-bold", task.assigneeName ? "bg-dash-accent text-dash-accent-ink" : "clay-well text-dash-text-3")}>{initial}</span>
            <p className={cn(HINT, "min-w-0 flex-1")}>
              <span className="block truncate font-medium text-dash-text-2">{task.assigneeName ?? "Unassigned"}</span>
              <span className="block truncate">{task.projectTitle}</span>
              {due && <span className={cn("block font-semibold", overdue ? "text-dash-crit" : due === "Due today" || due === "Due tomorrow" ? "text-dash-warn" : "text-dash-text-3")}>{due}</span>}
            </p>
            {task.status === "done" && <Tick className="h-5 w-5 shrink-0 text-dash-good" />}
          </div>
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
      {error && <p role="alert" className="text-caption text-dash-crit">{error}</p>}
    </li>
  );
}

export { TASK_STATUS_LABEL };
