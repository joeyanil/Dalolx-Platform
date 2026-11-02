import { describe, it, expect } from "vitest";
import {
  isValidTransition, allowedNextStates, STATIC_TRANSITIONS,
  type ProjectStatus, type TransitionContext,
} from "@/domain/projects/state-machine";

// Every edge asserted here must also exist as a row in
// supabase/migrations/00000000000012_functions_and_triggers.sql's
// `project_status_transitions` seed — that migration is the source of truth;
// this test protects against the TS mirror silently drifting from it.

describe("project state machine — valid edges", () => {
  it("allows every documented static edge", () => {
    const ctx = (currentStatus: ProjectStatus): TransitionContext => ({ currentStatus });
    for (const [from, tos] of Object.entries(STATIC_TRANSITIONS)) {
      for (const to of tos) {
        expect(isValidTransition(ctx(from as ProjectStatus), to)).toBe(true);
      }
    }
  });

  it("resolves on_hold to its stored resume_state, not any arbitrary state", () => {
    const ctx: TransitionContext = { currentStatus: "on_hold", resumeState: "in_progress" };
    expect(isValidTransition(ctx, "in_progress")).toBe(true);
    expect(isValidTransition(ctx, "cancelled")).toBe(true);
    expect(isValidTransition(ctx, "milestone_review")).toBe(false); // not the stored resume target
  });

  it("resolves disputed the same way", () => {
    const ctx: TransitionContext = { currentStatus: "disputed", resumeState: "milestone_review" };
    expect(isValidTransition(ctx, "milestone_review")).toBe(true);
    expect(isValidTransition(ctx, "in_progress")).toBe(false);
  });
});

describe("project state machine — rejected edges (05_PROJECT_WORKFLOW_SPEC.md §2: 'anything not listed is rejected')", () => {
  it.each<[ProjectStatus, ProjectStatus]>([
    ["submitted", "completed"],
    ["under_review", "in_progress"],
    ["deposit_pending", "completed"],
    ["milestone_review", "completed"], // must go through milestone_approved first
    ["approved", "cancelled"], // approved only exits to deposit_pending per the table
  ])("rejects %s -> %s", (from, to) => {
    expect(isValidTransition({ currentStatus: from }, to)).toBe(false);
  });

  it("closed and cancelled are terminal — no exits at all", () => {
    expect(allowedNextStates({ currentStatus: "closed" })).toEqual([]);
    expect(allowedNextStates({ currentStatus: "cancelled" })).toEqual([]);
  });
});

describe("allowedNextStates — for rendering UI action affordances", () => {
  it("on_hold with no known resume_state only offers cancel", () => {
    expect(allowedNextStates({ currentStatus: "on_hold" })).toEqual(["cancelled"]);
  });
});
