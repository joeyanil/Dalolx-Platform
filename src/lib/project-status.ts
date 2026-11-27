/** One place for how a project's status is worded, toned and placed in the journey, shared by every client and team screen. */
export type Tone = "neutral" | "success" | "warning" | "error" | "info";

export const STATUS_TONE: Record<string, Tone> = {
  submitted: "info", under_review: "info", consultation: "info", quote_sent: "warning", awaiting_approval: "warning", approved: "info",
  deposit_pending: "warning", in_progress: "success", milestone_review: "warning", revision_requested: "warning", milestone_approved: "success",
  on_hold: "warning", disputed: "error", completed: "success", closed: "neutral", cancelled: "neutral",
};

export const STATUS_LABEL: Record<string, string> = {
  submitted: "Request received", under_review: "Being reviewed", consultation: "Consultation", quote_sent: "Quote ready", awaiting_approval: "Waiting for approval",
  approved: "Approved", deposit_pending: "Deposit needed", in_progress: "In progress", milestone_review: "Milestone to review", revision_requested: "Changes requested",
  milestone_approved: "Milestone approved", on_hold: "On hold", disputed: "In dispute", completed: "Completed", closed: "Closed", cancelled: "Cancelled",
};

// 09_DASHBOARD_UI_SPEC.md §2: a short, client-facing nudge per status — not a duplicate of the badge.
export const NEXT_ACTION: Record<string, string> = {
  submitted: "Waiting on the team to review your request", under_review: "Waiting on the team to review your request", consultation: "A consultation is being scheduled",
  quote_sent: "A quote is ready: review and respond", awaiting_approval: "Waiting on team approval", approved: "A contract is being prepared",
  deposit_pending: "Deposit payment needed to begin work", in_progress: "Work is underway", milestone_review: "A milestone is ready for your review",
  revision_requested: "Revisions requested: waiting on the team", milestone_approved: "Work continues on the next milestone", on_hold: "This project is on hold",
  disputed: "A dispute is open on this project", completed: "This project is complete", closed: "This project is closed", cancelled: "This project was cancelled",
};

/** The journey a request travels, as five stages. Used for the stepper on a project and for "where is it" at a glance. */
export const PROJECT_STAGES = [
  { key: "request", label: "Request", statuses: ["submitted", "under_review", "consultation"] },
  { key: "quote", label: "Quote", statuses: ["quote_sent", "awaiting_approval"] },
  { key: "contract", label: "Contract", statuses: ["approved", "deposit_pending"] },
  { key: "build", label: "Build", statuses: ["in_progress", "milestone_review", "revision_requested", "milestone_approved", "on_hold", "disputed"] },
  { key: "done", label: "Done", statuses: ["completed", "closed"] },
] as const;

/** Index of the stage a status belongs to, or -1 (cancelled). */
export function stageIndex(status: string): number {
  return PROJECT_STAGES.findIndex((s) => (s.statuses as readonly string[]).includes(status));
}

export const statusLabel = (status: string) => STATUS_LABEL[status] ?? status.replace(/_/g, " ");
export const statusTone = (status: string): Tone => STATUS_TONE[status] ?? "neutral";

export function formatMoney(amount: number, currency: string): string {
  try { return new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: 2 }).format(amount); } catch { return `${currency} ${amount}`; }
}
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en", { day: "numeric", month: "short", year: "numeric" });
}
/** "in 5 days", "2 days ago", "today" — for due dates and last activity. */
export function relativeDays(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "";
  const days = Math.round((new Date(iso).getTime() - now) / 86_400_000);
  if (days === 0) return "today";
  if (days > 0) return days === 1 ? "tomorrow" : `in ${days} days`;
  return days === -1 ? "yesterday" : `${-days} days ago`;
}
