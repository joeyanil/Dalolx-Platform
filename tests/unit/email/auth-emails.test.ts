import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs shared with the deploy script
import { AUTH_EMAILS } from "../../../scripts/auth-emails/templates.mjs";
// @ts-expect-error plain .mjs shared with the deploy script
import { buildAuthConfigPayload, parseSender } from "../../../scripts/auth-emails/config.mjs";

describe("auth email templates", () => {
  for (const [name, t] of Object.entries(AUTH_EMAILS) as [string, { subject: string; html: string }][]) {
    it(`${name}: branded, has the link in button + fallback, and the spam tip`, () => {
      expect(t.subject.length).toBeGreaterThan(5);
      expect(t.html).toContain("{{ .ConfirmationURL }}");
      expect(t.html.match(/\{\{ \.ConfirmationURL \}\}/g)!.length).toBeGreaterThanOrEqual(3);
      expect(t.html).toContain("{{ .SiteURL }}/brand/logo/email-logo.png");
      expect(t.html).toContain("#0B0E17");
      expect(t.html).toMatch(/spam or junk/);
      expect(t.html).not.toMatch(/<script/i);
    });
  }
  it("email_change shows the new address", () => expect(AUTH_EMAILS.email_change.html).toContain("{{ .NewEmail }}"));
});

describe("auth config payload", () => {
  const base = { APP_URL: "https://www.dalolx.workers.dev/", NOTIFICATION_EMAIL_FROM: "Dalolx <dalolx76@gmail.com>" };
  it("always syncs URLs and templates; strips the trailing slash; allow-lists the origin", () => {
    const { payload, smtp } = buildAuthConfigPayload(base);
    expect(smtp).toBe(false);
    expect(payload.site_url).toBe("https://www.dalolx.workers.dev");
    expect(payload.uri_allow_list).toBe("https://www.dalolx.workers.dev/**");
    expect(payload.mailer_templates_recovery_content).toContain("Reset your password");
    expect(payload).not.toHaveProperty("smtp_pass");
  });
  it("adds Brevo SMTP only when both credentials are present", () => {
    expect(buildAuthConfigPayload({ ...base, BREVO_SMTP_LOGIN: "x@smtp-brevo.com" }).smtp).toBe(false);
    const { payload, smtp } = buildAuthConfigPayload({ ...base, BREVO_SMTP_LOGIN: "x@smtp-brevo.com", BREVO_SMTP_KEY: "k" });
    expect(smtp).toBe(true);
    expect(payload).toMatchObject({ smtp_host: "smtp-relay.brevo.com", smtp_port: "587", smtp_admin_email: "dalolx76@gmail.com", smtp_sender_name: "Dalolx" });
  });
  it("rejects a non-https APP_URL and parses senders", () => {
    expect(() => buildAuthConfigPayload({ ...base, APP_URL: "http://localhost:3000" })).toThrow(/https/);
    expect(parseSender("a@b.com")).toEqual({ email: "a@b.com", name: "Dalolx" });
    expect(parseSender("nonsense")).toBeNull();
  });
});
