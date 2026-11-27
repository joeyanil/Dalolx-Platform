import { BRAND, SITE } from "@/lib/brand";

export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export interface EmailParts {
  subject: string;
  body?: string;
  /** Absolute URL of the "View in Dalolx" button. */
  fullLink: string;
  /** Site origin, used for the logo image and the settings link. */
  appUrl: string;
}

/**
 * Notification email in the Dalolx brand. Email clients ignore CSS files, most web fonts, SVG and gradients, so this is a
 * table layout with INLINE styles, a PNG logo (hosted at /brand/logo/email-logo.png) with alt text, and solid colours only.
 * Everything user-influenced goes through escapeHtml. Returns both html and a plain-text alternative (better deliverability,
 * and what screen-reader/plain clients show).
 */
export function renderNotificationEmail({ subject, body, fullLink, appUrl }: EmailParts): { html: string; text: string } {
  const s = escapeHtml(subject);
  const b = body ? escapeHtml(body) : "";
  const link = escapeHtml(fullLink);
  const logo = escapeHtml(`${appUrl}/brand/logo/email-logo.png`);
  const settings = escapeHtml(`${appUrl}/dashboard/settings`);
  const font = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>${s}</title></head>
<body style="margin:0;padding:0;background:#F6F8FC;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${b || s}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6F8FC;"><tr><td align="center" style="padding:24px 12px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFFFF;border-radius:12px;overflow:hidden;border:1px solid #E3E8F2;">
    <tr><td style="background:${BRAND.obsidian};padding:20px 24px;border-bottom:3px solid ${SITE.ember};">
      <a href="${escapeHtml(appUrl)}" style="text-decoration:none;"><img src="${logo}" width="150" alt="Dalolx" style="display:block;border:0;height:auto;max-width:150px;"></a>
    </td></tr>
    <tr><td style="padding:28px 24px 8px;font-family:${font};">
      <p style="margin:0 0 12px;font-size:18px;line-height:1.35;font-weight:600;color:${BRAND.obsidian};">${s}</p>
      ${b ? `<p style="margin:0 0 20px;font-size:15px;line-height:1.55;color:#4B556C;">${b}</p>` : ""}
      <table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:8px;background:${BRAND.obsidian};">
        <a href="${link}" style="display:inline-block;padding:12px 22px;font-family:${font};font-size:15px;font-weight:600;color:${BRAND.ice};text-decoration:none;border-radius:8px;">View in Dalolx</a>
      </td></tr></table>
    </td></tr>
    <tr><td style="padding:24px;font-family:${font};font-size:12px;line-height:1.5;color:#66708A;">
      You are receiving this because of your notification settings. <a href="${settings}" style="color:#3F4FE0;">Manage notifications</a>.
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;
  const text = [subject, body ?? "", "", `View in Dalolx: ${fullLink}`, "", `Manage notifications: ${appUrl}/dashboard/settings`].filter((l, i) => l !== "" || i > 1).join("\n");
  return { html, text };
}
