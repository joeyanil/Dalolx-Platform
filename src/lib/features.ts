/**
 * Launch switches — product capabilities that exist in the code but are deliberately OFF for launch.
 *
 * A switch is a decision recorded in code, not a TODO: flipping one is a one-line, reviewable change, and every place that
 * honours it is covered by tests/unit/hardening/launch-switches.test.ts (which fails if the server stops enforcing it).
 *
 * The server is the authority: the UI hides the control AND the API refuses the call (Invariant 0 — no UI-only gating).
 */
export type FeatureKey = "messageReactions";

export const FEATURES: { readonly [K in FeatureKey]: boolean } = {
  /**
   * Emoji reactions on messages. OFF for launch — founder decision recorded in the Phase 12 hand-off.
   * Why a switch rather than deleting the feature: the specs disagree. Master Spec §6.7/§23 list reactions as NOT part of the MVP,
   * while 06_MESSAGING_NOTIFICATION_SPEC later approved building them (so the table, DB function and realtime broadcast exist).
   * Hiding them for launch honours both; turning them on later is this one line.
   */
  messageReactions: false,
};
