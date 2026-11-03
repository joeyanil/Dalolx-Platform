// Pushes the Dalolx auth redirect URLs and, once Brevo SMTP credentials exist, the branded email templates + SMTP to Supabase.
// Runs on every deploy (.github/workflows/deploy.yml), so the repo, not a dashboard, is the source of truth.
// Needs: SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_REF, APP_URL; optional: BREVO_SMTP_LOGIN, BREVO_SMTP_KEY, NOTIFICATION_EMAIL_FROM.
import { buildAuthConfigPayloads } from "./auth-emails/config.mjs";

const { SUPABASE_ACCESS_TOKEN: token, SUPABASE_PROJECT_REF: ref } = process.env;
if (!token || !ref) {
  console.error("::error::SUPABASE_ACCESS_TOKEN and SUPABASE_PROJECT_REF are required");
  process.exit(1);
}
const { urls, mail } = buildAuthConfigPayloads(process.env);

async function patch(label, body) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/config/auth`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    // Never print the body we sent (it contains the SMTP key); the response is Supabase's own error message.
    console.error(`::error::Supabase auth config sync (${label}) failed (HTTP ${res.status}): ${(await res.text()).slice(0, 300)}`);
    process.exit(1);
  }
  console.log(`Synced: ${label}`);
}

await patch("site URL + redirect allow-list", urls);
if (mail) await patch("Brevo SMTP + 4 email templates", mail);
else console.log("::warning::Brevo SMTP credentials not set: email templates NOT synced (Supabase's built-in mailer is in use: plain, and heavily rate-limited).");
