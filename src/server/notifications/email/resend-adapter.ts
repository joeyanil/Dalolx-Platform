import "server-only";
import { Resend } from "resend";

// Mirrors src/server/files/storage-client.ts's own convention: fail loudly and
// immediately on missing configuration rather than letting a send silently
// no-op. FROM address is required precisely because Resend rejects sends
// without a verified sender — better to fail at startup-of-use than
// discover it from a bounced/rejected send in production.
export function createResendClient() {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    throw new Error("Resend client misconfigured — missing RESEND_API_KEY");
  }
  return new Resend(apiKey);
}

export function getNotificationFromAddress(): string {
  const from = process.env.NOTIFICATION_EMAIL_FROM;
  if (!from) {
    throw new Error("NOTIFICATION_EMAIL_FROM not configured");
  }
  return from;
}
