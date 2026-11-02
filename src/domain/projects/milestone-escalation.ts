/**
 * Milestone review reminder ladder (Master Spec §5.4). Pure; no I/O.
 *   reminded            the client is reminded `leadDays` before the deadline
 *   escalated_to_founder the deadline lapsed with no response: managers get a Critical notice, the client is told it lapsed
 * NOTHING here approves, rejects or extends a milestone: silence is never acceptance (legal item PENDING).
 */

export type EscalationStatus = "none" | "reminded" | "escalated_to_founder";

export const DEFAULT_REMINDER_LEAD_DAYS = 2;

/** The status the milestone SHOULD be in now, given how much time is left. Never moves backwards. */
export function targetEscalation(now: Date, deadline: Date, leadDays: number, current: EscalationStatus): EscalationStatus {
  const msLeft = deadline.getTime() - now.getTime();
  let target: EscalationStatus = "none";
  if (msLeft <= 0) target = "escalated_to_founder";
  else if (msLeft <= leadDays * 86_400_000) target = "reminded";
  const rank: Record<EscalationStatus, number> = { none: 0, reminded: 1, escalated_to_founder: 2 };
  return rank[target] > rank[current] ? target : current;
}
