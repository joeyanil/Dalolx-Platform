import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { createFakeSupabase, type FakeResult } from "../../mocks/fake-supabase";

let fake = createFakeSupabase({});
vi.mock("@/server/supabase/server-client", () => ({ createServerSupabaseClient: async () => fake.client }));
// writeAuditEvent (Invariant 12) goes through the real service-role admin
// client, which throws without real Supabase env vars — mock it here and
// assert on the calls, rather than letting it hit the network/throw.
const writeAuditEvent = vi.fn<(event: unknown) => Promise<void>>(async () => {});
vi.mock("@/server/audit/log", () => ({ writeAuditEvent: (event: unknown) => writeAuditEvent(event) }));
function use(tables: Record<string, FakeResult>, opts?: Parameters<typeof createFakeSupabase>[1]) { fake = createFakeSupabase(tables, opts); }
beforeEach(() => use({}));

const req = (url: string, init?: ConstructorParameters<typeof NextRequest>[1]) => new NextRequest(`http://localhost${url}`, init);

beforeEach(() => writeAuditEvent.mockClear());

describe("CSV export routes", () => {
  const routes: Array<[string, string, string, Record<string, FakeResult>]> = [
    ["audit-logs", "@/app/api/audit-logs/export/route", "audit-logs-", { audit_logs: { data: [{ id: "1", actor_id: "u", action: "x.y", entity_type: "project", entity_id: "e", created_at: "2026-01-01" }] } }],
    ["reports", "@/app/api/reports/export/route", "projects-report-", { projects: { data: [{ id: "p1", title: "A, B", status: "completed", commercial_model: "fixed", created_at: "c", updated_at: "u", organizations: { name: "Acme" } }] } }],
    ["financial", "@/app/api/financial/export/route", "refunds-", { refunds: { data: [{ id: "r1", amount: 50, reason: "dup", created_at: "c", payments: { currency: "USD", project_id: "p", projects: { title: "Site" } } }] } }],
  ];
  for (const [name, mod, prefix, tables] of routes) {
    it(`${name}: 401s with no session and returns no data`, async () => {
      use(tables, { user: null });
      const { GET } = await import(mod);
      const res = await GET(req("/x"));
      expect(res.status).toBe(401);
      expect(res.headers.get("Content-Type") ?? "").not.toContain("csv");
    });
    it(`${name}: returns a CSV attachment`, async () => {
      use(tables, { rpc: { fn_is_founder_or_owner: true, fn_is_team: true } });
      const { GET } = await import(mod);
      const res = await GET(req("/x"));
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Type")).toContain("text/csv");
      expect(res.headers.get("Content-Disposition")).toMatch(new RegExp(`attachment; filename="${prefix}\\d{4}-\\d{2}-\\d{2}\\.csv"`));
      const text = await res.text();
      expect(text.split("\n")[0].split(",").length).toBeGreaterThan(3);
      expect(text.split("\n").length).toBeGreaterThanOrEqual(3);
    });
    it(`${name}: query failure is a generic 500 that doesn't echo the DB error`, async () => {
      use(Object.fromEntries(Object.keys(tables).map((t) => [t, { data: null, error: { message: 'relation "leaky_table" does not exist' } }])), { rpc: { fn_is_founder_or_owner: true, fn_is_team: true } });
      const { GET } = await import(mod);
      const res = await GET(req("/x"));
      expect(res.status).toBe(500);
      expect(JSON.stringify(await res.json())).not.toContain("leaky_table");
    });
  }
  it("reports: quotes a title containing a comma and resolves the client name", async () => {
    use(routes[1]![3], { rpc: { fn_is_team: true } });
    const { GET } = await import("@/app/api/reports/export/route");
    const text = await (await GET()).text();
    expect(text).toContain('"A, B"');
    expect(text).toContain("Acme");
  });
  it("audit-logs: applies the entity_type filter", async () => {
    use(routes[0]![3], { rpc: { fn_is_founder_or_owner: true, fn_is_team: true } });
    const { GET } = await import("@/app/api/audit-logs/export/route");
    await GET(req("/api/audit-logs/export?entity_type=payment"));
    expect(fake.calls.filter((c) => c.method === "eq").map((c) => c.args)).toContainEqual(["entity_type", "payment"]);
  });
  it("audit-logs export: writes its own AUDIT_LOG_ACCESSED event (Invariant 12) — reading the log is itself audited", async () => {
    use(routes[0]![3], { rpc: { fn_is_founder_or_owner: true, fn_is_team: true } });
    const { GET } = await import("@/app/api/audit-logs/export/route");
    await GET(req("/x"));
    expect(writeAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: "AUDIT_LOG_ACCESSED", entityType: "audit_logs" }));
  });
  it("audit-logs export (Phase 10): a logged-in NON-founder gets 403 and records NOTHING — no audit-table spam by any client", async () => {
    use(routes[0]![3], { rpc: { fn_is_founder_or_owner: false } });
    const { GET } = await import("@/app/api/audit-logs/export/route");
    const res = await GET(req("/x"));
    expect(res.status).toBe(403);
    expect(writeAuditEvent).not.toHaveBeenCalled();
    expect(res.headers.get("Content-Type") ?? "").not.toContain("csv");
  });
  it("audit-logs export (Phase 10): the access event is AWAITED before the data is returned (not a floating promise)", async () => {
    use(routes[0]![3], { rpc: { fn_is_founder_or_owner: true, fn_is_team: true } });
    let release!: () => void;
    writeAuditEvent.mockImplementationOnce(() => new Promise<void>((r) => { release = r; }));
    const { GET } = await import("@/app/api/audit-logs/export/route");
    let settled = false;
    const pending = GET(req("/x")).then((r) => { settled = true; return r; });
    await new Promise((r) => setTimeout(r, 20));
    expect(settled).toBe(false); // still waiting on the audit write
    release();
    expect((await pending).status).toBe(200);
  });
  it("audit-logs export: does NOT write an access event for an unauthenticated request", async () => {
    use(routes[0]![3], { user: null, rpc: { fn_is_founder_or_owner: true, fn_is_team: true } });
    const { GET } = await import("@/app/api/audit-logs/export/route");
    await GET(req("/x"));
    expect(writeAuditEvent).not.toHaveBeenCalled();
  });
  it("audit-logs: exports only the whitelisted columns", async () => {
    use({ audit_logs: { data: [{ id: "1", actor_id: "u", action: "a", entity_type: "t", entity_id: "e", created_at: "c", metadata: "SECRET" }] } });
    const { GET } = await import("@/app/api/audit-logs/export/route");
    expect(await (await GET(req("/x"))).text()).not.toContain("SECRET");
  });
});

