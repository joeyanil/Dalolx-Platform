// Dalolx auth emails (sign-up confirmation, password reset, invitation, email change), sent by Supabase Auth through Brevo SMTP.
// Same look as src/server/notifications/email/template.ts: table layout, INLINE styles, hosted PNG logo, solid brand colours.
// Placeholders such as {{ .ConfirmationURL }} are Supabase's Go-template variables and are filled in by Supabase at send time.
// Pure functions: no I/O, so tests can import them and scripts/sync-auth-config.mjs pushes them to Supabase on every deploy.

const BRAND = { obsidian: "#0B0E17", cyan: "#5CE3FC", ice: "#F4F7FC" };
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

function layout({ preheader, title, intro, buttonLabel, outro }) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>${title}</title></head>
<body style="margin:0;padding:0;background:#F6F8FC;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6F8FC;"><tr><td align="center" style="padding:24px 12px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFFFF;border-radius:12px;overflow:hidden;border:1px solid #E3E8F2;">
    <tr><td style="background:${BRAND.obsidian};padding:20px 24px;border-bottom:3px solid ${BRAND.cyan};">
      <a href="{{ .SiteURL }}" style="text-decoration:none;"><img src="{{ .SiteURL }}/brand/logo/email-logo.png" width="150" alt="Dalolx" style="display:block;border:0;height:auto;max-width:150px;"></a>
    </td></tr>
    <tr><td style="padding:28px 24px 8px;font-family:${FONT};">
      <p style="margin:0 0 12px;font-size:20px;line-height:1.35;font-weight:600;color:${BRAND.obsidian};">${title}</p>
      <p style="margin:0 0 22px;font-size:15px;line-height:1.55;color:#4B556C;">${intro}</p>
      <table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:8px;background:${BRAND.obsidian};">
        <a href="{{ .ConfirmationURL }}" style="display:inline-block;padding:13px 26px;font-family:${FONT};font-size:15px;font-weight:600;color:${BRAND.ice};text-decoration:none;border-radius:8px;">${buttonLabel}</a>
      </td></tr></table>
      <p style="margin:22px 0 0;font-size:13px;line-height:1.5;color:#66708A;">Button not working? Copy this link into your browser:<br><a href="{{ .ConfirmationURL }}" style="color:#3F4FE0;word-break:break-all;">{{ .ConfirmationURL }}</a></p>
    </td></tr>
    <tr><td style="padding:20px 24px 8px;font-family:${FONT};">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="background:#F6F8FC;border:1px solid #E3E8F2;border-radius:8px;padding:12px 14px;font-size:13px;line-height:1.5;color:#4B556C;">
        <strong style="color:${BRAND.obsidian};">Tip:</strong> if our emails land in spam or junk, open one and tap <strong>&ldquo;Not spam&rdquo;</strong> so future messages reach your inbox.
      </td></tr></table>
    </td></tr>
    <tr><td style="padding:16px 24px 24px;font-family:${FONT};font-size:12px;line-height:1.5;color:#66708A;">${outro}</td></tr>
  </table>
</td></tr></table>
</body></html>`;
}

export const AUTH_EMAILS = {
  confirmation: {
    subject: "Confirm your Dalolx account",
    html: layout({
      preheader: "One tap to activate your Dalolx account.",
      title: "Welcome to Dalolx",
      intro: "Thanks for signing up. Confirm your email address to activate your account.",
      buttonLabel: "Confirm email",
      outro: "If you didn&rsquo;t create a Dalolx account, you can safely ignore this email.",
    }),
  },
  recovery: {
    subject: "Reset your Dalolx password",
    html: layout({
      preheader: "Use this link to choose a new password.",
      title: "Reset your password",
      intro: "We received a request to reset the password for your Dalolx account. For your security, this link expires in 1 hour.",
      buttonLabel: "Reset password",
      outro: "If you didn&rsquo;t ask for this, ignore this email. Your password will not change.",
    }),
  },
  invite: {
    subject: "You&rsquo;re invited to Dalolx".replace("&rsquo;", "’"),
    html: layout({
      preheader: "You have been invited to join Dalolx.",
      title: "You&rsquo;re invited to Dalolx",
      intro: "You&rsquo;ve been invited to join Dalolx. Accept the invitation to set up your account.",
      buttonLabel: "Accept invitation",
      outro: "If you weren&rsquo;t expecting this invitation, you can ignore this email.",
    }),
  },
  email_change: {
    subject: "Confirm your new Dalolx email address",
    html: layout({
      preheader: "Confirm the new email address for your Dalolx account.",
      title: "Confirm your new email",
      intro: "Confirm that <strong>{{ .NewEmail }}</strong> is the new email address for your Dalolx account.",
      buttonLabel: "Confirm new email",
      outro: "If you didn&rsquo;t request this change, secure your account by resetting your password.",
    }),
  },
};
