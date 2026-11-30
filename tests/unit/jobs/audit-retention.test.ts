import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { runAuditRetention } from "@/server/jobs/audit-retention";

const admin = (result: { data?: unknown; error?: { message: string } | null }) => ({ rpc: vi.fn(async () => ({ data: result.data ?? null, error: result.error ?? null })) });

describe("runAuditRetention", () => {
  it("calls the purge function and reports what it deleted", async () => {
    const a = admin({ data: { audit_logs_deleted: 12, security_events_deleted: 3 } });
    await expect(runAuditRetention(a as never)).resolves.toEqual({ auditLogsDeleted: 12, securityEventsDeleted: 3 });
    expect(a.rpc).toHaveBeenCalledWith("fn_purge_expired_audit_logs");
  });
  it("treats an empty response as nothing deleted", async () => {
    await expect(runAuditRetention(admin({ data: {} }) as never)).resolves.toEqual({ auditLogsDeleted: 0, securityEventsDeleted: 0 });
  });
  it("fails loudly so the job runner records the failure and alerts after repeats", async () => {
    await expect(runAuditRetention(admin({ error: { message: "boom" } }) as never)).rejects.toThrow("audit retention failed: boom");
  });
});
