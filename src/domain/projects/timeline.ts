import type { ProjectStatus } from "@/domain/projects/state-machine";

/**
 * Pure timeline builder (Phase 13). The audience decides what is allowed to leave this function:
 *   client — a friendly label, the date, and "Dalolx team". Never who did it, never the internal reason (owner decision 8).
 *   team   — the same, plus the actor's display name and the reason.
 * Fields the client must not see are never COPIED into a client event, so they cannot leak by a template change either.
 */
export type TimelineAudience = "client" | "team";

export const CLIENT_LABELS: Record<ProjectStatus, string> = {
  submitted: "Request received",
  under_review: "Under review by the Dalolx team",
  consultation: "Consultation",
  quote_sent: "Quote sent to you",
  awaiting_approval: "Waiting for your approval",
  approved: "Approved",
  deposit_pending: "Waiting for the deposit",
  in_progress: "Work in progress",
  milestone_review: "Milestone ready for your review",
  revision_requested: "Changes requested",
  milestone_approved: "Milestone approved",
  on_hold: "Project on hold",
  disputed: "Dispute under review",
  completed: "Project completed",
  closed: "Project closed",
  cancelled: "Project cancelled",
};

export const TEAM_ACTOR_LABEL = "Dalolx team";

export interface HistoryRow { to_status: string; created_at: string; reason?: string | null; actor_name?: string | null }
export interface MilestoneFact { title: string; delivered_at: string | null }

export interface ClientTimelineEvent { id: string; kind: "status" | "milestone"; label: string; at: string; by: typeof TEAM_ACTOR_LABEL }
export interface TeamTimelineEvent { id: string; kind: "status" | "milestone"; label: string; at: string; by: string; reason: string | null }

export function labelFor(status: string): string {
  const known = (CLIENT_LABELS as Record<string, string>)[status];
  if (known) return known;
  const words = status.replace(/_/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Status changed";
}

type Raw = { kind: "status" | "milestone"; label: string; at: string; by: string; reason: string | null };

function collect(rows: HistoryRow[], milestones: MilestoneFact[]): Raw[] {
  const seen = new Set<string>();
  const out: Raw[] = [];
  for (const r of rows) {
    const t = Date.parse(r.created_at);
    if (Number.isNaN(t)) continue;
    const key = `${r.to_status}@${t}`;
    if (seen.has(key)) continue;           // identical transition recorded twice
    seen.add(key);
    out.push({ kind: "status", label: labelFor(r.to_status), at: r.created_at, by: r.actor_name?.trim() || "System", reason: r.reason?.trim() || null });
  }
  for (const m of milestones) {
    if (!m.delivered_at || Number.isNaN(Date.parse(m.delivered_at))) continue;
    out.push({ kind: "milestone", label: `Milestone delivered: ${m.title}`, at: m.delivered_at, by: TEAM_ACTOR_LABEL, reason: null });
  }
  return out.sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || (a.kind === b.kind ? 0 : a.kind === "status" ? -1 : 1));
}

export function buildTimeline(rows: HistoryRow[], milestones: MilestoneFact[], audience: "client"): ClientTimelineEvent[];
export function buildTimeline(rows: HistoryRow[], milestones: MilestoneFact[], audience: "team"): TeamTimelineEvent[];
export function buildTimeline(rows: HistoryRow[], milestones: MilestoneFact[], audience: TimelineAudience): ClientTimelineEvent[] | TeamTimelineEvent[] {
  const raw = collect(rows, milestones);
  if (audience === "client") {
    return raw.map((e, i): ClientTimelineEvent => ({ id: `e${i}`, kind: e.kind, label: e.label, at: e.at, by: TEAM_ACTOR_LABEL }));
  }
  return raw.map((e, i): TeamTimelineEvent => ({ id: `e${i}`, kind: e.kind, label: e.label, at: e.at, by: e.by, reason: e.reason }));
}
