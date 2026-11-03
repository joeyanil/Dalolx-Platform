import { AUTH_EMAILS } from "./templates.mjs";

/** "Name <a@b.com>" or "a@b.com" -> { email, name } (name optional). */
export function parseSender(from) {
  const m = String(from ?? "").match(/^\s*"?([^"<]*?)"?\s*<\s*([^<>\s]+@[^<>\s]+)\s*>\s*$/);
  if (m) return { email: m[2], name: m[1].trim() || "Dalolx" };
  const bare = String(from ?? "").trim();
  return /^[^<>\s]+@[^<>\s]+$/.test(bare) ? { email: bare, name: "Dalolx" } : null;
}

/**
 * The PATCH body for Supabase's Management API (PATCH /v1/projects/{ref}/config/auth). Only the fields listed here are changed.
 * SMTP is included only when BOTH Brevo SMTP credentials are present; the URL settings and templates are always synced.
 */
export function buildAuthConfigPayload(env) {
  const appUrl = String(env.APP_URL ?? "").replace(/\/+$/, "");
  if (!/^https:\/\/[^/\s]+$/.test(appUrl)) throw new Error("APP_URL must be an https origin, e.g. https://www.example.com");
  const payload = {
    site_url: appUrl,
    uri_allow_list: `${appUrl}/**`,
    mailer_subjects_confirmation: AUTH_EMAILS.confirmation.subject,
    mailer_templates_confirmation_content: AUTH_EMAILS.confirmation.html,
    mailer_subjects_recovery: AUTH_EMAILS.recovery.subject,
    mailer_templates_recovery_content: AUTH_EMAILS.recovery.html,
    mailer_subjects_invite: AUTH_EMAILS.invite.subject,
    mailer_templates_invite_content: AUTH_EMAILS.invite.html,
    mailer_subjects_email_change: AUTH_EMAILS.email_change.subject,
    mailer_templates_email_change_content: AUTH_EMAILS.email_change.html,
  };
  let smtp = false;
  if (env.BREVO_SMTP_LOGIN && env.BREVO_SMTP_KEY) {
    const sender = parseSender(env.NOTIFICATION_EMAIL_FROM);
    if (!sender) throw new Error("NOTIFICATION_EMAIL_FROM must be 'a@b.com' or 'Name <a@b.com>'");
    Object.assign(payload, {
      smtp_host: "smtp-relay.brevo.com",
      smtp_port: "587",
      smtp_user: env.BREVO_SMTP_LOGIN,
      smtp_pass: env.BREVO_SMTP_KEY,
      smtp_admin_email: sender.email,
      smtp_sender_name: sender.name,
    });
    smtp = true;
  }
  return { payload, smtp };
}
