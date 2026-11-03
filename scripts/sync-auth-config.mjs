// Pushes the Dalolx auth email templates, redirect URLs and (when credentials exist) Brevo SMTP to the Supabase project.
// Runs on every deploy (.github/workflows/deploy.yml), so the repo, not a dashboard, is the source of truth.
// Needs: SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_REF, APP_URL; optional: BREVO_SMTP_LOGIN, BREVO_SMTP_KEY, NOTIFICATION_EMAIL_FROM.
import { buildAuthConfigPayload } from "./auth-emails/config.mjs";

const { SUPABASE_ACCESS_TOKEN: token, SUPABASE_PROJECT_REF: ref } = process.env;
if (!token || !ref) {
  console.error("::error::SUPABASE_ACCESS_TOKEN and SUPABASE_PROJECT_REF are required");
  process.exit(1);
}
const { payload, smtp } = buildAuthConfigPayload(process.env);
const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/config/auth`, {
  method: "PATCH",
  headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
  body: JSON.stringify(payload),
});
if (!res.ok) {
  // Never print the payload (it contains the SMTP key); the response body is Supabase's own error message.
  console.error(`::error::Supabase auth config sync failed (HTTP ${res.status}): ${(await res.text()).slice(0, 300)}`);
  process.exit(1);
}
console.log(`Auth config synced: site URL, redirect allow-list, ${Object.keys(payload).filter((k) => k.startsWith("mailer_templates")).length} email templates, SMTP ${smtp ? "Brevo" : "NOT configured (Supabase built-in mailer, heavily rate-limited)"}.`);
