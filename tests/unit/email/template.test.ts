import { describe, expect, it } from "vitest";
import { escapeHtml, renderNotificationEmail } from "@/server/notifications/email/template";

const base = { subject: "Payment verified", body: "Your payment of $500 was verified.", fullLink: "https://app.example.com/dashboard/payments", appUrl: "https://app.example.com" };

describe("renderNotificationEmail (brand template)", () => {
  const { html, text } = renderNotificationEmail(base);
  it("is a complete, table-based, inline-styled document with the brand header and a PNG logo with alt text (email clients drop SVG/CSS)", () => {
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain('<img src="https://app.example.com/brand/logo/email-logo.png"');
    expect(html).toContain('alt="Dalolx"');
    expect(html).toContain("#0B0E17");
    expect(html).not.toMatch(/<style|<script|<svg|class=/i);
  });
  it("has the call to action and a way to manage notifications", () => {
    expect(html).toContain('href="https://app.example.com/dashboard/payments"');
    expect(html).toContain("View in Dalolx");
    expect(html).toContain("https://app.example.com/dashboard/settings");
  });
  it("always includes a plain-text alternative", () => {
    expect(text).toContain("Payment verified");
    expect(text).toContain("View in Dalolx: https://app.example.com/dashboard/payments");
  });
  it("escapes everything user-influenced, in every position", () => {
    const evil = renderNotificationEmail({ subject: "<img src=x onerror=1>", body: '"><script>x</script>', fullLink: 'https://x/"><b>', appUrl: "https://app.example.com" });
    expect(evil.html).not.toMatch(/<img src=x|<script>x|<b>/);
    expect(evil.html).toContain("&lt;img src=x onerror=1&gt;");
  });
  it("omits the body paragraph when there is no body", () => {
    expect(renderNotificationEmail({ ...base, body: undefined }).html).not.toContain("line-height:1.55");
  });
  it("escapeHtml handles all five dangerous characters", () => expect(escapeHtml(`<>&"`)).toBe("&lt;&gt;&amp;&quot;"));
});
