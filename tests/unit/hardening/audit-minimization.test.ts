/**
 * Invariant 11 — "Audit records never contain credentials, session tokens, full file contents, or raw private
 * message bodies — only identifiers, action names, and minimal necessary metadata. Enforced by ... write path
 * is append-only via server functions that redact sensitive payloads."
 * Until Phase 10 that redaction existed only as a comment; this is its named test.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const inserted: Record<string, unknown>[] = [];
vi.mock("@/server/supabase/admin-client", () => ({
  createAdminClient: () => ({ from: () => ({ insert: async (row: Record<string, unknown>) => { inserted.push(row); return { error: null }; } }) }),
}));

import { sanitizeAuditMetadata } from "@/server/audit/sanitize";
import { writeAuditEvent } from "@/server/audit/log";
import { recordSecurityEvent } from "@/server/audit/security-event";

beforeEach(() => { inserted.length = 0; });

describe("Invariant 11 — audit metadata minimization", () => {
  it.each(["password", "newPassword", "current_password", "access_token", "refreshToken", "session_id", "sessionToken", "api_key", "apiKey",
    "secret", "client_secret", "authorization", "cookie", "otp", "pin", "private_key", "body", "message_body", "messageBody", "content", "text", "file_content", "screenshot"])(
    "redacts the value under key %j whatever it holds",
    (key) => {
      expect(sanitizeAuditMetadata({ [key]: "hunter2-super-secret" })).toEqual({ [key]: "[redacted]" });
    },
  );

  it("redacts nested and array-held sensitive keys, not just top-level ones", () => {
    const out = sanitizeAuditMetadata({ ctx: { user: { id: "u1", password: "p" } }, list: [{ token: "t", ok: 1 }] });
    expect(JSON.stringify(out)).not.toContain('"p"');
    expect(JSON.stringify(out)).not.toContain('"t"');
    expect(out).toEqual({ ctx: { user: { id: "u1", password: "[redacted]" } }, list: [{ token: "[redacted]", ok: 1 }] });
  });

  it("a long string under an innocent key is a pasted body/blob, not a 'short structured note' → truncated", () => {
    const out = sanitizeAuditMetadata({ note: "x".repeat(5000) }) as { note: string };
    expect(out.note).toBe("[truncated 5000 chars]");
    expect(JSON.stringify(out).length).toBeLessThan(100);
  });

  it("bounds depth and array length so a whole record cannot be smuggled in", () => {
    let deep: Record<string, unknown> = { leaf: "x" };
    for (let i = 0; i < 10; i++) deep = { n: deep };
    expect(JSON.stringify(sanitizeAuditMetadata(deep))).toContain("[depth limit]");
    expect((sanitizeAuditMetadata({ ids: Array.from({ length: 500 }, (_, i) => i) }) as { ids: unknown[] }).ids).toHaveLength(20);
  });

  it("handles null / undefined / primitives without throwing", () => {
    expect(sanitizeAuditMetadata(null)).toBeNull();
    expect(sanitizeAuditMetadata(undefined)).toBeNull();
    expect(sanitizeAuditMetadata({ n: 1, b: false, z: null })).toEqual({ n: 1, b: false, z: null });
  });

  it("the metadata the application ACTUALLY writes today passes through unchanged (redaction must not blind real audits)", () => {
    const realCallSites = [
      { decision: "accept" }, { assigned_user_id: "u", role: "engineer" }, { via: "export" }, { via: "page", entity_type_filter: null },
      { key: "rate_limit.login_attempts_per_15min" }, { category: "payment_evidence" }, { payment_id: "p", amount: 100 },
      { organizationId: "o" }, { organizationId: "o", orgRole: "org_admin", previousOrgRole: "project_contact" },
      { requested_by: "u" }, { reason: "duplicate" },
    ];
    for (const m of realCallSites) expect(sanitizeAuditMetadata(m)).toEqual(m);
  });

  it("writeAuditEvent — the single insert path — stores the SANITIZED metadata, never the raw input", async () => {
    await writeAuditEvent({ actorId: "u1", action: "X", entityType: "t", metadata: { password: "hunter2", via: "export" } });
    expect(inserted).toHaveLength(1);
    expect(inserted[0]!.metadata).toEqual({ password: "[redacted]", via: "export" });
    expect(JSON.stringify(inserted)).not.toContain("hunter2");
  });

  it("no metadata → null (the column stays NULL, not an empty object)", async () => {
    await writeAuditEvent({ actorId: "u1", action: "X", entityType: "t" });
    expect(inserted[0]!.metadata).toBeNull();
    expect(inserted[0]!.retention_class).toBe("operational");
  });

  it("security_events (the other audit-style table) gets the same minimization", async () => {
    const rows: Record<string, unknown>[] = [];
    const admin = { from: () => ({ insert: async (r: Record<string, unknown>) => { rows.push(r); return { error: null }; } }) };
    await recordSecurityEvent(admin as never, { userId: "u", eventType: "forbidden_x", metadata: { reason: "r", session_token: "abc" } });
    expect(rows[0]!.metadata).toEqual({ reason: "r", session_token: "[redacted]" });
  });
});
