/**
 * Phase 10 — the service-role client must never reach a browser bundle.
 * eslint.config.js only ever carried a TODO for an import-boundary rule, so this is the enforcement:
 *   1. the modules that hold privileged capability carry `import "server-only"` (the build then fails
 *      if a Client Component ever imports them), and
 *   2. no "use client" file value-imports anything under src/server (type-only imports are erased and
 *      are fine), and no file under components/hooks touches the admin client at all.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

function* walk(dir: string): Generator<string> {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (/\.(ts|tsx)$/.test(p)) yield p;
  }
}

describe("server/client boundary", () => {
  it("privileged modules are marked server-only", () => {
    for (const f of [
      "src/server/supabase/admin-client.ts",
      "src/server/supabase/server-client.ts",
      "src/server/audit/log.ts",
      "src/server/audit/security-event.ts",
    ]) {
      expect(readFileSync(f, "utf8"), f).toMatch(/^import "server-only";/m);
    }
  });

  it('no "use client" file value-imports from src/server (import type is allowed)', () => {
    const offenders: string[] = [];
    for (const f of walk("src")) {
      const src = readFileSync(f, "utf8");
      if (!/^\s*["']use client["']/m.test(src.slice(0, 200))) continue;
      for (const m of src.matchAll(/^import\s+(?!type\b)[^;]*?from\s+["']@\/server\/[^"']+["']/gms)) offenders.push(`${f}: ${m[0].split("\n")[0]}`);
    }
    expect(offenders).toEqual([]);
  });

  it("nothing under components/ or hooks/ references the admin client", () => {
    const offenders = [...walk("src/components"), ...walk("src/hooks")].filter((f) => /admin-client|SERVICE_ROLE/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });
});
