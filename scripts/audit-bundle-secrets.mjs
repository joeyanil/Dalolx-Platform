#!/usr/bin/env node
/**
 * Phase 10 DoD: "no service-role credential found in any client-shipped bundle
 * (grep the built output, not just the source)."  Invariant 19 / CI row 19.
 *
 * Run AFTER `next build`:   node scripts/audit-bundle-secrets.mjs
 *
 * What counts as "client-shipped": anything a visitor's browser can receive.
 *   - .next/static/**            JS/CSS chunks, served at /_next/static
 *   - public/**                  served verbatim
 *   - .open-next/assets/**       the Cloudflare-deployed copy of the above (after cf:build)
 *   - .next/server/app/**\/*.html, *.rsc, *.meta   prerendered pages + RSC payloads
 *     (static HTML/RSC are served to visitors; server *code* chunks are not, so they
 *      are intentionally not scanned for names — they legitimately reference secrets)
 *
 * Three independent checks, because each alone has a blind spot:
 *   1. CANARY — if the build ran with known server-secret values in the environment,
 *      none of those exact values may appear anywhere client-shipped. Exact-match is the
 *      strongest test: it cannot be fooled by an unfamiliar key format.
 *   2. PATTERN — secret-shaped strings regardless of env: a JWT whose payload role is
 *      service_role, sb_secret_ keys, Brevo xkeysib- keys, AWS-style AKIA ids, PEM private keys.
 *   3. NAME — server-only env var *names* must not be referenced in client code
 *      (a bundler inlining `process.env.X` would show the name next to the value).
 *
 * POSITIVE CONTROL: the build must contain the (public, by design) NEXT_PUBLIC_ canary.
 * If it does not, the scan is looking at the wrong output and a "clean" result is
 * meaningless, so the script fails instead of passing.
 */
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join, relative, extname } from "node:path";

const ROOT = process.cwd();

/** Server-only secrets. Values are read from the env the BUILD ran with. */
const SECRET_ENV_NAMES = [
  "SUPABASE_SERVICE_ROLE_KEY",
  "B2_APPLICATION_KEY",
  "B2_KEY_ID",
  "BREVO_API_KEY",
  "TURNSTILE_SECRET_KEY",
  "CRON_SECRET",
];

/** Public-by-design value used only as the scan's positive control. */
const POSITIVE_CONTROL_ENV = "NEXT_PUBLIC_SUPABASE_ANON_KEY";

const SCAN_ROOTS = [
  { dir: ".next/static", exts: null },
  { dir: "public", exts: null },
  { dir: ".open-next/assets", exts: null }, // what actually ships to Cloudflare (present after cf:build)
  { dir: ".next/server/app", exts: new Set([".html", ".rsc", ".meta", ".json", ".txt", ".xml"]) },
];

function* walk(dir) {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const s = statSync(p);
    if (s.isDirectory()) yield* walk(p);
    else yield p;
  }
}

const files = [];
for (const { dir, exts } of SCAN_ROOTS) {
  for (const f of walk(join(ROOT, dir))) {
    if (exts && !exts.has(extname(f))) continue;
    if (/\.(png|jpe?g|webp|ico|woff2?|ttf|otf|mp4|gif)$/i.test(f)) continue; // binary assets
    files.push(f);
  }
}

if (!files.some((f) => relative(ROOT, f).startsWith(".next/static"))) {
  console.error("FAIL: .next/static not found — run `next build` first. Refusing to report a clean result on nothing.");
  process.exit(2);
}

const findings = [];
const add = (kind, file, detail) => findings.push({ kind, file: relative(ROOT, file), detail });

// ---- 2. PATTERN helpers ----------------------------------------------------
const JWT_RE = /eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g;
function jwtRole(token) {
  try {
    const payload = token.split(".")[1];
    const json = Buffer.from(payload.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
    return JSON.parse(json).role;
  } catch {
    return undefined;
  }
}
const PATTERNS = [
  { kind: "pattern:sb_secret", re: /sb_secret_[A-Za-z0-9_-]{16,}/g },
  { kind: "pattern:brevo", re: /\bxkeysib-[A-Za-z0-9]{32,}(?:-[A-Za-z0-9]{8,})?\b/g },
  { kind: "pattern:aws-key-id", re: /\bAKIA[0-9A-Z]{16}\b/g },
  { kind: "pattern:pem-private-key", re: /-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----/g },
];

// ---- run -------------------------------------------------------------------
const canaries = SECRET_ENV_NAMES.map((n) => [n, process.env[n]]).filter(([, v]) => v && v.length >= 8);
const control = process.env[POSITIVE_CONTROL_ENV];
let controlHit = false;

for (const f of files) {
  const text = readFileSync(f, "utf8");

  // 1. canary (exact values the build actually had)
  for (const [name, value] of canaries) {
    if (text.includes(value)) add("canary", f, `value of ${name} present`);
  }
  if (control && text.includes(control)) controlHit = true;

  // 2. pattern
  for (const m of text.matchAll(JWT_RE)) {
    if (jwtRole(m[0]) === "service_role") add("pattern:jwt-service_role", f, `${m[0].slice(0, 12)}…`);
  }
  for (const { kind, re } of PATTERNS) {
    for (const m of text.matchAll(re)) add(kind, f, `${m[0].slice(0, 10)}…`);
  }

  // 3. name
  for (const name of SECRET_ENV_NAMES) {
    if (text.includes(name)) add("name", f, `references server-only env var ${name}`);
  }
}

if (canaries.length === 0) {
  console.warn(
    "NOTE: no server-secret values were present in the environment, so check 1 (canary) did not run. " +
      "Re-run the build with canary values (see tests/security/README or the CI step) for the strongest guarantee.",
  );
}
if (control && !controlHit) {
  console.error(`FAIL (positive control): the public ${POSITIVE_CONTROL_ENV} value was not found anywhere scanned — the audit is not looking at the real build output.`);
  process.exit(2);
}

console.log(`Scanned ${files.length} client-shipped files.  canaries=${canaries.length}  positiveControl=${control ? (controlHit ? "found" : "MISSING") : "n/a"}`);
if (findings.length) {
  console.error(`\nFAIL: ${findings.length} finding(s)`);
  for (const f of findings.slice(0, 50)) console.error(`  [${f.kind}] ${f.file}  ${f.detail}`);
  process.exit(1);
}
console.log("PASS: no server-only secret, service-role credential, or secret-shaped string in any client-shipped file.");
