// Pure logic for the internal task board (Phase 13 / Phase 3): grouping, ordering, overdue and the quick-action buttons.
// No I/O: the page loads rows, this decides how they are shown. Tasks are internal — clients never see them.

export const TASK_STATUSES = ["todo", "in_progress", "done"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_STATUS_LABEL: Record<TaskStatus, string> = { todo: "To do", in_progress: "Doing", done: "Done" };

export interface BoardTask {
  id: string;
  title: string;
  status: TaskStatus;
  dueDate: string | null; // YYYY-MM-DD
  assigneeId: string | null;
  assigneeName: string | null;
  projectId: string;
  projectTitle: string;
}

export function isTaskStatus(v: unknown): v is TaskStatus {
  return typeof v === "string" && (TASK_STATUSES as readonly string[]).includes(v);
}

/** Today as YYYY-MM-DD in the given time zone (default: the server's own). Dates are compared as plain strings — no timezone drift from `new Date("YYYY-MM-DD")`. */
export function todayIso(now: Date = new Date(), timeZone?: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  return parts; // en-CA formats as YYYY-MM-DD
}

/** Overdue = has a due date strictly before today AND is not done. A done task is never overdue; due today is not overdue yet. */
export function isOverdue(task: Pick<BoardTask, "status" | "dueDate">, today: string): boolean {
  return task.status !== "done" && task.dueDate !== null && task.dueDate < today;
}

function rank(t: BoardTask, today: string): number {
  if (isOverdue(t, today)) return 0;
  return t.status === "done" ? 2 : 1;
}

/** Overdue first, then open tasks, then done; inside each, earliest due date (no date last), then title. Stable and total, so the board never reshuffles between renders. */
export function sortTasks<T extends BoardTask>(tasks: T[], today: string): T[] {
  return [...tasks].sort((a, b) => {
    const ao = rank(a, today);
    const bo = rank(b, today);
    if (ao !== bo) return ao - bo;
    if (a.dueDate !== b.dueDate) {
      if (a.dueDate === null) return 1;
      if (b.dueDate === null) return -1;
      return a.dueDate < b.dueDate ? -1 : 1;
    }
    const t = a.title.localeCompare(b.title);
    return t !== 0 ? t : a.id.localeCompare(b.id);
  });
}

export interface BoardFilter { scope: "mine" | "all"; projectId: string | null; userId: string }

export function filterTasks<T extends BoardTask>(tasks: T[], f: BoardFilter): T[] {
  return tasks.filter((t) => (f.scope === "all" || t.assigneeId === f.userId) && (f.projectId === null || t.projectId === f.projectId));
}

export function groupByStatus<T extends BoardTask>(tasks: T[], today: string): Record<TaskStatus, T[]> {
  const out: Record<TaskStatus, T[]> = { todo: [], in_progress: [], done: [] };
  for (const t of sortTasks(tasks, today)) out[t.status].push(t);
  return out;
}

export interface QuickAction { label: "Start" | "Done" | "Reopen" | "Back to to-do"; to: TaskStatus }

/** The one-click buttons on a card: To do → Start / Done; Doing → Done / Back to to-do; Done → Reopen. */
export function quickActions(status: TaskStatus): QuickAction[] {
  switch (status) {
    case "todo": return [{ label: "Start", to: "in_progress" }, { label: "Done", to: "done" }];
    case "in_progress": return [{ label: "Done", to: "done" }, { label: "Back to to-do", to: "todo" }];
    case "done": return [{ label: "Reopen", to: "in_progress" }];
  }
}

/** UI hint only (the server decides): the assignee may move their own task; a project manager may move any task. */
export function canMoveTask(task: Pick<BoardTask, "assigneeId">, userId: string, canManage: boolean): boolean {
  return canManage || (task.assigneeId !== null && task.assigneeId === userId);
}

export function countOverdue(tasks: BoardTask[], today: string): number {
  return tasks.reduce((n, t) => n + (isOverdue(t, today) ? 1 : 0), 0);
}

/** A human due line for a card: "Overdue by 3 days", "Due today", "Due tomorrow", "Due in 5 days", or the date when it is further out. Dates are plain YYYY-MM-DD strings. */
export function dueLabel(task: Pick<BoardTask, "status" | "dueDate">, today: string): string | null {
  if (!task.dueDate) return null;
  const day = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 86_400_000;
  const diff = Math.round(day(task.dueDate) - day(today));
  if (task.status === "done") return `Was due ${new Date(`${task.dueDate}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}`;
  if (diff < 0) return `Overdue by ${-diff} ${diff === -1 ? "day" : "days"}`;
  if (diff === 0) return "Due today";
  if (diff === 1) return "Due tomorrow";
  if (diff <= 6) return `Due in ${diff} days`;
  return `Due ${new Date(`${task.dueDate}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}`;
}
