import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { attemptEmailDelivery, type EmailDeliveryRow } from "@/server/notifications/email/delivery";
import type { SystemAlert } from "./system-alerts";

const BATCH = 50;
const CONFIG_ALERT_QUIET_HOURS = 6;

export interface EmailRetryResult {
  claimed: number;
  sent: number;
  willRetry: number;
  failed: number;
  alertedFailures: number;
  [key: string]: unknown;
}

/**
 * The email_retry job (01_SYSTEM_ARCHITECTURE.md §7). Re-attempts due queue rows, then makes sure a human hears about
 * emails that will never be delivered:
 *   - a CONFIG failure (bad API key / unverified domain) affects every email, so it alerts at once, at most every 6 hours;
 *   - rows that exhausted their attempts, or failed permanently, are reported once each (alerted_at) in a single summary.
 * Alerts go out through the runner (Critical, in-app to founders + owner), never by email alone, so a broken email provider
 * cannot hide its own failure.
 */
export async function runEmailRetry(admin: SupabaseClient): Promise<{ result: EmailRetryResult; alerts: SystemAlert[] }> {
  const { data, error } = await admin.rpc("fn_claim_email_deliveries", { p_limit: BATCH, p_lease_minutes: 10 });
  if (error) throw new Error(`could not claim email deliveries: ${error.message}`);
  const rows = (data ?? []) as EmailDeliveryRow[];

  let sent = 0, willRetry = 0, failed = 0, configFailures = 0;
  for (const row of rows) {
    const r = await attemptEmailDelivery(admin, row);
    if (r.sent) sent++;
    else if (r.errorClass === "config") { configFailures++; willRetry++; }
    else if (r.errorClass === "permanent") failed++;
    else willRetry++;
  }

  const alerts: SystemAlert[] = [];

  if (configFailures > 0) {
    const since = new Date(Date.now() - CONFIG_ALERT_QUIET_HOURS * 3_600_000).toISOString();
    const { count } = await admin.from("notification_events").select("id", { count: "exact", head: true })
      .eq("event_type", "system.email_misconfigured").gte("created_at", since);
    if ((count ?? 0) === 0) {
      alerts.push({
        eventType: "system.email_misconfigured",
        title: "Email provider is rejecting messages — check configuration",
        body: "The email provider refused messages with an authorization/domain error (API key or sender domain). No notification emails are being delivered until this is fixed; in-app notifications still work. Queued emails retry automatically.",
      });
    }
  }

  const { data: dead } = await admin.from("email_deliveries").select("id, permanent_failure")
    .eq("status", "failed").is("alerted_at", null).limit(200);
  const deadRows = (dead ?? []) as { id: string; permanent_failure: boolean }[];
  if (deadRows.length > 0) {
    await admin.from("email_deliveries").update({ alerted_at: new Date().toISOString() }).in("id", deadRows.map((d) => d.id));
    const exhausted = deadRows.filter((d) => !d.permanent_failure).length;
    alerts.push({
      eventType: "system.email_delivery_failed",
      title: `${deadRows.length} notification email${deadRows.length === 1 ? "" : "s"} could not be delivered`,
      body: `${exhausted} gave up after all retries; ${deadRows.length - exhausted} were rejected as undeliverable. The in-app notifications were still delivered. See email_deliveries (status 'failed').`,
    });
  }

  return { result: { claimed: rows.length, sent, willRetry, failed, alertedFailures: deadRows.length }, alerts };
}
