import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { ProjectTimeline } from "@/components/dashboard/ProjectTimeline";
import { ProjectTeamCard } from "@/components/dashboard/ProjectTeamCard";
import { buildTimeline } from "@/domain/projects/timeline";

const rows = [{ to_status: "under_review", created_at: "2026-10-02T10:00:00Z", reason: "INTERNAL note", actor_name: "Jane Founder" }];

describe("ProjectTimeline", () => {
  it("client: label, date and 'Dalolx team' — no person, no reason", () => {
    const html = renderToString(<ProjectTimeline audience="client" events={buildTimeline(rows, [], "client")} />);
    expect(html).toContain("Under review by the Dalolx team");
    expect(html).toContain("2 Oct 2026 · Dalolx team");
    expect(html).not.toMatch(/Jane|INTERNAL|Reason/);
  });
  it("team: also shows who and why", () => {
    const html = renderToString(<ProjectTimeline audience="team" events={buildTimeline(rows, [], "team")} />);
    expect(html).toContain("2 Oct 2026 · Jane Founder");
    expect(html).toContain("Reason: INTERNAL note");
  });
  it("a client component given team events still never prints the reason (the audience prop gates it too)", () => {
    const html = renderToString(<ProjectTimeline audience="client" events={buildTimeline(rows, [], "team")} />);
    expect(html).not.toContain("INTERNAL");
  });
  it("empty state; text is escaped", () => {
    expect(renderToString(<ProjectTimeline audience="client" events={[]} />)).toContain("Nothing has happened on this project yet.");
    const html = renderToString(<ProjectTimeline audience="team" events={buildTimeline([{ to_status: "submitted", created_at: "2026-10-02T10:00:00Z", reason: "<img src=x onerror=1>" }], [], "team")} />);
    expect(html).not.toContain("<img src=x");
  });
});

describe("ProjectTeamCard", () => {
  it("shows name, role and job title, nothing else", () => {
    const html = renderToString(<ProjectTeamCard members={[{ name: "Lena Lead", role: "Engineer", title: "Head of Engineering" }, { name: "Cody", role: "Engineer", title: null }]} />);
    expect(html).toContain("Your project team");
    expect(html).toContain("Engineer · Head of Engineering");
    expect(html).toContain("Cody");
    expect(html).not.toContain("@");
  });
  it("nobody assigned yet: the friendly placeholder, no list", () => {
    const html = renderToString(<ProjectTeamCard members={[]} />);
    expect(html).toContain("assigning your team");
    expect(html).not.toContain("<ul");
  });
  it("names are escaped", () => {
    expect(renderToString(<ProjectTeamCard members={[{ name: "<script>x()</script>", role: "R", title: null }]} />)).not.toContain("<script>x()");
  });
});
