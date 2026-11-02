/**
 * Project state machine — pure logic, no I/O.
 *
 * This is a TypeScript MIRROR of the authoritative transition table, which
 * actually lives in Postgres as the `project_status_transitions` table +
 * `fn_transition_project_status` (supabase/migrations/00000000000012_...sql).
 *
 * Why a mirror exists at all (rather than only the DB function): the client
 * dashboard needs to decide, client-side, which action buttons to *show*
 * (Invariant 0's frontend layer — a UX convenience, never the real gate).
 * If this file and the DB table ever disagree, THE DATABASE WINS — this file
 * existing at all is a liveness risk that must be caught by
 * tests/unit/projects/state-machine.test.ts running against a snapshot of the
 * real DB table, not just against itself.
 *
 * Source: 05_PROJECT_WORKFLOW_SPEC.md §2 (verbatim edge list).
 */

export type ProjectStatus =
  | "submitted" | "under_review" | "consultation" | "quote_sent" | "awaiting_approval"
  | "approved" | "deposit_pending" | "in_progress" | "milestone_review" | "revision_requested"
  | "milestone_approved" | "on_hold" | "disputed" | "completed" | "closed" | "cancelled";

/** Static edges only. `on_hold`/`disputed` have an additional dynamic edge to
 *  their stored `resume_state`, handled separately in `isValidTransition`. */
export const STATIC_TRANSITIONS: Record<ProjectStatus, ProjectStatus[]> = {
  submitted: ["under_review", "cancelled"],
  under_review: ["consultation", "quote_sent", "cancelled"],
  consultation: ["quote_sent", "cancelled"],
  quote_sent: ["awaiting_approval", "consultation"],
  awaiting_approval: ["approved", "consultation", "cancelled"],
  approved: ["deposit_pending"],
  deposit_pending: ["in_progress", "on_hold"],
  in_progress: ["milestone_review", "on_hold", "disputed", "cancelled"],
  milestone_review: ["milestone_approved", "revision_requested", "disputed"],
  revision_requested: ["in_progress"],
  milestone_approved: ["in_progress", "completed"],
  on_hold: ["cancelled"], // + resume_state, dynamic — see isValidTransition
  disputed: ["cancelled"], // + resume_state, dynamic — see isValidTransition
  completed: ["closed"],
  closed: [],
  cancelled: [],
};

export interface TransitionContext {
  currentStatus: ProjectStatus;
  /** Only meaningful when currentStatus is 'on_hold' or 'disputed'. */
  resumeState?: ProjectStatus | null;
}

/**
 * UI-layer check only — decides which action affordances to render.
 * The server route handler and the DB function both re-check independently;
 * this function returning `true` is never sufficient authorization by itself.
 */
export function isValidTransition(ctx: TransitionContext, next: ProjectStatus): boolean {
  const { currentStatus, resumeState } = ctx;

  if (currentStatus === "on_hold" || currentStatus === "disputed") {
    return next === "cancelled" || (resumeState != null && next === resumeState);
  }

  return STATIC_TRANSITIONS[currentStatus]?.includes(next) ?? false;
}

/** For rendering "what can happen next" without leaking the on_hold/disputed
 *  resume target unless it's actually known. */
export function allowedNextStates(ctx: TransitionContext): ProjectStatus[] {
  const { currentStatus, resumeState } = ctx;
  if (currentStatus === "on_hold" || currentStatus === "disputed") {
    return resumeState ? [resumeState, "cancelled"] : ["cancelled"];
  }
  return STATIC_TRANSITIONS[currentStatus] ?? [];
}

export const TERMINAL_STATES: ReadonlySet<ProjectStatus> = new Set(["closed", "cancelled"]);
export const PAUSED_STATES: ReadonlySet<ProjectStatus> = new Set(["on_hold", "disputed"]);
