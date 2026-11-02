import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/server/supabase/server-client", () => ({ createServerSupabaseClient: vi.fn() }));
vi.mock("@/server/supabase/admin-client", () => ({ createAdminClient: vi.fn() }));

import { shapeOrganizations } from "@/server/organizations/overview";
import { OrganizationMembersPanel } from "@/components/dashboard/OrganizationMembersPanel";
import { InviteMemberForm, MemberRoleSelect } from "@/components/dashboard/OrganizationMembers";

const NOW = new Date("2026-10-26T00:00:00Z");
const m = (org: string, user: string, role: string, name = "Acme") => ({ organization_id: org, user_id: user, org_role: role, organizations: { name } });
const profiles = [
  { id: "u1", full_name: "Amina Bekele", display_name: null },
  { id: "u2", full_name: "Zed Zewdu", display_name: "Zed" },
  { id: "u3", full_name: null, display_name: null },
];
const inv = (o: object) => ({ id: "i1", organization_id: "o1", email: "new@acme.com", org_role: "project_contact", expires_at: "2026-10-30T00:00:00Z", accepted_at: null, ...o });

describe("shapeOrganizations", () => {
  const memberships = [m("o1", "u2", "project_contact"), m("o1", "u1", "org_admin"), m("o1", "u3", "billing_contact")];
  it("lists the viewer's org with admins first, then by name, and marks the viewer", () => {
    const [org] = shapeOrganizations({ userId: "u1", memberships, profiles, invitations: [], now: NOW });
    expect(org!.members.map((x) => x.userId)).toEqual(["u1", "u3", "u2"]); // admin, "Team member", "Zed"
    expect(org!.members[0]).toMatchObject({ isMe: true, name: "Amina Bekele (you)" });
    expect(org!.canManage).toBe(true);
    expect(org!.name).toBe("Acme");
  });
  it("a profile with no name still renders something sensible (never blank, never an id)", () => {
    const [org] = shapeOrganizations({ userId: "u1", memberships, profiles, invitations: [], now: NOW });
    expect(org!.members.find((x) => x.userId === "u3")!.name).toBe("Team member");
  });
  it("prefers display_name over full_name", () => {
    const [org] = shapeOrganizations({ userId: "u1", memberships, profiles, invitations: [], now: NOW });
    expect(org!.members.find((x) => x.userId === "u2")!.name).toBe("Zed");
  });
  it("a non-admin can see people but cannot manage, and sees NO invitations (invitee emails stay private)", () => {
    const [org] = shapeOrganizations({ userId: "u2", memberships, profiles, invitations: [inv({})], now: NOW });
    expect(org!.canManage).toBe(false);
    expect(org!.invitations).toEqual([]);
  });
  it("an admin sees only PENDING invitations: not accepted, not expired, and only for that org", () => {
    const [org] = shapeOrganizations({
      userId: "u1", memberships, profiles, now: NOW,
      invitations: [inv({ id: "ok" }), inv({ id: "accepted", accepted_at: "2026-10-01T00:00:00Z" }), inv({ id: "expired", expires_at: "2026-10-01T00:00:00Z" }), inv({ id: "other-org", organization_id: "o2" })],
    });
    expect(org!.invitations.map((i) => i.id)).toEqual(["ok"]);
  });
  it("never includes an organization the viewer does not belong to, even if rows for it were passed in", () => {
    const orgs = shapeOrganizations({ userId: "u1", memberships: [...memberships, m("o9", "u7", "org_admin", "Rival")], profiles, invitations: [], now: NOW });
    expect(orgs.map((o) => o.id)).toEqual(["o1"]);
    expect(JSON.stringify(orgs)).not.toContain("Rival");
  });
  it("handles several organizations, sorted by name, with a per-org role", () => {
    const orgs = shapeOrganizations({ userId: "u1", memberships: [m("o2", "u1", "billing_contact", "Zeta"), m("o1", "u1", "org_admin", "Alpha")], profiles, invitations: [], now: NOW });
    expect(orgs.map((o) => [o.name, o.canManage])).toEqual([["Alpha", true], ["Zeta", false]]);
  });
  it("no memberships -> nothing to show", () => {
    expect(shapeOrganizations({ userId: "u1", memberships: [], profiles, invitations: [], now: NOW })).toEqual([]);
    expect(renderToString(<OrganizationMembersPanel organizations={[]} />)).toBe("");
  });
});

