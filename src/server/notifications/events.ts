import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { queueAndSendEmail } from "./email/delivery";

export type NotificationPriority = "critical" | "important" | "normal";

export interface EmitNotificationEventOptions {
  eventType: string;
  entityType: string;
  entityId: string;
  priority: NotificationPriority;
  payload?: Record<string, unknown>;
  title: string;
  body?: string;
  link?: string;
  recipientUserIds: string[];
}

/**
 * The single fan-out entrypoint for every domain event
 * (06_MESSAGING_NOTIFICATION_SPEC.md §9). In-app delivery is a DB-layer
 * decision (fn_emit_notification_event, 0027) — Postgres stays the source
 * of truth for who got notified in-app; this function never decides that
 * client-side, it only supplies the candidate recipient list. Email is
 * inherently an app-layer side effect (Postgres can't make HTTP calls),
 * decoupled on purpose: a failed email send never touches, blocks, or gets
 * confused with the in-app fan-out that already committed in its own
 * transaction.
 *
 * Best-effort by construction: every call site here runs AFTER the real
 * business mutation (payment verified, milestone delivered, ...) already
 * succeeded. A notification-system failure must never surface as a failure
 * of that action, so every error is caught and logged, never thrown or
 * returned to the caller.
 */
export async function emitNotificationEvent(admin: SupabaseClient, opts: EmitNotificationEventOptions): Promise<void> {
  if (opts.recipientUserIds.length === 0) return;

  let eventId: string | null = null;
  try {
    const { data, error } = await admin.rpc("fn_emit_notification_event", {
      p_event_type: opts.eventType,
      p_entity_type: opts.entityType,
      p_entity_id: opts.entityId,
      p_priority: opts.priority,
      p_payload: opts.payload ?? {},
      p_title: opts.title,
      p_body: opts.body ?? null,
      p_link: opts.link ?? null,
      p_recipient_user_ids: opts.recipientUserIds,
    });
    if (error) {
      console.error("emitNotificationEvent: fn_emit_notification_event failed", opts.eventType, error);
      return;
    }
    eventId = data as string;
  } catch (err) {
    console.error("emitNotificationEvent: unexpected RPC failure", opts.eventType, err);
    return;
  }

  // Email — always checks the recipient's actual preference (unlike in-app,
  // Critical priority does NOT force this channel; 06 §10 only forces
  // in-app). One recipient's bad lookup/send must never block another's.
  await Promise.all(opts.recipientUserIds.map(async (userId) => {
    try {
      const { data: pref } = await admin
        .from("notification_preferences")
        .select("enabled")
        .eq("user_id", userId)
        .eq("channel", "email")
        .eq("event_type", opts.eventType)
        .maybeSingle();
      // Absence of a row means enabled (the column's own schema default),
      // not "unset" — only an explicit `enabled: false` row suppresses it.
      if (pref && pref.enabled === false) return;

      // Recorded, attempted now, and retried by the email_retry job if it fails (migration 0049). The address is looked up
      // at send time, not stored.
      await queueAndSendEmail(admin, { userId, eventType: opts.eventType, subject: opts.title, body: opts.body ?? opts.title, link: opts.link });
    } catch (err) {
      console.error(`emitNotificationEvent: email dispatch failed (event ${eventId}, user ${userId})`, err);
    }
  }));
}
