import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));

import { canOpenDispute, openDispute, type DisputeRow } from "@/domain/projects/disputes";
import { DisputePanel } from "@/components/dashboard/DisputePanel";
import { RaiseDisputeForm, ResolveDisputeForm } from "@/components/dashboard/DisputeControls";

const ALL = ["inquiry", "consultation", "quote_sent", "quote_accepted", "contract_sent", "contract_accepted", "deposit_pending", "in_progress", "milestone_review", "revision_requested", "milestone_approved", "on_hold", "disputed", "completed", "closed", "cancelled"];

describe("canOpenDispute is derived from the state machine", () => {
  it("is true exactly where the state machine allows a transition to 'disputed'", () => {
    const allowed = ALL.filter(canOpenDispute);
    expect(allowed.sort()).toEqual(["in_progress", "milestone_review"]);
  });
  it("is false for an unknown status (never offers a button on bad data)", () => {
    expect(canOpenDispute("nonsense")).toBe(false);
  });
});

const row = (o: Partial<DisputeRow>): DisputeRow => ({ id: "d1", milestone_id: null, reason: "Late delivery", description: null, status: "open", resolution: null, created_at: "2026-10-01T10:00:00Z", resolved_at: null, ...o });

describe("DisputePanel", () => {
  it("renders nothing at all when there is nothing to show or do", () => {
    expect(renderToString(<DisputePanel audience="client" disputes={[]} />)).toBe("");
  });
  it("an open dispute shows reason, details, the pause notice, and the viewer's action", () => {
    const html = renderToString(<DisputePanel audience="client" disputes={[row({ description: "Nothing arrived" })]} openAction={() => <i>ACTION</i>} />);
    expect(html).toContain("Late delivery");
    expect(html).toContain("Nothing arrived");
    expect(html).toContain("paused while Dalolx&#x27;s founders review");
    expect(html).toContain("ACTION");
    expect(html).toContain('data-testid="open-dispute"');
  });
  it("team and client see different guidance for the same dispute", () => {
    const team = renderToString(<DisputePanel audience="team" disputes={[row({})]} />);
    expect(team).toContain("resolved by a founder or the owner");
    expect(team).not.toContain("You will be notified");
  });
  it("the raise action is offered only when no dispute is open", () => {
    expect(renderToString(<DisputePanel audience="client" disputes={[]} raiseAction={<i>RAISE</i>} />)).toContain("RAISE");
    expect(renderToString(<DisputePanel audience="client" disputes={[row({})]} raiseAction={<i>RAISE</i>} />)).not.toContain("RAISE");
  });
  it("resolved disputes show the resolution text to both sides", () => {
    const html = renderToString(<DisputePanel audience="client" disputes={[row({ status: "resolved", resolution: "Redelivered on 5 Oct", resolved_at: "2026-10-05T00:00:00Z" })]} />);
    expect(html).toContain("Redelivered on 5 Oct");
    expect(html).toContain("Resolved");
    expect(html).not.toContain("open-dispute");
  });
  it("user-supplied text is escaped (no HTML injection through a dispute)", () => {
    const html = renderToString(<DisputePanel audience="team" disputes={[row({ reason: "<img src=x onerror=alert(1)>" })]} />);
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img");
  });
  it("openDispute picks the open one", () => {
    expect(openDispute([row({ id: "a", status: "resolved" }), row({ id: "b" })])?.id).toBe("b");
    expect(openDispute([])).toBeUndefined();
    expect(openDispute(null)).toBeUndefined();
  });
});

const fetchMock = vi.fn();
beforeEach(() => { vi.stubGlobal("fetch", fetchMock); fetchMock.mockReset(); refresh.mockReset(); });
afterEach(() => cleanup());
const ok = () => ({ ok: true, json: async () => ({}) });
const fail = (error: string) => ({ ok: false, json: async () => ({ error }) });

