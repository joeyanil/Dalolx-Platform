/** The silent-failure bug: an email provider reports most failures in its HTTP response, not by throwing; the old sender ignored it. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/notifications/email/brevo-adapter", () => ({
  getEmailApiKey: () => "xkeysib-test",
  getNotificationSender: () => ({ email: "no-reply@example.com", name: "Dalolx" }),
}));

import { EmailSendError, sendNotificationEmail } from "@/server/notifications/email/sender";

const fetchMock = vi.fn();
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  process.env.NEXT_PUBLIC_APP_URL = "https://app.example.com";
});
afterEach(() => vi.unstubAllGlobals());

const sentBody = () => JSON.parse(fetchMock.mock.calls[0]![1].body as string) as Record<string, unknown> & { htmlContent: string };

describe("sendNotificationEmail", () => {
  it("returns the provider message id on success and posts to Brevo with the api-key header", async () => {
    fetchMock.mockResolvedValue(reply(201, { messageId: "<msg_1@brevo>" }));
    await expect(sendNotificationEmail({ to: "a@x.com", subject: "S", body: "B" })).resolves.toEqual({ providerMessageId: "<msg_1@brevo>" });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.brevo.com/v3/smtp/email");
    expect(init.headers["api-key"]).toBe("xkeysib-test");
    expect(sentBody()).toMatchObject({ sender: { email: "no-reply@example.com", name: "Dalolx" }, to: [{ email: "a@x.com" }], subject: "S" });
  });

  it("THROWS when the provider returns an HTTP error (this was silently swallowed before)", async () => {
    fetchMock.mockResolvedValue(reply(401, { code: "unauthorized", message: "Key not found" }));
    const err = await sendNotificationEmail({ to: "a@x.com", subject: "S", body: "B" }).catch((e) => e);
    expect(err).toBeInstanceOf(EmailSendError);
    expect(err).toMatchObject({ message: "Key not found", statusCode: 401, providerName: "unauthorized" });
  });

  it("still throws a useful error when the error body is not JSON", async () => {
    fetchMock.mockResolvedValue(new Response("Bad Gateway", { status: 502 }));
    const err = await sendNotificationEmail({ to: "a@x.com", subject: "S", body: "B" }).catch((e) => e);
    expect(err).toBeInstanceOf(EmailSendError);
    expect(err).toMatchObject({ statusCode: 502 });
  });

  it("propagates a thrown network error unchanged", async () => {
    fetchMock.mockRejectedValue(new Error("fetch failed"));
    await expect(sendNotificationEmail({ to: "a@x.com", subject: "S", body: "B" })).rejects.toThrow("fetch failed");
  });

  it("makes relative links absolute and HTML-escapes subject, body AND link", async () => {
    fetchMock.mockResolvedValue(reply(201, { messageId: "m" }));
    await sendNotificationEmail({ to: "a@x.com", subject: "<b>Hi</b>", body: "x & y", link: '/p/1"><script>alert(1)</script>' });
    const html = sentBody().htmlContent;
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<b>Hi</b>");
    expect(html).toContain("&lt;b&gt;Hi&lt;/b&gt;");
    expect(html).toContain('href="https://app.example.com/p/1&quot;&gt;&lt;script&gt;');
  });
});