describe("POST /api/site-content", () => {
  const post = async (body: unknown) => {
    const { POST } = await import("@/app/api/site-content/route");
    return POST(req("/api/site-content", { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }));
  };
  it("401s without a session", async () => {
    use({}, { user: null });
    expect((await post({ key: "a", content: "b" })).status).toBe(401);
  });
  it.each([
    [{ key: "Bad Key!", content: "x" }],
    [{ key: "", content: "x" }],
    [{ key: "ok_key", content: "" }],
    [{ content: "x" }],
    [{ key: "ok", content: "x", publish: "yes" }],
  ])("rejects invalid input %j with 400 and writes nothing", async (body) => {
    use({ site_content: { data: [] } });
    expect((await post(body)).status).toBe(400);
    expect(fake.calls.some((c) => c.method === "insert")).toBe(false);
  });
  it("rejects a non-JSON body with 400", async () => {
    use({});
    const { POST } = await import("@/app/api/site-content/route");
    expect((await POST(req("/x", { method: "POST", body: "not json" }))).status).toBe(400);
  });
  it("creates version 1 for a new key, as a draft by default", async () => {
    use({ site_content: { data: [] } });
    // maybeSingle on empty → null → version 1
    const res = await post({ key: "about_intro", content: "hello" });
    expect(res.status).toBe(200);
    const insert = fake.calls.find((c) => c.method === "insert")!.args[0] as Record<string, unknown>;
    expect(insert).toMatchObject({ key: "about_intro", version: 1, content: "hello", published_at: null });
  });
  it("increments from the latest existing version and stamps published_at when publishing", async () => {
    use({ site_content: { data: [{ version: 4 }] } });
    await post({ key: "privacy_policy", content: "v5 text", publish: true });
    const insert = fake.calls.find((c) => c.method === "insert")!.args[0] as Record<string, unknown>;
    expect(insert.version).toBe(5);
    expect(typeof insert.published_at).toBe("string");
    expect(Number.isNaN(Date.parse(insert.published_at as string))).toBe(false);
  });
  it("maps an RLS denial to a clear 403 and doesn't echo the DB text", async () => {
    use({ site_content: { data: null, error: { message: 'new row violates row-level security policy for table "site_content"' } } });
    const res = await post({ key: "terms", content: "x" });
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toMatch(/permission/i);
    expect(JSON.stringify(json)).not.toContain("site_content");
  });
});
