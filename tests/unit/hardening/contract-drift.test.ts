import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

/**
 * Contract drift guard (Phase 13). docs/architecture/03_API_CONTRACTS.md and src/app/api/**\/route.ts must describe the same set of
 * endpoints. A route added without a contract row, or a row left behind after a route is removed, turns this red.
 * Path parameters are compared by position, not by name (`:id`, `[id]`, `:userId` are the same thing).
 */
const ROOT = join(__dirname, "..", "..", "..");
const API = join(ROOT, "src", "app", "api");
const CONTRACT = join(ROOT, "docs", "architecture", "03_API_CONTRACTS.md");

/** Documented rows that deliberately have NO route handler. Each is footnoted in the contract; a stale entry fails below. */
const INTENTIONALLY_ROUTELESS = new Set([
  "POST /api/invoices",                // every invoice is system-generated (footnote no-invoices-route)
  "POST /api/payments/:x/proof",       // the proof is created together with the payment (footnote no-proof-route)
  "PATCH /api/quotes/:x/items",        // quote items are edited through the draft-version flow (footnote on the row)
  "GET /api/organizations/:x",         // served by Server Components (footnote no-route-ssr)
  "GET /api/audit-logs",               // served by the audit page; export has its own route (footnote no-route-ssr)
  "GET /api/audit-logs/export",        // removed by owner decision: the Audit logs screen and its CSV export no longer exist (recording continues)
]);

const norm = (path: string) => path.split("?")[0]!.replace(/\[[^\]]+\]/g, ":x").replace(/:[A-Za-z_]+/g, ":x").replace(/\/+$/, "");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : name === "route.ts" ? [full] : [];
  });
}

function routesInCode(): Set<string> {
  const out = new Set<string>();
  for (const file of walk(API)) {
    const path = "/api/" + relative(API, join(file, "..")).split(sep).filter(Boolean).join("/");
    const src = readFileSync(file, "utf8");
    for (const m of src.matchAll(/export\s+async\s+function\s+(GET|POST|PUT|PATCH|DELETE)\b/g)) out.add(`${m[1]} ${norm(path === "/api/" ? "/api" : path)}`);
  }
  return out;
}

function routesInContract(): Set<string> {
  const out = new Set<string>();
  for (const line of readFileSync(CONTRACT, "utf8").split("\n")) {
    const m = line.match(/^\|\s*`(GET|POST|PUT|PATCH|DELETE)\s+(\/api\/[^`\s]*)`/);   // table rows only, never prose or footnotes
    if (m) out.add(`${m[1]} ${norm(m[2]!)}`);
  }
  return out;
}

describe("API contract matches the route files", () => {
  const code = routesInCode();
  const doc = routesInContract();

  it("finds a realistic number of routes on both sides (the parsers work)", () => {
    expect(code.size).toBeGreaterThan(80);
    expect(doc.size).toBeGreaterThan(80);
  });
  it("every route in code is documented", () => {
    const missing = [...code].filter((r) => !doc.has(r)).sort();
    expect(missing, `routes with no contract row:\n${missing.join("\n")}`).toEqual([]);
  });
  it("every documented endpoint exists, unless it is on the intentional list", () => {
    const ghosts = [...doc].filter((r) => !code.has(r) && !INTENTIONALLY_ROUTELESS.has(r)).sort();
    expect(ghosts, `contract rows with no route:\n${ghosts.join("\n")}`).toEqual([]);
  });
  it("the intentional list is not stale: those rows are still documented and still have no route", () => {
    for (const r of INTENTIONALLY_ROUTELESS) {
      expect(doc.has(r), `${r} is on the allow-list but no longer in the contract`).toBe(true);
      expect(code.has(r), `${r} now HAS a route — remove it from the allow-list`).toBe(false);
    }
  });
  it("every intentionally route-less row carries a footnote marker in the contract", () => {
    const lines = readFileSync(CONTRACT, "utf8").split("\n");
    for (const r of INTENTIONALLY_ROUTELESS) {
      const [method, path] = r.split(" ") as [string, string];
      const row = lines.find((l) => /^\|\s*`/.test(l) && l.includes(`\`${method} `) && norm(l.match(/`[A-Z]+\s+(\/api\/[^`\s]*)`/)?.[1] ?? "") === path);
      expect(row, `${r} has no row`).toBeTruthy();
      expect(/\[\^[a-z-]+\]/.test(row!), `${r} has no footnote explaining why it has no route`).toBe(true);
    }
  });
});
