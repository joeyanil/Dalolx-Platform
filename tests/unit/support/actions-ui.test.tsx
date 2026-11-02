import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));

import { SupportRequestActions } from "@/components/dashboard/SupportRequestActions";
import { SupportRequestList } from "@/components/dashboard/SupportRequestList";
import { GiveConsentButton } from "@/components/dashboard/TestimonialControls";
import { ClientTestimonialPanel } from "@/components/dashboard/TestimonialPanel";

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => { refresh.mockClear(); fetchMock = vi.fn(async () => new Response("{}", { status: 200 })); vi.stubGlobal("fetch", fetchMock); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const actions = (status: string, projectId: string | null = "p1") => render(<SupportRequestActions id="r1" status={status} subject="Cannot see my invoice" category="payment" projectId={projectId} />);

describe("SupportRequestActions", () => {
  it("what is offered depends on the status: open → close only; resolved → follow-up + close; closed → follow-up only", () => {
    const html = (status: string) => renderToString(<SupportRequestActions id="r1" status={status} subject="S" category="other" projectId={null} />);
    expect(html("open")).toContain("Close request");
    expect(html("open")).not.toContain("Send a follow-up");
    expect(html("in_progress")).not.toContain("Send a follow-up");
    expect(html("resolved")).toContain("Send a follow-up");
    expect(html("resolved")).toContain("Close request");
    expect(html("closed")).toContain("Send a follow-up");
    expect(html("closed")).not.toContain("Close request");
  });
  it("closing asks first (it is final); 'Keep it open' sends nothing", async () => {
    const u = userEvent.setup();
    actions("open");
    await u.click(screen.getByRole("button", { name: "Close request" }));
    expect(screen.getByText(/Closing is final/)).toBeTruthy();
    await u.click(screen.getByRole("button", { name: "Keep it open" }));
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("confirming posts to the close route of THIS request and refreshes", async () => {
    const u = userEvent.setup();
    actions("open");
    await u.click(screen.getByRole("button", { name: "Close request" }));
    await u.click(screen.getByRole("button", { name: "Yes, close it" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/support-requests/r1/close");
  });
  it("a follow-up needs 10+ characters; it posts a NEW request pointing at this one, same category and project, with a 'Follow-up:' subject", async () => {
    const u = userEvent.setup();
    actions("resolved");
    await u.click(screen.getByRole("button", { name: "Send a follow-up" }));
    const send = screen.getByRole("button", { name: "Send follow-up" });
    expect(send).toBeDisabled();
    await u.type(screen.getByLabelText(/Your follow-up/), "It still does not show up.");
    await u.click(send);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/support-requests");
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ category: "payment", subject: "Follow-up: Cannot see my invoice", body: "It still does not show up.", followsRequestId: "r1", projectId: "p1" });
  });
  it("a follow-up on a request without a project sends no projectId; the subject never exceeds 120 characters", async () => {
    const u = userEvent.setup();
    render(<SupportRequestActions id="r1" status="closed" subject={"x".repeat(120)} category="other" projectId={null} />);
    await u.click(screen.getByRole("button", { name: "Send a follow-up" }));
    await u.type(screen.getByLabelText(/Your follow-up/), "Something else came up.");
    await u.click(screen.getByRole("button", { name: "Send follow-up" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect("projectId" in body).toBe(false);
    expect(body.subject.length).toBe(120);
  });
  it("the daily-limit refusal is shown as an alert and the text is kept", async () => {
    const u = userEvent.setup();
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: "You have sent several requests today." }), { status: 429 }));
    actions("resolved");
    await u.click(screen.getByRole("button", { name: "Send a follow-up" }));
    await u.type(screen.getByLabelText(/Your follow-up/), "It still does not show up.");
    await u.click(screen.getByRole("button", { name: "Send follow-up" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/several requests today/);
    expect((screen.getByLabelText(/Your follow-up/) as HTMLTextAreaElement).value).toBe("It still does not show up.");
    expect(refresh).not.toHaveBeenCalled();
  });
  it("a refusal on close is shown and nothing refreshes", async () => {
    const u = userEvent.setup();
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: "this request is already closed" }), { status: 409 }));
    actions("open");
    await u.click(screen.getByRole("button", { name: "Close request" }));
    await u.click(screen.getByRole("button", { name: "Yes, close it" }));
    expect((await screen.findByRole("alert")).textContent).toBe("this request is already closed");
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("the request list shows the actions and follow-up marker", () => {
  const row = { id: "r1", subject: "S1", category: "payment", status: "resolved", body: "Body text here.", response: "Done.", responded_at: null, created_at: "2026-10-01T10:00:00Z", projects: null, follows_request_id: "r0", project_id: null };
  it("renders the follow-up and close buttons for a resolved request and marks follow-ups", () => {
    const html = renderToString(<SupportRequestList rows={[row]} />);
    expect(html).toContain("Send a follow-up");
    expect(html).toContain("Close request");
    expect(html).toContain("· follow-up");
  });
});

describe("GiveConsentButton / testimonial panel", () => {
  it("asks first, explains it stays private, and 'Not now' sends nothing", async () => {
    const u = userEvent.setup();
    render(<GiveConsentButton testimonialId="t1" />);
    await u.click(screen.getByRole("button", { name: "Allow publishing again" }));
    expect(screen.getByText(/stays private until the team publishes it/)).toBeTruthy();
    await u.click(screen.getByRole("button", { name: "Not now" }));
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("confirming posts to the consent route of THIS testimonial and refreshes", async () => {
    const u = userEvent.setup();
    render(<GiveConsentButton testimonialId="t1" />);
    await u.click(screen.getByRole("button", { name: "Allow publishing again" }));
    await u.click(screen.getByRole("button", { name: "Yes, allow it" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/testimonials/t1/consent");
  });
  const t = (o: object) => ({ id: "t1", quote: "Great.", original_quote: "Great.", visibility: "private" as const, client_consent_given: false, created_at: "2026-10-01T10:00:00Z", ...o });
  it("the panel offers it only when consent is off; with consent on it offers withdraw instead", () => {
    const off = renderToString(<ClientTestimonialPanel projectId="p" projectStatus="completed" testimonial={t({})} defaultName="A" />);
    expect(off).toContain("Allow publishing again");
    expect(off).not.toContain("Withdraw my consent");
    const on = renderToString(<ClientTestimonialPanel projectId="p" projectStatus="completed" testimonial={t({ client_consent_given: true })} defaultName="A" />);
    expect(on).toContain("Withdraw my consent");
    expect(on).not.toContain("Allow publishing again");
  });
});
