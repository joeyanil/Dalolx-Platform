import { describe, expect, it, vi } from "vitest";
import { runScheduledDispatch, DISPATCH_PATH } from "@/server/jobs/scheduled";

describe("runScheduledDispatch (Cron Trigger → dispatcher)", () => {
  it("POSTs the dispatcher path in-process with the CRON_SECRET bearer", async () => {
    const appFetch = vi.fn(async (_r: Request) => new Response("{}", { status: 200 }));
    await runScheduledDispatch(appFetch, { CRON_SECRET: "s3" });
    const req = appFetch.mock.calls[0]![0];
    expect(req.method).toBe("POST");
    expect(new URL(req.url).pathname).toBe(DISPATCH_PATH);
    expect(req.headers.get("authorization")).toBe("Bearer s3");
  });
  it("throws (so Cloudflare records a failed cron run) when CRON_SECRET is missing, without calling the app", async () => {
    const appFetch = vi.fn();
    await expect(runScheduledDispatch(appFetch, {})).rejects.toThrow(/CRON_SECRET/);
    expect(appFetch).not.toHaveBeenCalled();
  });
  it("throws on a non-2xx dispatcher answer, including a 401 from a wrong secret", async () => {
    await expect(runScheduledDispatch(async () => new Response('{"error":"unauthorized"}', { status: 401 }), { CRON_SECRET: "x" })).rejects.toThrow(/401/);
    await expect(runScheduledDispatch(async () => new Response("{}", { status: 500 }), { CRON_SECRET: "x" })).rejects.toThrow(/500/);
  });
});
