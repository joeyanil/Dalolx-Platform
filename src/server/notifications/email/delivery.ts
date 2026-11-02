import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { classifyEmailError, outcomeAfterFailure, type EmailErrorClass } from "@/domain/notifications/email-retry";
import { sendNotificationEmail } from "./sender";

export interface EmailDeliveryRow {
  id: string;
  user_id: string;
  subject: string;
  body: string;
  link: string | null;
  attempts: number;
}

const MAX_ERROR_LENGTH = 300;

/** Never store or log more than a short, address-free description of why a send failed. */
function describeError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return raw.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[email]").slice(0, MAX_ERROR_LENGTH);
}

export interface AttemptResult {
  sent: boolean;
  errorClass?: EmailErrorClass;
}

/**
 * One delivery attempt for an existing queue row, recording the outcome. The recipient address is read from auth NOW (never
 * stored in the queue). Never throws: a failure is recorded on the row, because callers (a request, the retry job) must go on.
 */
export async function attemptEmailDelivery(admin: SupabaseClient, row: EmailDeliveryRow): Promise<AttemptResult> {
  const attempts = row.attempts + 1;
  try {
    const { data: userRes, error: userError } = await admin.auth.admin.getUserById(row.user_id);
    if (userError) throw userError;
    const email = userRes?.user?.email;
    if (!email) {
      // No address (deleted/anonymised account): nothing can ever be delivered. Not a platform fault, so no alert.
      await admin.from("email_deliveries").update({
        status: "failed", permanent_failure: true, attempts, last_error: "recipient has no email address", alerted_at: new Date().toISOString(),
      }).eq("id", row.id);
      return { sent: false, errorClass: "permanent" };
    }
    await sendNotificationEmail({ to: email, subject: row.subject, body: row.body, link: row.link ?? undefined });
    await admin.from("email_deliveries").update({ status: "sent", attempts, sent_at: new Date().toISOString(), last_error: null }).eq("id", row.id);
    return { sent: true };
  } catch (err) {
    const e = err as { statusCode?: number | null; providerName?: string | null; name?: string; message?: string };
    const errorClass = classifyEmailError({ statusCode: e.statusCode, name: e.providerName ?? e.name, message: e.message });
    const outcome = outcomeAfterFailure(attempts, errorClass);
    const next = outcome.delayMinutes === null ? null : new Date(Date.now() + outcome.delayMinutes * 60_000).toISOString();
    const { error: updateError } = await admin.from("email_deliveries").update({
      status: outcome.status, permanent_failure: outcome.permanent, attempts, last_error: describeError(err),
      ...(next ? { next_attempt_at: next } : {}),
    }).eq("id", row.id);
    if (updateError) console.error(`email delivery ${row.id}: failed AND could not record the failure`, updateError);
    return { sent: false, errorClass };
  }
}

/**
 * Queue an email for a user and try it immediately. If the queue row cannot even be written, fall back to a direct,
 * unrecorded attempt and log loudly: an email must not be lost because the bookkeeping failed.
 */
export async function queueAndSendEmail(
  admin: SupabaseClient,
  opts: { userId: string; eventType: string; subject: string; body: string; link?: string },
): Promise<void> {
  const { data, error } = await admin.from("email_deliveries")
    .insert({ user_id: opts.userId, event_type: opts.eventType, subject: opts.subject, body: opts.body, link: opts.link ?? null })
    .select("id").single();
  if (error || !data) {
    console.error(`queueAndSendEmail: could not record the delivery (event ${opts.eventType}, user ${opts.userId}); sending directly`, error);
    try {
      const { data: userRes } = await admin.auth.admin.getUserById(opts.userId);
      if (userRes?.user?.email) await sendNotificationEmail({ to: userRes.user.email, subject: opts.subject, body: opts.body, link: opts.link });
    } catch (err) {
      console.error(`queueAndSendEmail: direct send failed too (event ${opts.eventType}, user ${opts.userId})`, describeError(err));
    }
    return;
  }
  await attemptEmailDelivery(admin, { id: data.id as string, user_id: opts.userId, subject: opts.subject, body: opts.body, link: opts.link ?? null, attempts: 0 });
}
