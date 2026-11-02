/**
 * Worker entrypoint (wrangler.jsonc `main`). Wraps the OpenNext-generated worker so the Worker also
 * exports a `scheduled()` handler for the Cron Trigger; everything else is delegated untouched.
 *
 * `.open-next/worker.js` only exists after `npm run cf:build`, hence the ts-ignore.
 */
// @ts-expect-error generated at build time by opennextjs-cloudflare
import openNextWorker from "./.open-next/worker.js";
import { runScheduledDispatch, type ScheduledEnv } from "./src/server/jobs/scheduled";

type WorkerEnv = ScheduledEnv & Record<string, unknown>;

const worker = {
  fetch: (request: Request, env: WorkerEnv, ctx: unknown) => openNextWorker.fetch(request, env, ctx),

  async scheduled(_event: unknown, env: WorkerEnv, ctx: unknown) {
    await runScheduledDispatch((request) => openNextWorker.fetch(request, env, ctx), env);
  },
};

export default worker;

// Durable Object classes the generated worker exports; re-exported so enabling OpenNext's DO-backed
// caches later is a config change, not a worker.ts change.
// @ts-expect-error generated at build time by opennextjs-cloudflare
export { DOQueueHandler, DOShardedTagCache, BucketCachePurge } from "./.open-next/worker.js";
