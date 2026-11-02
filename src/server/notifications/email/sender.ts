import "server-only";
import { renderNotificationEmail } from "./template";
import { createResendClient, getNotificationFromAddress } from "./resend-adapter";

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
  const resend = createResendClient();
  const from = getNotificationFromAddress();
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || DEFAULT_APP_URL;
  const fullLink = opts.link ? (opts.link.startsWith("http") ? opts.link : `${appUrl}${opts.link}`) : appUrl;
  const rendered = renderNotificationEmail({ subject: opts.subject, body: opts.body, fullLink, appUrl });

  // The Resend SDK does NOT throw on API failures (bad key, unverified domain, rate limit, invalid address): it returns
  // { data, error }. Ignoring that return value made every such failure invisible. Convert it to an exception here, so
  // callers (the delivery queue) can record, classify and retry it.
  const { data, error } = await resend.emails.send({
    from,
    to: opts.to,
    subject: opts.subject,
    html: rendered.html,
    text: rendered.text,
  });
  if (error) {
    const e = error as { message?: string; name?: string; statusCode?: number | null };
    throw new EmailSendError(e.message ?? "email provider rejected the message", e.statusCode ?? null, e.name ?? null);
  }
  return { providerMessageId: data?.id ?? null };
}
