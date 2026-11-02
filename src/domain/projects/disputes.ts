import { isValidTransition, type ProjectStatus } from "./state-machine";

/**
 * Where a dispute can be opened. Derived from the state machine (the single source of truth) rather than a second hand-written list,
 * so the button can never be offered in a state the database would refuse. UI affordance only — fn_open_dispute re-checks.
 */
export function canOpenDispute(status: string): boolean {
  return isValidTransition({ currentStatus: status as ProjectStatus }, "disputed");
}

export interface DisputeRow {
  id: string;
  milestone_id: string | null;
  reason: string;
  description: string | null;
  status: "open" | "resolved";
  resolution: string | null;
  created_at: string;
  resolved_at: string | null;
}

export const DISPUTE_FIELDS = "id, milestone_id, reason, description, status, resolution, created_at, resolved_at";

export function openDispute(disputes: DisputeRow[] | null | undefined): DisputeRow | undefined {
  return disputes?.find((d) => d.status === "open");
}
