import { describe, expect, it } from "vitest";
import { shapeClientOrganizations as shapeRaw, type ClientOrgRow } from "@/server/organizations/clients-overview";

// Tests always know how many organizations they pass in; this avoids "possibly undefined" noise on destructuring.
const shapeClientOrganizations = (...a: Parameters<typeof shapeRaw>) => shapeRaw(...a) as [ClientOrgRow, ClientOrgRow];

const org = (id: string, name: string, projects = 0) => ({ id, name, projects: Array.from({ length: projects }, () => ({})) });
const member = (organization_id: string, user_id: string, org_role = "org_member") => ({ organization_id, user_id, org_role });
const profile = (id: string, o: Record<string, unknown> = {}) => ({ id, full_name: `Full ${id}`, display_name: null, suspended_at: null, suspension_reason: null, anonymized_at: null, ...o });
const emails = { u1: { email: "a@x.com", verified: true }, u2: { email: "b@x.com", verified: false }, u3: { email: "c@x.com", verified: true } };

describe("shapeClientOrganizations", () => {
  it("groups users under their organization with counts and sorts them by name", () => {
    const [o] = shapeClientOrganizations([org("o1", "Acme", 2)], [member("o1", "u2"), member("o1", "u1")], [profile("u1", { display_name: "Zed" }), profile("u2", { display_name: "Amy" })], emails, new Set());
    expect(o).toMatchObject({ id: "o1", projectCount: 2 });
    expect(o.users.map((u) => u.name)).toEqual(["Amy", "Zed"]);
    expect(o.users[0]).toMatchObject({ email: "b@x.com", emailVerified: false, status: "active" });
  });
  it("shows only the users of THAT organization", () => {
    const [a, b] = shapeClientOrganizations([org("o1", "A"), org("o2", "B")], [member("o1", "u1"), member("o2", "u2")], [profile("u1"), profile("u2")], emails, new Set());
    expect(a.users.map((u) => u.userId)).toEqual(["u1"]);
    expect(b.users.map((u) => u.userId)).toEqual(["u2"]);
  });
  it("status: suspended carries the date and reason; a deleted account hides the email and wins over suspended", () => {
    const [o] = shapeClientOrganizations([org("o1", "A")], [member("o1", "u1"), member("o1", "u2"), member("o1", "u3")],
      [profile("u1", { suspended_at: "2026-10-01T00:00:00Z", suspension_reason: "unpaid" }), profile("u2", { anonymized_at: "2026-09-01T00:00:00Z", suspended_at: "2026-10-01T00:00:00Z" }), profile("u3")], emails, new Set());
    const by = Object.fromEntries(o.users.map((u) => [u.userId, u]));
    expect(by.u1).toMatchObject({ status: "suspended", reason: "unpaid", suspendedAt: "2026-10-01T00:00:00Z" });
    expect(by.u2).toMatchObject({ status: "deleted", email: null });
    expect(by.u3?.status).toBe("active");
  });
  it("marks team members who sit in a client organization, and copes with a missing profile or email", () => {
    const [o] = shapeClientOrganizations([org("o1", "A")], [member("o1", "u1"), member("o1", "ghost")], [profile("u1")], emails, new Set(["u1"]));
    expect(o.users.find((u) => u.userId === "u1")?.isTeam).toBe(true);
    expect(o.users.find((u) => u.userId === "ghost")).toMatchObject({ name: "Unnamed", email: null, emailVerified: false, status: "active" });
  });
});
