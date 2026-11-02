import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));

import { SupportRequestForm } from "@/components/dashboard/SupportRequestForm";
import { SupportRequestList, type ClientSupportRow } from "@/components/dashboard/SupportRequestList";
import { SupportRequestControls } from "@/components/dashboard/SupportRequestControls";
import { SupportQueue, type TeamSupportRow } from "@/components/dashboard/SupportQueue";

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => { refresh.mockClear(); fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "r1" }), { status: 201 })); vi.stubGlobal("fetch", fetchMock); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const clientRow = (o: Partial<ClientSupportRow> = {}): ClientSupportRow => ({
  id: "r1", subject: "Cannot see my invoice", category: "payment", status: "open", body: "I cannot find it.", response: null, responded_at: null, created_at: "2026-10-01T10:00:00Z", projects: { title: "Website" }, ...o,
});
const teamRow = (o: Partial<TeamSupportRow> = {}): TeamSupportRow => ({
  id: "r1", subject: "Cannot see my invoice", body: "I cannot find it.", category: "payment", status: "open", response: null, created_at: "2026-10-01T10:00:00Z",
  assigned_to: null, created_by: "c1", follows_request_id: null, organizations: { name: "Acme" }, projects: { title: "Website" }, ...o,
});

describe("SupportRequestForm", () => {
  const fill = async (u: ReturnType<typeof userEvent.setup>) => {
    await u.type(screen.getByLabelText("Subject"), "Cannot see my invoice");
    await u.type(screen.getByLabelText("Your message"), "I cannot find the invoice for the deposit.");
  };
  it("Send is disabled until the subject (3+) and message (10+) are valid; no request is made", async () => {
    const u = userEvent.setup();
    render(<SupportRequestForm projects={[]} />);
    const send = screen.getByRole("button", { name: "Send request" });
    expect(send).toBeDisabled();
    await u.type(screen.getByLabelText("Subject"), "Hi");
    await u.type(screen.getByLabelText("Your message"), "too short");
    expect(send).toBeDisabled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("the project picker appears only when the client has projects", () => {
    const { unmount } = render(<SupportRequestForm projects={[]} />);
    expect(screen.queryByLabelText("Project (optional)")).toBeNull();
    unmount();
    render(<SupportRequestForm projects={[{ id: "p1", title: "Website" }]} />);
    expect(screen.getByLabelText("Project (optional)")).toBeTruthy();
  });
  it("posts category, subject, message and the chosen project — never an organization — then confirms and refreshes", async () => {
    const u = userEvent.setup();
    render(<SupportRequestForm projects={[{ id: "p1", title: "Website" }]} />);
    await u.selectOptions(screen.getByLabelText("What is it about?"), "payment");
    await u.selectOptions(screen.getByLabelText("Project (optional)"), "p1");
    await fill(u);
    await u.click(screen.getByRole("button", { name: "Send request" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/support-requests");
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ category: "payment", subject: "Cannot see my invoice", body: "I cannot find the invoice for the deposit.", projectId: "p1" });
    expect((await screen.findByRole("status")).textContent).toMatch(/we have your request/);
    expect((screen.getByLabelText("Subject") as HTMLInputElement).value).toBe("");
  });
  it("without a project no projectId is sent", async () => {
    const u = userEvent.setup();
    render(<SupportRequestForm projects={[{ id: "p1", title: "Website" }]} />);
    await fill(u);
    await u.click(screen.getByRole("button", { name: "Send request" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect("projectId" in JSON.parse(fetchMock.mock.calls[0]![1].body)).toBe(false);
  });
  it("the daily-limit refusal is shown as an alert, the text is kept and nothing is refreshed", async () => {
    const u = userEvent.setup();
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: "You have sent several requests today." }), { status: 429 }));
    render(<SupportRequestForm projects={[]} />);
    await fill(u);
    await u.click(screen.getByRole("button", { name: "Send request" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/several requests today/);
    expect((screen.getByLabelText("Subject") as HTMLInputElement).value).toBe("Cannot see my invoice");
    expect(refresh).not.toHaveBeenCalled();
  });
  it("a double click sends ONE request", async () => {
    const u = userEvent.setup();
    let release!: () => void;
    fetchMock.mockImplementationOnce(() => new Promise((res) => { release = () => res(new Response("{}", { status: 201 })); }));
    render(<SupportRequestForm projects={[]} />);
    await fill(u);
    const send = screen.getByRole("button", { name: "Send request" });
    await u.click(send);
    await u.click(screen.getByRole("button", { name: /Send request/ }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    release();
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  });
});

describe("SupportRequestList (what the client sees)", () => {
  it("shows the message, the status and the team reply with its date", () => {
    const html = renderToString(<SupportRequestList rows={[clientRow({ status: "resolved", response: "We re-sent the invoice.", responded_at: "2026-10-02T09:00:00Z" })]} />);
    expect(html).toContain("Cannot see my invoice");
    expect(html).toContain("Resolved");
    expect(html).toContain("We re-sent the invoice.");
    expect(html).toContain("Reply from Dalolx · 2 Oct 2026");
    expect(html).toContain("A payment · Website · 1 Oct 2026");
  });
  it("no reply yet: no reply box; empty list has a friendly line", () => {
    expect(renderToString(<SupportRequestList rows={[clientRow()]} />)).not.toContain("support-response");
    expect(renderToString(<SupportRequestList rows={[]} />)).toContain("You have not sent any requests yet.");
  });
  it("nothing internal can appear: no assignee or staff names, and text is escaped", () => {
    const html = renderToString(<SupportRequestList rows={[{ ...clientRow({ body: "<img src=x onerror=1>" }), assigned_to: "SECRET-ASSIGNEE" } as never]} />);
    expect(html).not.toContain("SECRET-ASSIGNEE");
    expect(html).not.toContain("<img src=x");
  });
});

describe("SupportQueue / SupportRequestControls (team)", () => {
  it("handlers get the controls; others read the queue without any", () => {
    const withControls = renderToString(<SupportQueue rows={[teamRow()]} canHandle userId="me" names={{ c1: "Ann" }} />);
    expect(withControls).toContain("Assign to me");
    expect(withControls).toContain("Reply (the client sees this)");
    const readOnly = renderToString(<SupportQueue rows={[teamRow({ response: "Sent." })]} canHandle={false} userId="me" names={{ c1: "Ann" }} />);
    expect(readOnly).not.toContain("Assign to me");
    expect(readOnly).not.toContain("Save");
    expect(readOnly).toContain("Reply: Sent.");
  });
  it("shows organization, requester, project and who it is assigned to", () => {
    const html = renderToString(<SupportQueue rows={[teamRow({ assigned_to: "me" }), teamRow({ id: "r2", assigned_to: "t2" })]} canHandle userId="me" names={{ c1: "Ann", t2: "Tola" }} />);
    expect(html).toContain("Acme · Ann · A payment · Website · 1 Oct 2026");
    expect(html).toContain("Assigned to you");
    expect(html).toContain("Assigned to Tola");
    expect(html).toContain("Take over");
  });
  it("a closed request has no controls", () => {
    const html = renderToString(<SupportQueue rows={[teamRow({ status: "closed" })]} canHandle userId="me" names={{}} />);
    expect(html).toContain("This request is closed.");
    expect(html).not.toContain("Respond");
  });
  it("Assign to me sends only the assignee", async () => {
    const u = userEvent.setup();
    render(<SupportRequestControls id="r1" status="open" response={null} assignedToMe={false} unassigned />);
    await u.click(screen.getByRole("button", { name: "Assign to me" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/support-requests/r1");
    expect(fetchMock.mock.calls[0]![1].method).toBe("PATCH");
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ assignee: "me" });
  });
  it("Unassign sends null", async () => {
    const u = userEvent.setup();
    render(<SupportRequestControls id="r1" status="open" response={null} assignedToMe unassigned={false} />);
    await u.click(screen.getByRole("button", { name: "Unassign me" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ assignee: null });
  });
  it("Save is disabled until something changed, then sends only what changed", async () => {
    const u = userEvent.setup();
    render(<SupportRequestControls id="r1" status="open" response={null} assignedToMe={false} unassigned />);
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    await u.selectOptions(screen.getByLabelText("Status"), "resolved");
    await u.type(screen.getByLabelText("Reply (the client sees this)"), "We re-sent it.");
    await u.click(save);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ status: "resolved", response: "We re-sent it." });
  });
  it("a refusal is shown as an alert and nothing refreshes", async () => {
    const u = userEvent.setup();
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: "this request is closed" }), { status: 409 }));
    render(<SupportRequestControls id="r1" status="open" response={null} assignedToMe={false} unassigned />);
    await u.click(screen.getByRole("button", { name: "Assign to me" }));
    expect((await screen.findByRole("alert")).textContent).toBe("this request is closed");
    expect(refresh).not.toHaveBeenCalled();
  });
});
