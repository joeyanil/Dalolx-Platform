/** The silent-failure bug: Resend v4 RETURNS { data, error } instead of throwing; the old sender ignored it. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.fn();
vi.mock("@/server/notifications/email/resend-adapter", () => ({
  createResendClient: () => ({ emails: { send } }),
  getNotificationFromAddress: () => "Dalolx <no-reply@example.com>",
}));

import { EmailSendError, sendNotificationEmail } from "@/server/notifications/email/sender";

beforeEach(() => { send.mockReset(); process.env.NEXT_PUBLIC_APP_URL = "https://app.example.com"; });

describe("sendNotificationEmail", () => {
  it("returns the provider message id on success", async () => {
    send.mockResolvedValue({ data: { id: "msg_1" }, error: null });
    await expect(sendNotificationEmail({ to: "a@x.com", subject: "S", body: "B" })).resolves.toEqual({ providerMessageId: "msg_1" });
  });

  it("THROWS when the provider returns an error object (this was silently swallowed before)", async () => {
    send.mockResolvedValue({ data: null, error: { name: "invalid_api_key", message: "API key is invalid", statusCode: 403 } });
    const err = await sendNotificationEmail({ to: "a@x.com", subject: "S", body: "B" }).catch((e) => e);
    expect(err).toBeInstanceOf(EmailSendError);
    expect(err).toMatchObject({ message: "API key is invalid", statusCode: 403, providerName: "invalid_api_key" });
  });

  it("propagates a thrown network error unchanged", async () => {
    send.mockRejectedValue(new Error("fetch failed"));
    await expect(sendNotificationEmail({ to: "a@x.com", subject: "S", body: "B" })).rejects.toThrow("fetch failed");
  });

  it("makes relative links absolute and HTML-escapes subject, body AND link", async () => {
    send.mockResolvedValue({ data: { id: "m" }, error: null });
    await sendNotificationEmail({ to: "a@x.com", subject: "<b>Hi</b>", body: "x & y", link: '/p/1"><script>alert(1)</script>' });
    const html = send.mock.calls[0]![0].html as string;
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<b>Hi</b>");
    expect(html).toContain("&lt;b&gt;Hi&lt;/b&gt;");
    expect(html).toContain('href="https://app.example.com/p/1&quot;&gt;&lt;script&gt;');
  });
});
