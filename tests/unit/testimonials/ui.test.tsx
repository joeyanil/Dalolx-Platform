import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));

import { ClientTestimonialPanel, TestimonialModerationList, type ClientTestimonial, type TeamTestimonial } from "@/components/dashboard/TestimonialPanel";
import { ModerateTestimonialControls, TestimonialForm, WithdrawConsentButton } from "@/components/dashboard/TestimonialControls";

const P = "11111111-1111-1111-1111-111111111111";
const row = (o: Partial<ClientTestimonial> = {}): ClientTestimonial => ({
  id: "t1", quote: "They delivered on time.", original_quote: "They delivered on time.", visibility: "private", client_consent_given: true, created_at: "2026-10-01T10:00:00Z", ...o,
});
const teamRow = (o: Partial<TeamTestimonial> = {}): TeamTestimonial => ({
  ...row(), author_name: "Sam Client", author_title: "CTO", organizations: { name: "Acme" }, projects: { title: "Website" }, ...o,
});

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  refresh.mockClear();
  fetchMock = vi.fn(async () => new Response(JSON.stringify({ status: "ok" }), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("ClientTestimonialPanel (server component)", () => {
  it("shows nothing while the project is still running", () => {
    expect(renderToString(<ClientTestimonialPanel projectId={P} projectStatus="in_progress" testimonial={null} defaultName="Sam" />)).toBe("");
  });
  it("completed project without feedback: the form, with the profile name prefilled", () => {
    const html = renderToString(<ClientTestimonialPanel projectId={P} projectStatus="completed" testimonial={null} defaultName="Sam Client" />);
    expect(html).toContain("Share your feedback");
    expect(html).toContain('value="Sam Client"');
    expect(html).toContain("may publish this on its website");
  });
  it("after submitting, the form is never shown twice — a thank-you with the date instead", () => {
    const html = renderToString(<ClientTestimonialPanel projectId={P} projectStatus="completed" testimonial={row()} defaultName="Sam" />);
    expect(html).not.toContain("<form");
    expect(html).toContain("Thank you — submitted on 1 Oct 2026");
  });
  it("a closed project that already has feedback also shows the thank-you, not the form", () => {
    const html = renderToString(<ClientTestimonialPanel projectId={P} projectStatus="closed" testimonial={row()} defaultName="Sam" />);
    expect(html).not.toContain('aria-label="Share your feedback"');
  });
  it("consented and unedited: only 'What we publish'; with a withdraw button", () => {
    const html = renderToString(<ClientTestimonialPanel projectId={P} projectStatus="completed" testimonial={row()} defaultName="Sam" />);
    expect(html).toContain('data-testid="what-we-publish"');
    expect(html).not.toContain('data-testid="what-you-wrote"');
    expect(html).toContain("Withdraw my consent");
    expect(html).toContain("Awaiting review");
  });
  it("edited by the team: shows BOTH 'What we publish' and 'What you wrote'", () => {
    const html = renderToString(<ClientTestimonialPanel projectId={P} projectStatus="completed" testimonial={row({ quote: "A great team.", original_quote: "They delivered on time.", visibility: "public" })} defaultName="Sam" />);
    expect(html).toContain("A great team.");
    expect(html).toContain("What we publish");
    expect(html).toContain("What you wrote");
    expect(html).toContain("They delivered on time.");
    expect(html).toContain("Published");
  });
  it("without consent: private notice, no 'What we publish', no withdraw button", () => {
    const html = renderToString(<ClientTestimonialPanel projectId={P} projectStatus="completed" testimonial={row({ client_consent_given: false })} defaultName="Sam" />);
    expect(html).toContain("not published");
    expect(html).not.toContain("What we publish");
    expect(html).not.toContain("Withdraw my consent");
  });
  it("HTML in the text is escaped, never interpreted", () => {
    const html = renderToString(<ClientTestimonialPanel projectId={P} projectStatus="completed" testimonial={row({ quote: "<script>x()</script>", original_quote: "<script>x()</script>" })} defaultName="Sam" />);
    expect(html).not.toContain("<script>x()");
    expect(html).toContain("&lt;script&gt;");
  });
});

describe("TestimonialForm", () => {
  it("blocks submit until the feedback is 10+ characters and a name is present — no request is made", async () => {
    const user = userEvent.setup();
    render(<TestimonialForm projectId={P} defaultName="" />);
    const send = screen.getByRole("button", { name: "Send feedback" });
    expect(send).toBeDisabled();
    await user.type(screen.getByLabelText("Your feedback"), "too short");
    await user.type(screen.getByLabelText("Your name"), "Sam");
    expect(send).toBeDisabled();
    await user.type(screen.getByLabelText("Your feedback"), "er no longer");
    expect(send).toBeEnabled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("posts the feedback with consent only when the box is ticked, then refreshes", async () => {
    const user = userEvent.setup();
    render(<TestimonialForm projectId={P} defaultName="Sam Client" />);
    await user.type(screen.getByLabelText("Your feedback"), "They delivered on time.");
    await user.click(screen.getByRole("button", { name: "Send feedback" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ projectId: P, quote: "They delivered on time.", authorName: "Sam Client", consent: false });
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/testimonials");
  });
  it("ticked consent is sent as true", async () => {
    const user = userEvent.setup();
    render(<TestimonialForm projectId={P} defaultName="Sam" />);
    await user.type(screen.getByLabelText("Your feedback"), "They delivered on time.");
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Send feedback" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body).consent).toBe(true);
  });
  it("shows the server's refusal as an alert and does not refresh; double submit is blocked while loading", async () => {
    const user = userEvent.setup();
    let release!: () => void;
    fetchMock.mockImplementationOnce(() => new Promise((res) => { release = () => res(new Response(JSON.stringify({ error: "feedback was already submitted for this project" }), { status: 409 })); }));
    render(<TestimonialForm projectId={P} defaultName="Sam" />);
    await user.type(screen.getByLabelText("Your feedback"), "They delivered on time.");
    await user.click(screen.getByRole("button", { name: "Send feedback" }));
    expect(screen.getByRole("button", { name: /Send feedback/ })).toBeDisabled();
    release();
    expect((await screen.findByRole("alert")).textContent).toMatch(/already submitted/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("WithdrawConsentButton", () => {
  it("needs a confirm step, and 'Keep it' sends nothing", async () => {
    const user = userEvent.setup();
    render(<WithdrawConsentButton testimonialId="t1" />);
    await user.click(screen.getByRole("button", { name: "Withdraw my consent" }));
    await user.click(screen.getByRole("button", { name: "Keep it" }));
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("confirming posts to the withdraw route of THIS testimonial and refreshes", async () => {
    const user = userEvent.setup();
    render(<WithdrawConsentButton testimonialId="t1" />);
    await user.click(screen.getByRole("button", { name: "Withdraw my consent" }));
    await user.click(screen.getByRole("button", { name: "Yes, withdraw" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/testimonials/t1/withdraw");
  });
});

describe("TestimonialModerationList (team)", () => {
  it("founders get Publish / Edit wording; Publish is absent (with the reason) when the client gave no consent", () => {
    const html = renderToString(<TestimonialModerationList canModerate rows={[teamRow({ id: "a" }), teamRow({ id: "b", client_consent_given: false })]} />);
    expect(html.match(/Edit wording/g)?.length).toBe(2);
    expect(html.match(/>Publish</g)?.length).toBe(1);
    expect(html).toContain("did not agree to publish it");
    expect(html).toContain("no consent");
  });
  it("a non-founder sees the list read-only with no buttons at all", () => {
    const html = renderToString(<TestimonialModerationList canModerate={false} rows={[teamRow()]} />);
    expect(html).not.toContain("Publish");
    expect(html).not.toContain("Edit wording");
    expect(html).toContain("Only founders and the owner");
  });
  it("shows an 'edited' badge and the original wording inside an expandable section", () => {
    const html = renderToString(<TestimonialModerationList canModerate rows={[teamRow({ quote: "A great team.", original_quote: "They delivered on time." })]} />);
    expect(html).toContain("edited");
    expect(html).toContain("<details");
    expect(html).toContain("They delivered on time.");
  });
  it("a published row offers Unpublish, not Publish; organization and project names are shown", () => {
    const html = renderToString(<TestimonialModerationList canModerate rows={[teamRow({ visibility: "public" })]} />);
    expect(html).toContain("Unpublish");
    expect(html).not.toContain(">Publish<");
    expect(html).toContain("Acme");
    expect(html).toContain("Website");
  });
});

describe("ModerateTestimonialControls", () => {
  it("publish posts to the publish route of this testimonial", async () => {
    const user = userEvent.setup();
    render(<ModerateTestimonialControls id="t9" quote="They delivered on time." canPublish canUnpublish={false} />);
    await user.click(screen.getByRole("button", { name: "Publish" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/testimonials/t9/publish");
  });
  it("editing: Save is blocked under 10 characters; saving PATCHes the new wording", async () => {
    const user = userEvent.setup();
    render(<ModerateTestimonialControls id="t9" quote="They delivered on time." canPublish canUnpublish={false} />);
    await user.click(screen.getByRole("button", { name: "Edit wording" }));
    const box = screen.getByLabelText(/Wording/);
    await user.clear(box);
    await user.type(box, "short");
    expect(screen.getByRole("button", { name: "Save wording" })).toBeDisabled();
    await user.clear(box);
    await user.type(box, "A great team.");
    await user.click(screen.getByRole("button", { name: "Save wording" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/testimonials/t9");
    expect(fetchMock.mock.calls[0]![1].method).toBe("PATCH");
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ quote: "A great team." });
  });
  it("a refusal from the server is shown as an alert", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: "forbidden" }), { status: 403 }));
    render(<ModerateTestimonialControls id="t9" quote="They delivered on time." canPublish canUnpublish={false} />);
    await user.click(screen.getByRole("button", { name: "Publish" }));
    expect((await screen.findByRole("alert")).textContent).toBe("forbidden");
    expect(refresh).not.toHaveBeenCalled();
  });
});
