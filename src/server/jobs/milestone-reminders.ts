import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_REMINDER_LEAD_DAYS, targetEscalation, type EscalationStatus } from "@/domain/projects/milestone-escalation";
import { notifyMilestoneReviewOverdue, notifyMilestoneReviewReminder } from "@/server/notifications/domain-events";
import { readNumericSetting } from "@/server/settings/numeric-setting";

interface Row {
  milestone_id: string; project_id: string; milestone_title: string; project_title: string;
  first_review_deadline: string; escalation_status: EscalationStatus;
}

export interface MilestoneReminderResult {
  awaitingReview: number;
  reminded: number;
  escalated: number;
  [key: string]: unknown;
}

/**
 * Master Spec §5.4: reminders before a milestone's review deadline, and a Critical escalation when it lapses. Idempotent: the
 * state is advanced with a compare-and-set BEFORE notifying, so overlapping runs cannot send the same rung twice (a crash between
 * the two loses that one notice rather than duplicating it). A job that was down jumps to the current rung. It never approves,
 * rejects or extends anything: silence is not acceptance.
 */
export async function runMilestoneReminders(admin: SupabaseClient, now: Date = new Date()): Promise<MilestoneReminderResult> {
  const { data, error } = await admin.rpc("fn_list_milestones_awaiting_review");
  if (error) throw new Error(`could not list milestones awaiting review: ${error.message}`);
  const rows = (data ?? []) as Row[];
  const leadDays = await readNumericSetting(admin, "milestone_review_reminder_lead_days", DEFAULT_REMINDER_LEAD_DAYS, { min: 0, max: 30 });

  let reminded = 0, escalated = 0;
  for (const row of rows) {
    const deadline = new Date(row.first_review_deadline);
    const target = targetEscalation(now, deadline, leadDays, row.escalation_status);
    if (target === row.escalation_status) continue;

    const { data: won, error: advanceError } = await admin.rpc("fn_advance_milestone_escalation", {
      p_milestone_id: row.milestone_id, p_from: row.escalation_status, p_to: target,
    });
    if (advanceError) throw new Error(`could not advance milestone ${row.milestone_id}: ${advanceError.message}`);
    if (!won) continue; // another run, or the client responding, got there first

    const m = { milestoneId: row.milestone_id, projectId: row.project_id, milestoneTitle: row.milestone_title, projectTitle: row.project_title, deadline };
    if (target === "reminded") { await notifyMilestoneReviewReminder(admin, m); reminded++; }
    else { await notifyMilestoneReviewOverdue(admin, m); escalated++; }
  }
  return { awaitingReview: rows.length, reminded, escalated };
}
