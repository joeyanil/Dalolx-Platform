export const CATEGORY_LABEL: Record<string, string> = { project: "A project", payment: "A payment", account: "My account", technical: "A technical problem", other: "Something else" };
export const STATUS_LABEL: Record<string, string> = { open: "Open", in_progress: "In progress", resolved: "Resolved", closed: "Closed" };
export const STATUS_TONE: Record<string, "neutral" | "success" | "warning" | "error" | "info"> = { open: "warning", in_progress: "info", resolved: "success", closed: "neutral" };
/** Queue order for the team: open first, then in progress, resolved, closed; oldest first inside a group. */
export const STATUS_ORDER: Record<string, number> = { open: 0, in_progress: 1, resolved: 2, closed: 3 };

export function sortQueue<T extends { status: string; created_at: string }>(rows: T[]): T[] {
  return rows.slice().sort((a, b) => (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9) || Date.parse(a.created_at) - Date.parse(b.created_at));
}
