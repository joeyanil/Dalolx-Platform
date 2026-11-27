import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { createFakeSupabase, type FakeResult } from "../../mocks/fake-supabase";

let fake = createFakeSupabase({});
vi.mock("@/server/supabase/server-client", () => ({ createServerSupabaseClient: async () => fake.client }));
vi.mock("@/server/messaging/list-conversations", () => ({
  listConversationSummaries: async () => [{ unreadCount: 2 }, { unreadCount: 3 }],
}));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  redirect: (to: string) => { throw new Error(`NEXT_REDIRECT:${to}`); },
  usePathname: () => "/",
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
}));
// Client-only children that hit fetch/browser APIs aren't under test here.
vi.mock("@/components/dashboard/MilestoneResponseActions", () => ({ MilestoneResponseActions: () => <button>respond</button> }));
vi.mock("@/components/dashboard/DownloadFileButton", () => ({ DownloadFileButton: ({ label }: { label: string }) => <span>{label}</span> }));
vi.mock("@/components/dashboard/MoveToConsultationButton", () => ({ MoveToConsultationButton: () => <button>Move to consultation</button> }));
vi.mock("@/components/dashboard/ChangeRequestDecisionButtons", () => ({ ChangeRequestDecisionButtons: () => <button>decide</button> }));
const writeAuditEvent = vi.fn<(event: unknown) => Promise<void>>(async () => {});
vi.mock("@/server/audit/log", () => ({ writeAuditEvent: (event: unknown) => writeAuditEvent(event) }));

function use(tables: Record<string, FakeResult>, opts?: Parameters<typeof createFakeSupabase>[1]) {
  fake = createFakeSupabase(tables, opts);
}
async function renderPage(Page: (p: never) => Promise<React.ReactElement> | React.ReactElement, props: unknown = {}) {
  const ui = await (Page as (p: unknown) => Promise<React.ReactElement>)(props);
  return render(ui);
}

beforeEach(() => { use({}); writeAuditEvent.mockClear(); });
afterEach(() => cleanup());

describe("client /dashboard/projects (list)", () => {
  it("shows the spec empty state with a Submit CTA when there are no projects", async () => {
    use({ projects: { data: [] } });
    const { default: Page } = await import("@/app/(client)/dashboard/projects/page");
    await renderPage(Page);
    expect(screen.getByText("No projects yet")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /submit new request/i }).length).toBeGreaterThan(0);
  });
  it("renders each project with its status and a next-action nudge", async () => {
    use({ projects: { data: [{ id: "p1", title: "Brand site", status: "quote_sent", created_at: "2026-01-01", updated_at: "2026-02-01" }] } });
    const { default: Page } = await import("@/app/(client)/dashboard/projects/page");
    await renderPage(Page);
    expect(screen.getByRole("link", { name: /Brand site/ })).toHaveAttribute("href", "/dashboard/projects/p1");
    expect(screen.getByText("Quote ready")).toBeInTheDocument();
    expect(screen.getByText(/quote is ready/i)).toBeInTheDocument();
  });
  it("throws (→ error.tsx retry) on a failed query instead of showing a false empty state", async () => {
    use({ projects: { data: null, error: { message: "connection reset" } } });
    const { default: Page } = await import("@/app/(client)/dashboard/projects/page");
    await expect((Page as () => Promise<unknown>)()).rejects.toThrow("Could not load your projects.");
  });
});

