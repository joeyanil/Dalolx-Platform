import "server-only";
import { renderNotificationEmail } from "./template";
import { getEmailApiKey, getNotificationSender } from "./brevo-adapter";

const BREVO_SEND_URL = "https://api.brevo.com/v3/smtp/email";

/** Thrown for any failed send. Carries what the retry policy needs (src/domain/notifications/email-retry.ts). */
export class EmailSendError extends Error {
  constructor(message: string, readonly statusCode?: number | null, readonly providerName?: string | null) {
    super(message);
    this.name = "EmailSendError";
  }
}

export interface SendNotificationEmailOptions {
  to: string;
  subject: string;
  body: string;
  link?: string;
}

const DEFAULT_APP_URL = "https://dalolx.com"; // 01_SYSTEM_ARCHITECTURE.md §11: domain [PENDING — BUSINESS]; overridden by NEXT_PUBLIC_APP_URL wherever it's actually set.

/**
 * One branded template for every notification type (src/server/notifications/email/template.ts). subject/body/link are already fully
 * composed by the domain-events.ts caller. Call this ONLY through the delivery queue (delivery.ts), never directly: the queue is what
 * records, retries and alerts on failure.
 */
export async function sendNotificationEmail(opts: SendNotificationEmailOptions): Promise<{ providerMessageId: string | null }> {
  const apiKey = getEmailApiKey();
  const sender = getNotificationSender();
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || DEFAULT_APP_URL;
  const fullLink = opts.link ? (opts.link.startsWith("http") ? opts.link : `${appUrl}${opts.link}`) : appUrl;
  const rendered = renderNotificationEmail({ subject: opts.subject, body: opts.body, fullLink, appUrl });

  // A fetch network failure throws (and is treated as transient by the retry policy). An HTTP error does NOT throw, so it must
  // be converted to an exception here — ignoring the response status would make every bad key, unvalidated sender, rate limit
  // or invalid address invisible. Callers (the delivery queue) record, classify and retry the thrown EmailSendError.
  const res = await fetch(BREVO_SEND_URL, {
    method: "POST",
    headers: { "api-key": apiKey, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender,
      to: [{ email: opts.to }],
      subject: opts.subject,
      htmlContent: rendered.html,
      textContent: rendered.text,
    }),
  });
  const payload = (await res.json().catch(() => null)) as { messageId?: string; code?: string; message?: string } | null;
  if (!res.ok) {
    throw new EmailSendError(payload?.message ?? `email provider rejected the message (HTTP ${res.status})`, res.status, payload?.code ?? null);
  }
  return { providerMessageId: payload?.messageId ?? null };
}
