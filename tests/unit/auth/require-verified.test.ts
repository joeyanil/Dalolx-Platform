import { describe, expect, it } from "vitest";
import { isEmailVerified } from "@/server/auth/require-verified";

describe("isEmailVerified", () => {
  it("returns true when email_confirmed_at is a real timestamp", () => {
    expect(isEmailVerified({ email_confirmed_at: "2026-01-01T00:00:00Z" })).toBe(true);
  });

  it("returns false when email_confirmed_at is null", () => {
    expect(isEmailVerified({ email_confirmed_at: null })).toBe(false);
  });

  it("returns false when email_confirmed_at is undefined", () => {
    expect(isEmailVerified({ email_confirmed_at: undefined })).toBe(false);
  });
});