describe("OrganizationMembersPanel", () => {
  const orgs = (userId: string) => shapeOrganizations({ userId, memberships: [m("o1", "u1", "org_admin"), m("o1", "u2", "project_contact")], profiles, invitations: [inv({})], now: NOW });
  it("admin: role selects for each member, pending invitations, and the invite form", () => {
    const html = renderToString(<OrganizationMembersPanel organizations={orgs("u1")} />);
    expect(html).toContain('aria-label="Role of Zed"');
    expect(html).toContain("new@acme.com");
    expect(html).toContain('aria-label="Invite a co-worker"');
  });
  it("non-admin: roles are plain text, no select, no invite form, an explanation instead", () => {
    const html = renderToString(<OrganizationMembersPanel organizations={orgs("u2")} />);
    expect(html).not.toContain("<select");
    expect(html).not.toContain("Invite a co-worker");
    expect(html).not.toContain("new@acme.com");
    expect(html).toContain("Only an organization admin can invite people or change roles.");
  });
  it("escapes member and organization names", () => {
    const evil = shapeOrganizations({ userId: "u1", memberships: [m("o1", "u1", "org_admin", "<script>x</script>")], profiles: [{ id: "u1", full_name: "<b>me</b>", display_name: null }], invitations: [], now: NOW });
    const html = renderToString(<OrganizationMembersPanel organizations={evil} />);
    expect(html).not.toContain("<script>x");
    expect(html).not.toContain("<b>me");
  });
});

const fetchMock = vi.fn();
beforeEach(() => { vi.stubGlobal("fetch", fetchMock); fetchMock.mockReset(); refresh.mockReset(); });
afterEach(() => cleanup());
const ok = () => ({ ok: true, json: async () => ({}) });
const fail = (error: string) => ({ ok: false, json: async () => ({ error }) });

describe("InviteMemberForm", () => {
  it("cannot submit empty; posts the contract body to this organization; confirms and clears", async () => {
    fetchMock.mockResolvedValue(ok());
    render(<InviteMemberForm organizationId="o1" />);
    expect(screen.getByRole("button", { name: "Send invitation" })).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/email/i), " Sam@Acme.com ");
    await userEvent.selectOptions(screen.getByLabelText("Role"), "billing_contact");
    await userEvent.click(screen.getByRole("button", { name: "Send invitation" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/organizations/o1/members");
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ email: "Sam@Acme.com", orgRole: "billing_contact" });
    expect(screen.getByRole("status")).toHaveTextContent("Invitation sent to Sam@Acme.com");
    expect(screen.getByLabelText(/email/i)).toHaveValue("");
  });
  it("shows the server's refusal and keeps the typed email", async () => {
    fetchMock.mockResolvedValue(fail("forbidden"));
    render(<InviteMemberForm organizationId="o1" />);
    await userEvent.type(screen.getByLabelText(/email/i), "a@b.co");
    await userEvent.click(screen.getByRole("button", { name: "Send invitation" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("forbidden");
    expect(screen.getByLabelText(/email/i)).toHaveValue("a@b.co");
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("MemberRoleSelect", () => {
  it("changes the role through the role route for THAT member and refreshes", async () => {
    fetchMock.mockResolvedValue(ok());
    render(<MemberRoleSelect organizationId="o1" memberId="u2" current="project_contact" name="Zed" />);
    await userEvent.selectOptions(screen.getByLabelText("Role of Zed"), "technical_contact");
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/organizations/o1/members/u2/role");
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ orgRole: "technical_contact" });
  });
  it("REVERTS the control and explains when the server refuses (e.g. the last admin)", async () => {
    fetchMock.mockResolvedValue(fail("an organization must keep at least one admin"));
    render(<MemberRoleSelect organizationId="o1" memberId="u1" current="org_admin" name="Amina" />);
    await userEvent.selectOptions(screen.getByLabelText("Role of Amina"), "billing_contact");
    expect(await screen.findByRole("alert")).toHaveTextContent("at least one admin");
    expect(screen.getByLabelText("Role of Amina")).toHaveValue("org_admin");
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("wiring", async () => {
  const { readFileSync } = await import("node:fs");
  it("the role route answers 409 (not a bare 500) for the last-admin guard", () => {
    const s = readFileSync("src/app/api/organizations/[id]/members/[memberId]/role/route.ts", "utf8");
    expect(s).toMatch(/at least one org_admin[\s\S]{0,200}status: 409/);
  });
  it("the settings page shows the panel for the logged-in user", () => {
    const s = readFileSync("src/app/(client)/dashboard/settings/page.tsx", "utf8");
    expect(s).toContain("loadOrganizationOverview(ctx.id)");
    expect(s).toContain("<OrganizationMembersPanel");
  });
  it("member names are read with the service role ONLY for ids the RLS-scoped query returned", () => {
    const s = readFileSync("src/server/organizations/overview.ts", "utf8");
    expect(s).toMatch(/\.in\("id", \[\.\.\.new Set\(rows\.map/);
    expect(s.indexOf('from("organization_members")')).toBeLessThan(s.indexOf("createAdminClient()"));
  });
});
