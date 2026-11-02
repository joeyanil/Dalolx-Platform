import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { dueRung, parseLadderDays, type WaitingOn } from "@/domain/projects/hold-ladder";
import { notifyProjectHoldRung } from "@/server/notifications/domain-events";

interface HoldRow {
  project_id: string;
  title: string;
  waiting_on: WaitingOn;
  hold_started_at: string;
  ladder_stage: number;
}

export interface OnHoldReminderResult {
  holdsChecked: number;
  rungsSent: { rung: number; count: number }[];
  [key: string]: unknown;
}

/**
 * The ON_HOLD reminder ladder (Master Spec §5.3). Idempotent: each project's ladder position is stored per hold, and
 * advanced with a compare-and-set BEFORE anything is sent, so two overlapping runs can never both send the same rung.
 * The trade-off is deliberate: if the process dies between the advance and the send, that one reminder is lost (the
 * next rung still follows), which is better than a client getting the same reminder twice. A project that has gone
 * past a rung while the job was down jumps straight to the current rung rather than replaying earlier ones.
 */
export async function runOnHoldReminders(admin: SupabaseClient, now: Date = new Date()): Promise<OnHoldReminderResult> {
  const [{ data: holds, error: holdsError }, { data: setting }] = await Promise.all([
    admin.rpc("fn_list_on_hold_projects"),
    admin.from("system_settings").select("value").eq("key", "on_hold_reminder_days").maybeSingle(),
  ]);
  if (holdsError) throw new Error(`could not list held projects: ${holdsError.message}`);

  const days = parseLadderDays(setting?.value);
  const sent = new Map<number, number>();
  const rows = (holds ?? []) as HoldRow[];

  for (const hold of rows) {
    const heldMs = now.getTime() - new Date(hold.hold_started_at).getTime();
    const rung = dueRung(heldMs, days);
    if (rung === 0 || rung <= hold.ladder_stage) continue;

    const { data: won, error: advanceError } = await admin.rpc("fn_advance_hold_ladder", {
      p_project_id: hold.project_id,
      p_hold_started_at: hold.hold_started_at,
      p_from: hold.ladder_stage,
      p_to: rung,
    });
    if (advanceError) throw new Error(`could not advance hold ladder for ${hold.project_id}: ${advanceError.message}`);
    if (!won) continue; // another run, or a resume / new hold, got there first

    await notifyProjectHoldRung(
      admin,
      { id: hold.project_id, title: hold.title, waitingOn: hold.waiting_on },
      rung,
      heldMs / 86_400_000,
    );
    sent.set(rung, (sent.get(rung) ?? 0) + 1);
  }

  return {
    holdsChecked: rows.length,
    rungsSent: [...sent.entries()].sort((a, b) => a[0] - b[0]).map(([rung, count]) => ({ rung, count })),
  };
}
