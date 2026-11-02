import { describe, expect, it } from "vitest";
import { buildTimeline, labelFor, CLIENT_LABELS } from "@/domain/projects/timeline";
import { shapeProjectTeam } from "@/domain/projects/project-team";

const D = (n: number) => new Date(Date.UTC(2026, 9, n)).toISOString();
const rows = [
  { to_status: "under_review", created_at: D(2), reason: "INTERNAL: looks risky, check budget", actor_name: "Jane Founder" },
  { to_status: "submitted", created_at: D(1), reason: null, actor_name: "Ann Client" },
  { to_status: "in_progress", created_at: D(5), reason: "deposit verified by finance", actor_name: "Olu Owner" },
];

describe("buildTimeline — client audience", () => {
  const events = buildTimeline(rows, [{ title: "Design", delivered_at: D(4) }], "client");
  it("is sorted by date and mixes milestone facts in", () => {
    expect(events.map((e) => e.label)).toEqual(["Request received", "Under review by the Dalolx team", "Milestone delivered: Design", "Work in progress"]);
  });
  it("every event is performed by 'Dalolx team' — never a person", () => {
    expect(events.every((e) => e.by === "Dalolx team")).toBe(true);
  });
  it("the output contains NO actor name and NO internal reason, anywhere", () => {
    const text = JSON.stringify(events);
    for (const secret of ["Jane Founder", "Olu Owner", "Ann Client", "INTERNAL", "risky", "finance", "reason", "actor"]) expect(text).not.toContain(secret);
  });
  it("an event has exactly these keys, so a new field can never leak by accident", () => {
    for (const e of events) expect(Object.keys(e).sort()).toEqual(["at", "by", "id", "kind", "label"]);
  });
});

describe("buildTimeline — team audience", () => {
  const events = buildTimeline(rows, [], "team");
  it("keeps the actor's name and the reason", () => {
    expect(events[1]).toMatchObject({ label: "Under review by the Dalolx team", by: "Jane Founder", reason: "INTERNAL: looks risky, check budget" });
    expect(events[0]).toMatchObject({ by: "Ann Client", reason: null });
  });
  it("a missing actor is 'System' and a blank reason is none", () => {
    const [e] = buildTimeline([{ to_status: "submitted", created_at: D(1), reason: "   ", actor_name: null }], [], "team");
    expect(e).toMatchObject({ by: "System", reason: null });
  });
});

describe("buildTimeline — shape rules", () => {
  it("drops an exact duplicate transition and rows with an unusable date", () => {
    const out = buildTimeline([{ to_status: "submitted", created_at: D(1) }, { to_status: "submitted", created_at: D(1) }, { to_status: "approved", created_at: "not a date" }], [], "client");
    expect(out).toHaveLength(1);
  });
  it("ignores milestones that were not delivered", () => {
    expect(buildTimeline([], [{ title: "A", delivered_at: null }, { title: "B", delivered_at: "junk" }], "client")).toEqual([]);
  });
  it("same-time status comes before the milestone", () => {
    const out = buildTimeline([{ to_status: "milestone_review", created_at: D(3) }], [{ title: "M1", delivered_at: D(3) }], "client");
    expect(out.map((e) => e.kind)).toEqual(["status", "milestone"]);
  });
  it("every project state has a friendly label and an unknown one is made readable", () => {
    expect(Object.values(CLIENT_LABELS).every((l) => l.length > 3 && !l.includes("_"))).toBe(true);
    expect(labelFor("brand_new_state")).toBe("Brand new state");
    expect(labelFor("")).toBe("Status changed");
  });
});

describe("shapeProjectTeam", () => {
  it("copies exactly name, role and title — whatever else the row carries is dropped", () => {
    const [m] = shapeProjectTeam([{ display_name: "Lena Lead", role_label: "Engineer", job_title: "Head of Engineering", email: "lena@x.com", phone: "+234", user_id: "u1", permissions: ["manage_team"] }]);
    expect(Object.keys(m!).sort()).toEqual(["name", "role", "title"]);
    expect(m).toEqual({ name: "Lena Lead", role: "Engineer", title: "Head of Engineering" });
    expect(JSON.stringify(m)).not.toMatch(/lena@x|\+234|u1|manage_team/);
  });
  it("defaults the role, nulls a blank title, and skips rows with no name", () => {
    expect(shapeProjectTeam([{ display_name: " Cody ", job_title: "  " }, { display_name: "  " }, {}])).toEqual([{ name: "Cody", role: "Team member", title: null }]);
    expect(shapeProjectTeam(null)).toEqual([]);
  });
});
