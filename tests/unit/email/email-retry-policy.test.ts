import { describe, expect, it } from "vitest";
import { classifyEmailError, MAX_EMAIL_ATTEMPTS, outcomeAfterFailure, RETRY_DELAY_MINUTES } from "@/domain/notifications/email-retry";

describe("classifyEmailError", () => {
  it.each([
    [{ statusCode: 429 }, "transient"], [{ statusCode: 500 }, "transient"], [{ statusCode: 503 }, "transient"], [{ statusCode: 408 }, "transient"],
    [{ statusCode: 401 }, "config"], [{ statusCode: 403 }, "config"],
    [{ message: "The domain example.com is not verified" }, "config"],
    [{ name: "missing_api_key" }, "config"], [{ name: "invalid_api_key" }, "config"],
    [{ message: "Email provider misconfigured — missing BREVO_API_KEY" }, "config"],
    [{ message: "NOTIFICATION_EMAIL_FROM not configured" }, "config"],
    [{ statusCode: 422 }, "permanent"], [{ statusCode: 400 }, "permanent"], [{ name: "validation_error" }, "permanent"], [{ name: "invalid_to_address" }, "permanent"],
    [{ message: "fetch failed" }, "transient"], [{}, "transient"],
  ])("%j -> %s", (err, expected) => expect(classifyEmailError(err)).toBe(expected));

  it("config wins over a 4xx status (a 403 is the platform's fault, not the recipient's)", () => {
    expect(classifyEmailError({ statusCode: 403, message: "validation" })).toBe("config");
  });
});

describe("outcomeAfterFailure", () => {
  it("a permanent failure is final immediately, with no further attempt", () => {
    expect(outcomeAfterFailure(1, "permanent")).toEqual({ status: "failed", permanent: true, delayMinutes: null });
  });
  it("the backoff schedule is 5, 30, 120, 360 minutes", () => {
    expect([1, 2, 3, 4].map((n) => outcomeAfterFailure(n, "transient").delayMinutes)).toEqual([5, 30, 120, 360]);
    expect([...RETRY_DELAY_MINUTES]).toEqual([5, 30, 120, 360]);
  });
  it("gives up after the maximum number of attempts, and records it as exhausted (not permanent)", () => {
    expect(MAX_EMAIL_ATTEMPTS).toBe(5);
    expect(outcomeAfterFailure(5, "transient")).toEqual({ status: "failed", permanent: false, delayMinutes: null });
    expect(outcomeAfterFailure(5, "config")).toEqual({ status: "failed", permanent: false, delayMinutes: null });
  });
  it("a config failure keeps retrying (it self-heals once the key/domain is fixed)", () => {
    expect(outcomeAfterFailure(2, "config")).toMatchObject({ status: "pending", delayMinutes: 30 });
  });
});
