import { describe, expect, it } from "vitest";
import { targetEscalation } from "@/domain/projects/milestone-escalation";

const deadline = new Date("2026-10-20T12:00:00Z");
const at = (daysBefore: number) => new Date(deadline.getTime() - daysBefore * 86_400_000);

describe("targetEscalation (lead = 2 days)", () => {
  it("nothing to do while more than 2 days remain", () => {
    expect(targetEscalation(at(5), deadline, 2, "none")).toBe("none");
    expect(targetEscalation(at(2.01), deadline, 2, "none")).toBe("none");
  });
  it("a reminder is due from 2 days before the deadline", () => {
    expect(targetEscalation(at(2), deadline, 2, "none")).toBe("reminded");
    expect(targetEscalation(at(0.5), deadline, 2, "none")).toBe("reminded");
  });
  it("the escalation is due the moment the deadline passes", () => {
    expect(targetEscalation(deadline, deadline, 2, "reminded")).toBe("escalated_to_founder");
    expect(targetEscalation(at(-3), deadline, 2, "reminded")).toBe("escalated_to_founder");
  });
  it("a job that was down jumps straight to escalation, skipping the reminder", () => {
    expect(targetEscalation(at(-1), deadline, 2, "none")).toBe("escalated_to_founder");
  });
  it("never moves backwards", () => {
    expect(targetEscalation(at(5), deadline, 2, "reminded")).toBe("reminded");
    expect(targetEscalation(at(5), deadline, 2, "escalated_to_founder")).toBe("escalated_to_founder");
  });
  it("a review window shorter than the lead sends the reminder at once, never a negative wait", () => {
    expect(targetEscalation(at(0.9), deadline, 2, "none")).toBe("reminded");
  });
  it("lead 0 means: no advance reminder, only the escalation at the deadline", () => {
    expect(targetEscalation(at(0.5), deadline, 0, "none")).toBe("none");
    expect(targetEscalation(deadline, deadline, 0, "none")).toBe("escalated_to_founder");
  });
});
