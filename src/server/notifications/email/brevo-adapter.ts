import "server-only";

// Mirrors src/server/files/storage-client.ts's own convention: fail loudly and immediately on missing configuration rather
// than letting a send silently no-op. Brevo rejects sends whose sender address has not been validated in the Brevo account,
// so the FROM address is required — better to fail at point-of-use than to discover it from a rejected send in production.
export function getEmailApiKey(): string {
  const apiKey = process.env.BREVO_API_KEY;
  if (!apiKey) {
    throw new Error("Email provider misconfigured — missing BREVO_API_KEY");
  }
  return apiKey;
}

export interface NotificationSender {
  email: string;
  name?: string;
}

/** NOTIFICATION_EMAIL_FROM is either a bare address ("a@b.com") or "Display Name <a@b.com>". Brevo wants them split. */
export function getNotificationSender(): NotificationSender {
  const from = process.env.NOTIFICATION_EMAIL_FROM;
  if (!from) {
    throw new Error("NOTIFICATION_EMAIL_FROM not configured");
  }
  const m = from.match(/^\s*"?([^"<]*?)"?\s*<\s*([^<>\s]+@[^<>\s]+)\s*>\s*$/);
  if (m) {
    const name = m[1]!.trim();
    return name ? { email: m[2]!, name } : { email: m[2]! };
  }
  if (/^[^<>\s]+@[^<>\s]+$/.test(from.trim())) return { email: from.trim() };
  throw new Error("NOTIFICATION_EMAIL_FROM not configured — expected 'a@b.com' or 'Name <a@b.com>'");
}