describe("RaiseDisputeForm", () => {
  it("is collapsed to a single button until asked", () => {
    render(<RaiseDisputeForm projectId="p1" milestones={[]} />);
    expect(screen.getByRole("button", { name: "Raise a dispute" })).toBeInTheDocument();
    expect(screen.queryByRole("form")).toBeNull();
  });
  it("cannot be submitted without a reason", async () => {
    render(<RaiseDisputeForm projectId="p1" milestones={[]} />);
    await userEvent.click(screen.getByRole("button", { name: "Raise a dispute" }));
    expect(screen.getByRole("button", { name: "Raise dispute" })).toBeDisabled();
  });
  it("posts exactly the contract's body (project, reason, optional details/milestone) and refreshes", async () => {
    fetchMock.mockResolvedValue(ok());
    render(<RaiseDisputeForm projectId="p1" milestones={[{ id: "m1", title: "Design" }]} />);
    await userEvent.click(screen.getByRole("button", { name: "Raise a dispute" }));
    await userEvent.type(screen.getByLabelText(/What is the problem/), "Wrong colours");
    await userEvent.type(screen.getByLabelText(/Details/), "See attached");
    await userEvent.selectOptions(screen.getByLabelText(/one milestone/), "m1");
    await userEvent.click(screen.getByRole("button", { name: "Raise dispute" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/disputes");
    expect(JSON.parse(init.body)).toEqual({ projectId: "p1", reason: "Wrong colours", description: "See attached", milestoneId: "m1" });
  });
  it("omits empty optional fields instead of sending blanks", async () => {
    fetchMock.mockResolvedValue(ok());
    render(<RaiseDisputeForm projectId="p1" milestones={[]} />);
    await userEvent.click(screen.getByRole("button", { name: "Raise a dispute" }));
    await userEvent.type(screen.getByLabelText(/What is the problem/), "X");
    await userEvent.click(screen.getByRole("button", { name: "Raise dispute" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ projectId: "p1", reason: "X" });
    expect(screen.queryByLabelText(/one milestone/)).toBeNull();
  });
  it("shows the server's safe error and does NOT refresh or close", async () => {
    fetchMock.mockResolvedValue(fail("this project already has an open dispute"));
    render(<RaiseDisputeForm projectId="p1" milestones={[]} />);
    await userEvent.click(screen.getByRole("button", { name: "Raise a dispute" }));
    await userEvent.type(screen.getByLabelText(/What is the problem/), "X");
    await userEvent.click(screen.getByRole("button", { name: "Raise dispute" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("already has an open dispute");
    expect(refresh).not.toHaveBeenCalled();
  });
  it("survives a network failure with a friendly message", async () => {
    fetchMock.mockRejectedValue(new Error("offline"));
    render(<RaiseDisputeForm projectId="p1" milestones={[]} />);
    await userEvent.click(screen.getByRole("button", { name: "Raise a dispute" }));
    await userEvent.type(screen.getByLabelText(/What is the problem/), "X");
    await userEvent.click(screen.getByRole("button", { name: "Raise dispute" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not raise the dispute");
  });
});

describe("ResolveDisputeForm", () => {
  it("only offers the milestone outcome when the dispute is about a milestone", () => {
    const { rerender } = render(<ResolveDisputeForm disputeId="d1" hasMilestone={false} />);
    expect(screen.queryByLabelText(/disputed milestone/)).toBeNull();
    rerender(<ResolveDisputeForm disputeId="d1" hasMilestone />);
    expect(screen.getByLabelText(/disputed milestone/)).toBeInTheDocument();
  });
  it("requires a resolution, then posts it with the chosen outcome to the right dispute", async () => {
    fetchMock.mockResolvedValue(ok());
    render(<ResolveDisputeForm disputeId="d9" hasMilestone />);
    expect(screen.getByRole("button", { name: "Resolve dispute" })).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/Resolution/), "Team will redo it");
    await userEvent.selectOptions(screen.getByLabelText(/disputed milestone/), "rework");
    await userEvent.click(screen.getByRole("button", { name: "Resolve dispute" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/disputes/d9/resolve");
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ resolution: "Team will redo it", outcome: "rework" });
  });
  it("reports a forbidden/conflict answer without refreshing", async () => {
    fetchMock.mockResolvedValue(fail("dispute already resolved"));
    render(<ResolveDisputeForm disputeId="d1" hasMilestone={false} />);
    await userEvent.type(screen.getByLabelText(/Resolution/), "ok");
    await userEvent.click(screen.getByRole("button", { name: "Resolve dispute" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("already resolved");
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("pages are wired (source-level, so removing the panel turns this red)", async () => {
  const { readFileSync } = await import("node:fs");
  it("the client project page offers raising only through canOpenDispute", () => {
    const s = readFileSync("src/app/(client)/dashboard/projects/[id]/page.tsx", "utf8");
    expect(s).toContain("canOpenDispute(project.status)");
    expect(s).toContain("<RaiseDisputeForm");
    expect(s).toContain('audience="client"');
  });
  it("the team project page offers resolve ONLY to a founder/owner (checked server-side with fn_is_founder_or_owner)", () => {
    const s = readFileSync("src/app/(team)/team/projects/[id]/page.tsx", "utf8");
    expect(s).toContain('supabase.rpc("fn_is_founder_or_owner")');
    expect(s).toMatch(/isFounderOrOwner === true \? \(\s*<ResolveDisputeForm/);
  });
});
