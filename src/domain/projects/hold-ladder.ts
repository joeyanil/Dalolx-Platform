/**
 * ON_HOLD reminder ladder (Master Spec §5.3, 05_PROJECT_WORKFLOW_SPEC.md "ON_HOLD"):
 *   rung 1  reminder to whoever the project is waiting on
 *   rung 2  second reminder + escalation flag to the team
 *   rung 3  manual team review
 * The system NEVER cancels or resumes a held project by itself; rung 3 only asks a human to decide.
 * Pure functions: no I/O, so the whole policy is unit-testable.
 */

export type HoldRung = 0 | 1 | 2 | 3;
export type WaitingOn = "client" | "team" | "payment" | "external_dependency";

/** Founders' chosen ladder (Phase 11): day 2, 5, 10. Used when the system_settings value is missing or invalid. */
export const DEFAULT_LADDER_DAYS: readonly [number, number, number] = [2, 5, 10];

/**
 * system_settings.on_hold_reminder_days must be exactly three positive, strictly increasing numbers of days.
 * Anything else (wrong length, strings, zero, out of order, absurdly large) is treated as a settings mistake and
 * replaced by the default, so a typo in the admin UI cannot silently switch reminders off or fire them all at once.
 */
export function parseLadderDays(value: unknown): readonly [number, number, number] {
  if (!Array.isArray(value) || value.length !== 3) return DEFAULT_LADDER_DAYS;
  const nums = value as unknown[];
  if (!nums.every((n) => typeof n === "number" && Number.isFinite(n) && n > 0 && n <= 365)) return DEFAULT_LADDER_DAYS;
  const [a, b, c] = nums as [number, number, number];
  if (!(a < b && b < c)) return DEFAULT_LADDER_DAYS;
  return [a, b, c];
}

/** The highest rung whose day has been reached. If the job was down for a while, we jump straight to the right
 *  rung instead of sending rung 1, then 2, then 3 in one burst. */
export function dueRung(heldMs: number, days: readonly [number, number, number]): HoldRung {
  const heldDays = heldMs / 86_400_000;
  if (heldDays >= days[2]) return 3;
  if (heldDays >= days[1]) return 2;
  if (heldDays >= days[0]) return 1;
  return 0;
}

export type HoldAudience = "org_members" | "project_team";

/** Who is being waited on, in terms of the people who can act. Payment is the client's to make. */
export function waitingParty(waitingOn: WaitingOn): HoldAudience {
  return waitingOn === "client" || waitingOn === "payment" ? "org_members" : "project_team";
}

export const WAITING_ON_LABEL: Record<WaitingOn, string> = {
  client: "your input",
  team: "our team",
  payment: "a payment",
  external_dependency: "a third party",
};
