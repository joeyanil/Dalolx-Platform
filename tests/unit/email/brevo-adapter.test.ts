import { afterEach, describe, expect, it } from "vitest";
import { getEmailApiKey, getNotificationSender } from "@/server/notifications/email/brevo-adapter";

const saved = { ...process.env };
afterEach(() => { process.env = { ...saved }; });

describe("brevo adapter config", () => {
  it("fails loudly without an API key", () => {
    delete process.env.BREVO_API_KEY;
    expect(() => getEmailApiKey()).toThrow(/missing BREVO_API_KEY/);
    process.env.BREVO_API_KEY = "xkeysib-abc";
    expect(getEmailApiKey()).toBe("xkeysib-abc");
  });

  it("splits 'Name <addr>' and accepts a bare address", () => {
    process.env.NOTIFICATION_EMAIL_FROM = "Dalolx <joyeanil23@gmail.com>";
    expect(getNotificationSender()).toEqual({ email: "joyeanil23@gmail.com", name: "Dalolx" });
    process.env.NOTIFICATION_EMAIL_FROM = '"Dalolx Team" <a@b.com>';
    expect(getNotificationSender()).toEqual({ email: "a@b.com", name: "Dalolx Team" });
    process.env.NOTIFICATION_EMAIL_FROM = "a@b.com";
    expect(getNotificationSender()).toEqual({ email: "a@b.com" });
  });

  it("rejects a missing or malformed sender", () => {
    delete process.env.NOTIFICATION_EMAIL_FROM;
    expect(() => getNotificationSender()).toThrow(/not configured/);
    process.env.NOTIFICATION_EMAIL_FROM = "not an address";
    expect(() => getNotificationSender()).toThrow(/not configured/);
  });
});
