import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs shared with the deploy script
import { AUTH_EMAILS } from "../../../scripts/auth-emails/templates.mjs";
// @ts-expect-error plain .mjs shared with the deploy script
import { buildAuthConfigPayloads, parseSender } from "../../../scripts/auth-emails/config.mjs";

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

describe("auth config payloads", () => {
  const base = { APP_URL: "https://www.dalolx.workers.dev/", NOTIFICATION_EMAIL_FROM: "Dalolx <dalolx76@gmail.com>" };
  it("URLs are always synced: trailing slash stripped, exact-match allow-list, no wildcards", () => {
    const { urls, mail } = buildAuthConfigPayloads(base);
    expect(mail).toBeNull();
    expect(urls.site_url).toBe("https://www.dalolx.workers.dev");
    expect(urls.uri_allow_list).not.toContain("*");
    expect(urls.uri_allow_list.split(",")).toContain("https://www.dalolx.workers.dev/reset-password?step=confirm");
    expect(urls.uri_allow_list.split(",")).toContain("https://www.dalolx.workers.dev/verify-email");
  });
  it("SMTP + templates are sent together, and only when BOTH Brevo credentials are present", () => {
    expect(buildAuthConfigPayloads({ ...base, BREVO_SMTP_LOGIN: "x@smtp-brevo.com" }).mail).toBeNull();
    const { mail } = buildAuthConfigPayloads({ ...base, BREVO_SMTP_LOGIN: "x@smtp-brevo.com", BREVO_SMTP_KEY: "k" });
    expect(mail).toMatchObject({ smtp_host: "smtp-relay.brevo.com", smtp_port: "587", smtp_admin_email: "dalolx76@gmail.com", smtp_sender_name: "Dalolx" });
    expect(mail!.mailer_templates_recovery_content).toContain("Reset your password");
  });
  it("rejects a non-https APP_URL and parses senders", () => {
    expect(() => buildAuthConfigPayloads({ ...base, APP_URL: "http://localhost:3000" })).toThrow(/https/);
    expect(parseSender("a@b.com")).toEqual({ email: "a@b.com", name: "Dalolx" });
    expect(parseSender("nonsense")).toBeNull();
  });
});
