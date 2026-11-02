/**
 * Cloudflare Cron Trigger → the app's dispatcher route.
 *
 * Why this exists: OpenNext's generated worker (.open-next/worker.js) exports ONLY `fetch`. A Cron Trigger
 * declared in wrangler.jsonc therefore fired into a Worker with no `scheduled()` handler, and no job ever
 * ran (found in the Phase 10 close-out checklist). worker.ts adds the handler; this holds its logic so it
 * can be unit-tested without the generated bundle.
 *
 * The request is passed to the app's own `fetch` in-process instead of going over the network to the public
 * hostname: no hostname/service-binding config to get wrong (Master Spec §21: no hard-coded domain), nothing
 * external can intercept it, and it still goes through the dispatcher route's bearer check.
 */

export interface ScheduledEnv {
  CRON_SECRET?: string;
}

/** Placeholder origin: the request never leaves the Worker, only its path/headers matter. */
export const INTERNAL_ORIGIN = "https://cron.internal.invalid";
export const DISPATCH_PATH = "/api/cron/dispatch";

export async function runScheduledDispatch(
  appFetch: (request: Request) => Promise<Response>,
  env: ScheduledEnv,
): Promise<void> {
  if (!env.CRON_SECRET) {
    // Fail loudly: a silent return here is exactly the "cron permanently inert" failure this file fixes.
    throw new Error("scheduled dispatch aborted: CRON_SECRET is not configured on the Worker");
  }
  const response = await appFetch(
    new Request(`${INTERNAL_ORIGIN}${DISPATCH_PATH}`, {
      method: "POST",
      headers: { authorization: `Bearer ${env.CRON_SECRET}` },
    }),
  );
  if (!response.ok) {
    // Body is the dispatcher's own JSON (job names + sanitized errors), never secrets.
    const detail = (await response.text().catch(() => "")).slice(0, 500);
    throw new Error(`scheduled dispatch failed: HTTP ${response.status} ${detail}`);
  }
}
