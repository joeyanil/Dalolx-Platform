import { describe, expect, it } from "vitest";
import { sortQueue, STATUS_LABEL, CATEGORY_LABEL } from "@/domain/support/labels";
import { submitSupportSchema, supportIdSchema, updateSupportSchema, SUPPORT_CATEGORIES, SUPPORT_STATUSES } from "@/validation/support";

const ok = { category: "project", subject: "Cannot see my invoice", body: "I cannot find the invoice for the deposit." };
const U = "11111111-1111-1111-1111-111111111111";

describe("submitSupportSchema", () => {
  it("accepts a normal request and trims", () => {
    const r = submitSupportSchema.parse({ ...ok, subject: "  Cannot see my invoice  " });
    expect(r.subject).toBe("Cannot see my invoice");
  });
  it("subject 3–120 and body 10–2000, measured after trimming", () => {
    expect(submitSupportSchema.safeParse({ ...ok, subject: "ab" }).success).toBe(false);
    expect(submitSupportSchema.safeParse({ ...ok, subject: "abc" }).success).toBe(true);
    expect(submitSupportSchema.safeParse({ ...ok, subject: "x".repeat(121) }).success).toBe(false);
    expect(submitSupportSchema.safeParse({ ...ok, body: "123456789" }).success).toBe(false);
    expect(submitSupportSchema.safeParse({ ...ok, body: "x".repeat(2000) }).success).toBe(true);
    expect(submitSupportSchema.safeParse({ ...ok, body: "x".repeat(2001) }).success).toBe(false);
    expect(submitSupportSchema.safeParse({ ...ok, body: "   short    " }).success).toBe(false);
  });
  it("only the five categories are allowed", () => {
    for (const c of SUPPORT_CATEGORIES) expect(submitSupportSchema.safeParse({ ...ok, category: c }).success).toBe(true);
    expect(submitSupportSchema.safeParse({ ...ok, category: "sales" }).success).toBe(false);
  });
  it("project and follow-up ids must be uuids; an organization id from the request is dropped", () => {
    expect(submitSupportSchema.safeParse({ ...ok, projectId: "nope" }).success).toBe(false);
    expect(submitSupportSchema.safeParse({ ...ok, followsRequestId: "nope" }).success).toBe(false);
    const r = submitSupportSchema.parse({ ...ok, projectId: U, organizationId: "22222222-2222-2222-2222-222222222222" });
    expect("organizationId" in r).toBe(false);
  });
});

describe("updateSupportSchema", () => {
  it("needs at least one field", () => {
    expect(updateSupportSchema.safeParse({}).success).toBe(false);
    expect(updateSupportSchema.safeParse({ status: "resolved" }).success).toBe(true);
    expect(updateSupportSchema.safeParse({ response: "We re-sent it." }).success).toBe(true);
    expect(updateSupportSchema.safeParse({ assignee: null }).success).toBe(true);
  });
  it("status must be one of the four; response 1–2000; assignee is me, a uuid or null", () => {
    for (const s of SUPPORT_STATUSES) expect(updateSupportSchema.safeParse({ status: s }).success).toBe(true);
    expect(updateSupportSchema.safeParse({ status: "done" }).success).toBe(false);
    expect(updateSupportSchema.safeParse({ response: "   " }).success).toBe(false);
    expect(updateSupportSchema.safeParse({ response: "x".repeat(2001) }).success).toBe(false);
    expect(updateSupportSchema.safeParse({ assignee: "me" }).success).toBe(true);
    expect(updateSupportSchema.safeParse({ assignee: U }).success).toBe(true);
    expect(updateSupportSchema.safeParse({ assignee: "someone" }).success).toBe(false);
  });
  it("ids must be uuids", () => {
    expect(supportIdSchema.safeParse({ id: "x" }).success).toBe(false);
    expect(supportIdSchema.safeParse({ id: U }).success).toBe(true);
  });
});

describe("queue order and labels", () => {
  const row = (status: string, day: number) => ({ status, created_at: new Date(Date.UTC(2026, 9, day)).toISOString() });
  it("open first, then in progress, resolved, closed; oldest first inside a group", () => {
    const out = sortQueue([row("closed", 1), row("open", 5), row("resolved", 2), row("open", 3), row("in_progress", 4)]);
    expect(out.map((r) => `${r.status}${new Date(r.created_at).getUTCDate()}`)).toEqual(["open3", "open5", "in_progress4", "resolved2", "closed1"]);
  });
  it("every status and category has a readable label", () => {
    for (const s of SUPPORT_STATUSES) expect(STATUS_LABEL[s]).toBeTruthy();
    for (const c of SUPPORT_CATEGORIES) expect(CATEGORY_LABEL[c]).toBeTruthy();
  });
});
