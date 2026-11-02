import { describe, it, expect } from "vitest";
import {
  registerSchema,
  loginSchema,
  passwordResetConfirmSchema,
  createInvitationSchema,
  updateSystemSettingSchema,
} from "@/validation/auth";

describe("registerSchema", () => {
  it("accepts a valid registration", () => {
    const r = registerSchema.safeParse({ email: "a@b.com", password: "GoodPass123!", fullName: "A B" });
    expect(r.success).toBe(true);
  });
  it("rejects a short password", () => {
    const r = registerSchema.safeParse({ email: "a@b.com", password: "short1A", fullName: "A B" });
    expect(r.success).toBe(false);
  });
  it("rejects a password with no digit", () => {
    const r = registerSchema.safeParse({ email: "a@b.com", password: "NoDigitsHereAtAll", fullName: "A B" });
    expect(r.success).toBe(false);
  });
  it("rejects an invalid email", () => {
    const r = registerSchema.safeParse({ email: "not-an-email", password: "GoodPass123!", fullName: "A B" });
    expect(r.success).toBe(false);
  });
});

describe("loginSchema", () => {
  it("accepts valid credentials shape", () => {
    expect(loginSchema.safeParse({ email: "a@b.com", password: "x" }).success).toBe(true);
  });
  it("rejects a missing password", () => {
    expect(loginSchema.safeParse({ email: "a@b.com", password: "" }).success).toBe(false);
  });
});

describe("createInvitationSchema", () => {
  it("rejects a role key outside the known enum (invitee cannot self-select an arbitrary role)", () => {
    const r = createInvitationSchema.safeParse({ email: "a@b.com", roleKey: "owner" });
    expect(r.success).toBe(false);
  });
  it("accepts a known team role key", () => {
    const r = createInvitationSchema.safeParse({ email: "a@b.com", roleKey: "engineer" });
    expect(r.success).toBe(true);
  });
  it("rejects 'client' — team invitations are for team roles only; clients self-register (04 §4.4)", () => {
    const r = createInvitationSchema.safeParse({ email: "a@b.com", roleKey: "client" });
    expect(r.success).toBe(false);
  });
});

describe("updateSystemSettingSchema", () => {
  it("accepts a bare numeric value (the shape every rate_limit.* key uses)", () => {
    expect(updateSystemSettingSchema.safeParse({ value: 10 }).success).toBe(true);
  });
  it("accepts an array value (the shape on_hold_reminder_days uses)", () => {
    expect(updateSystemSettingSchema.safeParse({ value: [3, 7] }).success).toBe(true);
  });
  it("rejects a body with no value key at all", () => {
    expect(updateSystemSettingSchema.safeParse({}).success).toBe(false);
  });
});

describe("passwordResetConfirmSchema", () => {
  it("enforces the same password policy as registration", () => {
    const r = passwordResetConfirmSchema.safeParse({ token: "t", newPassword: "weak" });
    expect(r.success).toBe(false);
  });
});