describe("client /dashboard (home)", () => {
  const project = { id: "p1", title: "Brand site", status: "in_progress", updated_at: "2026-02-01", created_at: "2026-01-01" };
  it("says nothing needs attention when there are projects but no pending actions", async () => {
    use({ projects: { data: [project] } });
    const { default: Page } = await import("@/app/(client)/dashboard/page");
    await renderPage(Page);
    expect(screen.getByText("Nothing needs your attention right now")).toBeInTheDocument();
  });
  it("shows the first-request prompt (not 'all caught up') when the client has no projects at all", async () => {
    use({ projects: { data: [] } });
    const { default: Page } = await import("@/app/(client)/dashboard/page");
    await renderPage(Page);
    expect(screen.getByText("No projects yet")).toBeInTheDocument();
    expect(screen.queryByText("Nothing needs your attention right now")).toBeNull();
  });
  it("surfaces each pending action type with a link to the right place", async () => {
    use({
      projects: { data: [project] },
      quotes: { data: [{ id: "q1", project_id: "p1", status: "sent", projects: { title: "Brand site" } }] },
      contract_versions: { data: [{ id: "cv1", state: "sent", contracts: { project_id: "p1", projects: { title: "Brand site" } } }] },
      milestones: { data: [{ id: "m1", title: "Design", project_id: "p1", status: "delivered", projects: { title: "Brand site" } }] },
      payments: { data: [{ id: "pay1", method: "cbe", amount: "500", currency: "ETB", rejected_reason: "Receipt unreadable" }] },
    });
    const { default: Page } = await import("@/app/(client)/dashboard/page");
    await renderPage(Page);
    expect(screen.queryByText("Nothing needs your attention right now")).toBeNull();
    expect(screen.getByRole("link", { name: /quote is ready/i })).toHaveAttribute("href", "/dashboard/projects/p1");
    expect(screen.getByRole("link", { name: /contract is waiting/i })).toHaveAttribute("href", "/dashboard/projects/p1");
    expect(screen.getByRole("link", { name: /Milestone delivered: Design/ })).toHaveAttribute("href", "/dashboard/projects/p1/milestones");
    expect(screen.getByRole("link", { name: /payment was rejected/i })).toHaveAttribute("href", "/dashboard/payments");
  });
  it("sums unread messages across conversations", async () => {
    use({ projects: { data: [project] } });
    const { default: Page } = await import("@/app/(client)/dashboard/page");
    await renderPage(Page);
    expect(screen.getByRole("link", { name: /Unread messages/ })).toHaveTextContent("5");
  });
  it("never claims 'all caught up' when a pending-action query failed", async () => {
    use({ projects: { data: [project] }, quotes: { data: null, error: { message: "boom" } } });
    const { default: Page } = await import("@/app/(client)/dashboard/page");
    await expect((Page as () => Promise<unknown>)()).rejects.toThrow("Could not load your dashboard.");
  });
});

describe("client /dashboard/projects/:id/milestones", () => {
  const params = Promise.resolve({ id: "p1" });
  it("404s (non-revealing) when the project isn't visible to the caller", async () => {
    use({ projects: { data: null }, milestones: { data: [] } });
    const { default: Page } = await import("@/app/(client)/dashboard/projects/[id]/milestones/page");
    await expect((Page as (p: unknown) => Promise<unknown>)({ params })).rejects.toThrow("NEXT_NOT_FOUND");
  });
  it("shows the spec empty state when there are no milestones", async () => {
    use({ projects: { data: [{ id: "p1", title: "Brand site" }] }, milestones: { data: [] } });
    const { default: Page } = await import("@/app/(client)/dashboard/projects/[id]/milestones/page");
    await renderPage(Page, { params });
    expect(screen.getByText("No milestones defined yet")).toBeInTheDocument();
  });
  it("offers the response actions only for delivered milestones", async () => {
    use({
      projects: { data: [{ id: "p1", title: "Brand site" }] },
      milestones: { data: [
        { id: "m1", title: "Design", amount: 500, sequence: 1, status: "delivered", first_review_deadline: "2026-03-01", milestone_deliverables: [] },
        { id: "m2", title: "Build", amount: 900, sequence: 2, status: "pending", milestone_deliverables: [] },
      ] },
    });
    const { default: Page } = await import("@/app/(client)/dashboard/projects/[id]/milestones/page");
    await renderPage(Page, { params });
    expect(screen.getAllByRole("button", { name: "respond" })).toHaveLength(1);
    expect(screen.getByText(/respond by/)).toBeInTheDocument();
  });
  it("throws on a milestones query failure", async () => {
    use({ projects: { data: [{ id: "p1", title: "x" }] }, milestones: { data: null, error: { message: "boom" } } });
    const { default: Page } = await import("@/app/(client)/dashboard/projects/[id]/milestones/page");
    await expect((Page as (p: unknown) => Promise<unknown>)({ params })).rejects.toThrow("Could not load milestones");
  });
});

