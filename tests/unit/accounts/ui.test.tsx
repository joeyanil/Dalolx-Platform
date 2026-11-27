import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));

import { ReinstateAccountButton, SuspendAccountButton } from "@/components/dashboard/AccountSuspensionControls";
import { ClientOrganizationList } from "@/components/dashboard/ClientOrganizationList";
import type { ClientOrgRow, ClientUserRow } from "@/server/organizations/clients-overview";

const user = (o: Partial<ClientUserRow> = {}): ClientUserRow => ({ userId: "u1", name: "Amy Client", email: "amy@acme.test", emailVerified: true, orgRole: "org_admin", status: "active", suspendedAt: null, reason: null, isTeam: false, ...o });
const org = (users: ClientUserRow[]): ClientOrgRow => ({ id: "o1", name: "Acme", projectCount: 1, users });

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  // jsdom has no <dialog> methods
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) { this.removeAttribute("open"); };
  refresh.mockClear(); fetchMock = vi.fn(async () => new Response("{}", { status: 200 })); vi.stubGlobal("fetch", fetchMock); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("ClientOrganizationList (server component)", () => {
  it("founders see Suspend for an active client and Reinstate for a suspended one", () => {
    const html = renderToString(<ClientOrganizationList canManage organizations={[org([user(), user({ userId: "u2", name: "Bob", status: "suspended", suspendedAt: "2026-10-01T00:00:00Z", reason: "unpaid invoice" })])]} />);
    expect(html).toContain("Suspend Amy Client?");
    expect(html).not.toContain("Reinstate Amy Client?");
    expect(html).toContain("Reinstate Bob?");
    expect(html).not.toContain("Suspend Bob?");
    expect(html).toContain("Suspended 1 Oct 2026: unpaid invoice");
    expect(html).toContain("Email verified");
  });
  it("without founder rights there are no buttons at all", () => {
    const html = renderToString(<ClientOrganizationList canManage={false} organizations={[org([user(), user({ userId: "u2", status: "suspended", suspendedAt: "2026-10-01T00:00:00Z" })])]} />);
    expect(html).not.toContain("<dialog");
  });
  it("a team member in a client organization and a deleted account never get a client button", () => {
    const html = renderToString(<ClientOrganizationList canManage organizations={[org([user({ isTeam: true }), user({ userId: "u2", status: "deleted", email: null })])]} />);
    expect(html).not.toContain("<dialog");
    expect(html).toContain("Deleted");
  });
  it("shows counts and an unverified email; user text is escaped", () => {
    const html = renderToString(<ClientOrganizationList canManage={false} organizations={[org([user({ name: "<img src=x onerror=1>", emailVerified: false })])]} />);
    expect(html).toContain("1 project, 1 person");
    expect(html).toContain("Email not verified");
    expect(html).not.toContain("<img src=x");
  });
});

describe("SuspendAccountButton", () => {
  it("opens a confirm dialog; Cancel sends nothing", async () => {
    const u = userEvent.setup();
    render(<SuspendAccountButton userId="u1" name="Amy" kind="client" />);
    await u.click(screen.getByRole("button", { name: "Suspend" }));
    expect(screen.getByText(/Their projects, payments and files are not changed/)).toBeTruthy();
    await u.click(screen.getByRole("button", { name: "Cancel" }));
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("posts to the CLIENT route with the trimmed reason, then refreshes", async () => {
    const u = userEvent.setup();
    render(<SuspendAccountButton userId="u1" name="Amy" kind="client" />);
    await u.click(screen.getByRole("button", { name: "Suspend" }));
    await u.type(document.querySelector("#suspend-reason-u1") as HTMLTextAreaElement, "  unpaid invoice ");
    await u.click(screen.getAllByRole("button", { name: "Suspend" }).at(-1)!);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/clients/u1/suspend");
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ reason: "unpaid invoice" });
  });
  it("without a reason no body is sent; the team kind uses the team route", async () => {
    const u = userEvent.setup();
    render(<SuspendAccountButton userId="t1" name="Eve" kind="team" />);
    await u.click(screen.getByRole("button", { name: "Suspend" }));
    await u.click(screen.getAllByRole("button", { name: "Suspend" }).at(-1)!);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/team/t1/suspend");
    expect(fetchMock.mock.calls[0]![1].body).toBeUndefined();
  });
  it("shows the server's refusal as an alert, keeps the dialog open and does not refresh", async () => {
    const u = userEvent.setup();
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: "this account is already suspended" }), { status: 409 }));
    render(<SuspendAccountButton userId="u1" name="Amy" kind="client" />);
    await u.click(screen.getByRole("button", { name: "Suspend" }));
    await u.click(screen.getAllByRole("button", { name: "Suspend" }).at(-1)!);
    expect((await screen.findByRole("alert")).textContent).toBe("this account is already suspended");
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("ReinstateAccountButton", () => {
  it("confirms, posts to the reinstate route of the right kind, and refreshes", async () => {
    const u = userEvent.setup();
    render(<ReinstateAccountButton userId="u1" name="Amy" kind="client" />);
    await u.click(screen.getByRole("button", { name: "Reinstate" }));
    expect(fetchMock).not.toHaveBeenCalled();
    await u.click(screen.getAllByRole("button", { name: "Reinstate" }).at(-1)!);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/clients/u1/reinstate");
  });
  it("a refusal is shown as an alert", async () => {
    const u = userEvent.setup();
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: "forbidden" }), { status: 403 }));
    render(<ReinstateAccountButton userId="t1" name="Eve" kind="team" />);
    await u.click(screen.getByRole("button", { name: "Reinstate" }));
    await u.click(screen.getAllByRole("button", { name: "Reinstate" }).at(-1)!);
    expect((await screen.findByRole("alert")).textContent).toBe("forbidden");
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/team/t1/reinstate");
    expect(refresh).not.toHaveBeenCalled();
  });
});
