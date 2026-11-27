import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChecklistCard } from "@/components/dashboard/ui/ChecklistCard";
import { KpiCard } from "@/components/dashboard/ui/KpiCard";
import { PipelineBar } from "@/components/dashboard/ui/PipelineBar";
import { ProgressBar } from "@/components/dashboard/ui/ProgressBar";
import { ProjectJourney } from "@/components/dashboard/ui/ProjectJourney";
import { getAreaNav, isNavActive } from "@/components/dashboard/shell/nav-config";
import { formatMoney, relativeDays, stageIndex, statusLabel } from "@/lib/project-status";
import { categorySchema, serviceSchema } from "@/validation/services";

describe("project status helpers", () => {
  it("places every status in a stage and cancelled in none", () => {
    for (const s of ["submitted", "quote_sent", "deposit_pending", "milestone_review", "completed"]) expect(stageIndex(s)).toBeGreaterThanOrEqual(0);
    expect(stageIndex("cancelled")).toBe(-1);
  });
  it("words statuses for people", () => {
    expect(statusLabel("deposit_pending")).toBe("Deposit needed");
    expect(statusLabel("something_new")).toBe("something new");
  });
  it("formats money in the stated currency and survives a bad code", () => {
    expect(formatMoney(800, "USD")).toBe("$800.00");
    expect(formatMoney(5, "ZZZZ")).toContain("5");
  });
  it("says when things are due in plain words", () => {
    const now = Date.parse("2026-11-10T12:00:00Z");
    expect(relativeDays("2026-11-10T12:00:00Z", now)).toBe("today");
    expect(relativeDays("2026-11-11T12:00:00Z", now)).toBe("tomorrow");
    expect(relativeDays("2026-11-15T12:00:00Z", now)).toBe("in 5 days");
    expect(relativeDays("2026-11-08T12:00:00Z", now)).toBe("2 days ago");
  });
});

describe("portal building blocks (server HTML)", () => {
  it("progress bars announce their numbers and use no inline style", () => {
    const html = renderToString(<ProgressBar value={33.4} label="Milestones" />);
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="33"');
    expect(html).not.toMatch(/\sstyle="/);
  });
  it("the journey marks done, current and later stages in words", () => {
    const html = renderToString(<ProjectJourney status="quote_sent" />);
    expect(html).toContain("Request");
    expect(html).toContain("(done)");
    expect(html).toContain("(current)");
    expect(html).toContain("(later)");
    expect(html).not.toMatch(/\sstyle="/);
  });
  it("the pipeline carries every number in text so it reads without colour", () => {
    const html = renderToString(<PipelineBar label="Projects" segments={[{ key: "a", label: "Requests", count: 2, tone: "info" }, { key: "b", label: "Done", count: 0, tone: "neutral" }]} />);
    expect(html).toContain("Requests");
    expect(html).toContain("2");
    expect(html).not.toMatch(/\sstyle="/);
  });
  it("a stat card links only when told to", () => {
    expect(renderToString(<KpiCard label="Open" value={3} />)).not.toContain("<a");
    expect(renderToString(<KpiCard label="Open" value={3} href="/x" />)).toContain('href="/x"');
  });
  it("the first-run checklist names the next step and hides itself when everything is done", () => {
    const steps = [{ label: "A", hint: "h", href: "/a", done: true, cta: "Go A" }, { label: "B", hint: "h", href: "/b", done: false, cta: "Go B" }];
    const html = renderToString(<ChecklistCard title="Getting started" steps={steps} />);
    expect(html).toContain("1 of 2 done");
    expect(html).toContain("Go B");
    expect(html).not.toContain("Go A");
    expect(renderToString(<ChecklistCard title="x" steps={steps.map((s) => ({ ...s, done: true }))} />)).toBe("");
  });
});

describe("navigation data", () => {
  it("carries icon NAMES, never components (components cannot cross from server to client)", () => {
    for (const area of ["client", "team", "owner"] as const) {
      const nav = getAreaNav(area, { isOwner: true });
      for (const e of [...nav.groups.flatMap((g) => g.items), ...nav.mobilePrimary, ...nav.mobileMore]) expect(typeof e.icon).toBe("string");
    }
  });
  it("every page under More is also in the sidebar (nothing is only reachable on a phone)", () => {
    for (const area of ["client", "team", "owner"] as const) {
      const nav = getAreaNav(area, { isOwner: area !== "client" });
      const side = new Set(nav.groups.flatMap((g) => g.items.map((i) => i.href)));
      for (const e of [...nav.mobilePrimary, ...nav.mobileMore]) expect(side.has(e.href), `${area}: ${e.href}`).toBe(true);
    }
  });
  it("matches the front page exactly and other pages by prefix", () => {
    expect(isNavActive("/dashboard", "/dashboard", "/dashboard")).toBe(true);
    expect(isNavActive("/dashboard/projects/1", "/dashboard", "/dashboard")).toBe(false);
    expect(isNavActive("/dashboard/projects/1", "/dashboard/projects", "/dashboard")).toBe(true);
  });
});

describe("service catalogue validation", () => {
  const ok = { categoryId: "3f2504e0-4f89-41d3-9a0c-0305e82c3301", name: "Web apps", slug: "web-apps", description: "x", status: "available" as const };
  it("accepts a good service and rejects a bad address or status", () => {
    expect(serviceSchema.safeParse(ok).success).toBe(true);
    expect(serviceSchema.safeParse({ ...ok, slug: "Web Apps!" }).success).toBe(false);
    expect(serviceSchema.safeParse({ ...ok, status: "maybe" }).success).toBe(false);
  });
  it("accepts a category with just a name and an address", () => {
    expect(categorySchema.safeParse({ name: "Web", slug: "web" }).success).toBe(true);
  });
});
