import { describe, expect, it } from "vitest";
import { accountParamsSchema, suspendBodySchema } from "@/validation/accounts";

describe("accounts validation", () => {
  it("the target must be a uuid", () => {
    expect(accountParamsSchema.safeParse({ userId: "nope" }).success).toBe(false);
    expect(accountParamsSchema.safeParse({ userId: "11111111-1111-1111-1111-111111111111" }).success).toBe(true);
  });
  it("the reason is optional, trimmed, and a blank one means none", () => {
    expect(suspendBodySchema.parse({}).reason).toBeUndefined();
    expect(suspendBodySchema.parse({ reason: "   " }).reason).toBeUndefined();
    expect(suspendBodySchema.parse({ reason: "  unpaid invoice  " }).reason).toBe("unpaid invoice");
  });
  it("the reason is capped at 500 characters", () => {
    expect(suspendBodySchema.safeParse({ reason: "x".repeat(500) }).success).toBe(true);
    expect(suspendBodySchema.safeParse({ reason: "x".repeat(501) }).success).toBe(false);
    expect(suspendBodySchema.safeParse({ reason: 42 }).success).toBe(false);
  });
});