describe("team /team/requests", () => {
  it("lists new SUBMITTED/UNDER_REVIEW projects and filters by those statuses", async () => {
    use({
      projects: { data: [{ id: "p9", title: "New shop", status: "submitted", created_at: "2026-01-01", organizations: { name: "Acme" } }] },
      change_requests: { data: [] },
    }, { rpc: { fn_has_permission: true } });
    const { default: Page } = await import("@/app/(team)/team/requests/page");
    await renderPage(Page);
    expect(screen.getByRole("link", { name: "New shop" })).toHaveAttribute("href", "/team/projects/p9");
    expect(screen.getByText(/Acme/)).toBeInTheDocument();
    const inCall = fake.calls.find((c) => c.table === "projects" && c.method === "in");
    expect(inCall?.args).toEqual(["status", ["submitted", "under_review"]]);
  });
  it("hides Move-to-consultation without manage_projects permission", async () => {
    use({ projects: { data: [{ id: "p9", title: "New shop", status: "submitted", created_at: "2026-01-01", organizations: { name: "Acme" } }] }, change_requests: { data: [] } });
    const { default: Page } = await import("@/app/(team)/team/requests/page");
    await renderPage(Page);
    expect(screen.queryByRole("button", { name: "Move to consultation" })).toBeNull();
  });
  it("keeps the existing change-request review working, pending first", async () => {
    use({
      projects: { data: [] },
      change_requests: { data: [
        { id: "c1", description: "old one", status: "approved", created_at: "2026-01-01", projects: { id: "p1", title: "A" } },
        { id: "c2", description: "needs decision", status: "pending", created_at: "2026-02-01", projects: { id: "p1", title: "A" } },
      ] },
    });
    const { default: Page } = await import("@/app/(team)/team/requests/page");
    await renderPage(Page);
    expect(screen.getByText("No new requests")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "decide" })).toHaveLength(1);
    const text = document.body.textContent ?? "";
    expect(text.indexOf("needs decision")).toBeLessThan(text.indexOf("old one"));
  });
  it("throws when either query fails", async () => {
    use({ projects: { data: null, error: { message: "boom" } }, change_requests: { data: [] } });
    const { default: Page } = await import("@/app/(team)/team/requests/page");
    await expect((Page as () => Promise<unknown>)()).rejects.toThrow("Could not load requests.");
  });
});

describe("team /team (overview)", () => {
  it("shows the four operational counts linking to their queues", async () => {
    use({ projects: { data: [], count: 7 }, payments: { data: [], count: 3 }, disputes: { data: [], count: 1 } });
    const { default: Page } = await import("@/app/(team)/team/page");
    await renderPage(Page);
    expect(screen.getByRole("link", { name: /Pending requests/ })).toHaveAttribute("href", "/team/requests");
    expect(screen.getByRole("link", { name: /Payments awaiting review/ })).toHaveTextContent("3");
    expect(screen.getByRole("link", { name: /Open disputes/ })).toHaveTextContent("1");
    expect(screen.getByText("No projects yet")).toBeInTheDocument();
  });
});

describe("team /team/projects (list + filters)", () => {
  it("applies status and client filters to the query", async () => {
    use({ projects: { data: [] }, organizations: { data: [{ id: "o1", name: "Acme" }] } });
    const { default: Page } = await import("@/app/(team)/team/projects/page");
    await renderPage(Page, { searchParams: Promise.resolve({ status: "in_progress", client: "o1" }) });
    const eqs = fake.calls.filter((c) => c.table === "projects" && c.method === "eq").map((c) => c.args);
    expect(eqs).toContainEqual(["status", "in_progress"]);
    expect(eqs).toContainEqual(["organization_id", "o1"]);
    expect(screen.getByText("Nothing matches those filters")).toBeInTheDocument();
  });
  it("preserves the client filter when switching status chips", async () => {
    use({ projects: { data: [] }, organizations: { data: [{ id: "o1", name: "Acme" }] } });
    const { default: Page } = await import("@/app/(team)/team/projects/page");
    await renderPage(Page, { searchParams: Promise.resolve({ client: "o1" }) });
    // the chip also carries the number of projects in that stage, so match the name by its start
    expect(screen.getByRole("link", { name: /^Completed/ })).toHaveAttribute("href", "/team/projects?status=completed&client=o1");
  });
});

describe("owner /owner/audit-logs (Invariant 12)", () => {
  it("writes its own AUDIT_LOG_ACCESSED event on every page view, and shows the disclosure note", async () => {
    use({ audit_logs: { data: [] } });
    const { default: Page } = await import("@/app/(owner)/owner/audit-logs/page");
    await renderPage(Page, { searchParams: Promise.resolve({}) });
    expect(writeAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ actorId: "user-1", action: "AUDIT_LOG_ACCESSED", entityType: "audit_logs" }));
    expect(screen.getByText(/access to this page is logged/i)).toBeInTheDocument();
  });
  it("throws on a query failure without suppressing the access event already sent", async () => {
    use({ audit_logs: { data: null, error: { message: "boom" } } });
    const { default: Page } = await import("@/app/(owner)/owner/audit-logs/page");
    await expect((Page as (p: unknown) => Promise<unknown>)({ searchParams: Promise.resolve({}) })).rejects.toThrow("Could not load audit logs.");
    expect(writeAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: "AUDIT_LOG_ACCESSED" }));
  });
});
