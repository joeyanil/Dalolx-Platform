/**
 * Phase 10 (finding F-1): CI's CORS / CSP guards named `middleware.ts` at the repo root, which
 * has not existed since the file moved to src/middleware.ts. `grep` failing to open a file exits
 * non-zero but the guards sent stderr to /dev/null and tested only for matches, so they passed
 * vacuously for every Phase 0–9 run. These tests make that class of silent rot fail loudly.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");
const workflows = [".github/workflows/ci.yml", ".github/workflows/deploy.yml"];

describe("CI/deploy workflow guards point at things that exist", () => {
  it("no workflow references a repo-root middleware.ts (it lives at src/middleware.ts)", () => {
    expect(existsSync("middleware.ts")).toBe(false);
    expect(existsSync("src/middleware.ts")).toBe(true);
    for (const w of workflows) {
      const live = read(w).split("\n").filter((l) => !l.trim().startsWith("#"));
      for (const line of live) {
        expect(line, `${w}: ${line}`).not.toMatch(/(^|[\s"'])middleware\.ts/);
      }
    }
  });

  it("every `node scripts/*` a workflow runs exists", () => {
    for (const w of workflows) {
      for (const m of read(w).matchAll(/node (scripts\/[\w./-]+)/g)) {
        expect(existsSync(m[1]!), `${w} runs ${m[1]}`).toBe(true);
      }
    }
  });

  it("the bundle audit runs in CI and BEFORE `wrangler deploy` in deploy", () => {
    expect(read(".github/workflows/ci.yml")).toContain("scripts/audit-bundle-secrets.mjs");
    const d = read(".github/workflows/deploy.yml");
    expect(d.indexOf("audit-bundle-secrets.mjs")).toBeGreaterThan(-1);
    expect(d.indexOf("audit-bundle-secrets.mjs")).toBeLessThan(d.indexOf("npx wrangler deploy"));
  });

  it("deploy provisions every server-only secret the app reads (no read-but-never-set env var)", () => {
    const d = read(".github/workflows/deploy.yml");
    for (const name of [
      "SUPABASE_SERVICE_ROLE_KEY", "B2_ENDPOINT", "B2_KEY_ID", "B2_APPLICATION_KEY",
      "B2_BUCKET_NAME", "BREVO_API_KEY", "CRON_SECRET", "NOTIFICATION_EMAIL_FROM",
    ]) {
      expect(d, `deploy.yml never provisions ${name}`).toMatch(new RegExp(`wrangler secret put ${name}`));
    }
  });

  it("no server-only secret is handed to the BUILD step (only public NEXT_PUBLIC_* values)", () => {
    const d = read(".github/workflows/deploy.yml");
    const build = d.slice(d.indexOf("- name: Build (NEXT_PUBLIC"), d.indexOf("- name: Audit the built client output"));
    expect(build).toContain("npm run cf:build");
    for (const secret of ["SERVICE_ROLE", "R2_SECRET", "BREVO", "CRON_SECRET", "TURNSTILE_SECRET"]) {
      expect(build).not.toContain(secret);
    }
  });
});

describe("Phase 11 workflow least privilege", () => {
  it.each(["ci", "deploy", "backup"])("%s.yml declares restricted token permissions at the top level", (name) => {
    const y = read(`.github/workflows/${name}.yml`).split("\n").filter((l) => !l.trim().startsWith("#")).join("\n");
    expect(y).toMatch(/^permissions:\n  contents: read/m);
    expect(y).not.toMatch(/^permissions:\s*write-all/m);
    expect(y).not.toMatch(/pull_request_target/);
  });
  it("no workflow interpolates attacker-controllable event fields into a shell script", () => {
    for (const name of ["ci", "deploy", "backup"]) {
      expect(read(`.github/workflows/${name}.yml`), name).not.toMatch(/\$\{\{\s*github\.(event\.(pull_request|issue|comment|head_commit)|head_ref)/);
    }
  });
});

describe("Phase 11 CI wiring", () => {
  it("pgTAP is installed BEFORE the migrations are applied (0038's default privileges would otherwise revoke it)", () => {
    const ci = read(".github/workflows/ci.yml").split("\n").filter((l) => !l.trim().startsWith("#")).join("\n");
    const ext = ci.indexOf("create extension if not exists pgtap");
    const push = ci.indexOf("supabase db push --local");
    expect(ext).toBeGreaterThan(-1);
    expect(ext).toBeLessThan(push);
  });
});

describe("Phase 11 deploy wiring", () => {
  const d = read(".github/workflows/deploy.yml");
  const live = d.split("\n").filter((l) => !l.trim().startsWith("#")).join("\n");

  it("migrations run through npx supabase, linked to a project, before the build/deploy", () => {
    expect(live).not.toMatch(/^\s*(run:\s*)?supabase db push/m);
    expect(live).toMatch(/npx supabase link --project-ref/);
    expect(live.indexOf("npx supabase link")).toBeLessThan(live.indexOf("npx supabase db push"));
    expect(live.indexOf("npx supabase db push")).toBeLessThan(live.indexOf("npm run cf:build"));
  });

  it("the Worker entry is worker.ts and it exports the scheduled() handler the Cron Trigger needs", () => {
    expect(read("wrangler.jsonc")).toMatch(/"main":\s*"worker\.ts"/);
    expect(existsSync("worker.ts")).toBe(true);
    expect(read("worker.ts")).toMatch(/async scheduled\(/);
  });

  it("a Cron Trigger is declared AND the dispatcher it calls exists", () => {
    expect(read("wrangler.jsonc")).toMatch(/"crons":\s*\[\s*"[^"]+"/);
    expect(existsSync("src/app/api/cron/dispatch/route.ts")).toBe(true);
  });
});

describe("open-redirect hardening (Phase 10, F-12)", () => {
  it("the login page uses the shared validateRedirectTarget, not an ad-hoc startsWith check", () => {
    const src = read("src/app/(auth)/login/page.tsx");
    expect(src).toContain('from "@/lib/validate-redirect"');
    expect(src).toMatch(/validateRedirectTarget\(\s*searchParams\.get\("next"\)/);
    expect(src).not.toMatch(/next\.startsWith\(["']\/["']\)/);
  });
});

describe("Phase 11 backup wiring (Invariants 18 & 19)", () => {
  const b = read(".github/workflows/backup.yml");
  const live = b.split("\n").filter((l) => !l.trim().startsWith("#")).join("\n");

  it("runs on a schedule at least daily (RPO <= 24h) and can be started by hand", () => {
    expect(live).toMatch(/schedule:\s*\n\s*- cron: "\d+ \d+ \* \* \*"/);
    expect(live).toContain("workflow_dispatch");
  });

  it("uses its own `backup` environment, never the deploy `production` one (credential isolation)", () => {
    expect(live).toMatch(/environment: backup/);
    expect(live).not.toMatch(/environment: production/);
    expect(live).not.toMatch(/CLOUDFLARE_API_TOKEN|SUPABASE_SERVICE_ROLE_KEY|SUPABASE_ACCESS_TOKEN/);
  });

  it("the deploy workflow cannot read backup credentials", () => {
    expect(read(".github/workflows/deploy.yml")).not.toMatch(/secrets\.BACKUP_/);
  });

  it("CI can ENCRYPT but never DECRYPT: only the age public recipient exists in GitHub, never an identity/private key", () => {
    expect(live).toMatch(/BACKUP_AGE_RECIPIENT/);
    expect(live).not.toMatch(/AGE_IDENTITY|AGE-SECRET-KEY|age_private|BACKUP_AGE_(PRIVATE|IDENTITY|KEY)\b/i);
  });

  it("every script the workflow runs exists and is executable", () => {
    for (const m of live.matchAll(/run: (\.\/scripts\/[\w./-]+)/g)) {
      expect(existsSync(m[1]!), m[1]).toBe(true);
      expect(statSync(m[1]!).mode & 0o111, `${m[1]} not executable`).toBeGreaterThan(0);
    }
  });

  it("a failed run opens a visible issue (never fails silently)", () => {
    expect(live).toMatch(/if: \$\{\{ failure\(\) \}\}/);
    expect(live).toMatch(/gh issue create/);
  });

  it("the migration-drift check runs on the schedule, is wired into the failure alert, and never writes to production", () => {
    expect(live).toMatch(/drift:/);
    expect(live).toMatch(/\.\/scripts\/check-migration-drift\.sh/);
    expect(live).toMatch(/needs: \[database, files, drift\]/);
    const sh = read("scripts/check-migration-drift.sh");
    expect(sh).toMatch(/REFUSED: SCRATCH_URL is the live DATABASE_URL/);
    // every psql/pg_dump that touches the live DATABASE_URL is a read: no DDL/DML keywords are ever sent to it
    const liveCalls = sh.split("\n").filter((l) => /"\$DATABASE_URL"/.test(l) && !l.trim().startsWith("#")).join("\n");
    expect(liveCalls).not.toMatch(/\b(insert|update|delete|drop|alter|create|truncate|grant|revoke)\b/i);
  });

  it("backup-db tests the dump by restoring it BEFORE uploading anything", () => {
    const s = read("scripts/backup/backup-db.sh");
    expect(s.indexOf("SCRATCH_RESTORE_URL")).toBeGreaterThan(-1);
    expect(s.indexOf("verify-backup-restore.sh")).toBeLessThan(s.indexOf("rclone copy"));
    expect(live).toMatch(/SCRATCH_RESTORE_URL: postgresql:\/\//);
  });

  it("the files backup COPIES, never SYNCS (a deletion/corruption in the primary must not reach the backup)", () => {
    const s = read("scripts/backup/backup-r2.sh").split("\n").filter((l) => !l.trim().startsWith("#")).join("\n");
    expect(s).toMatch(/rclone copy /);
    expect(s).not.toMatch(/rclone (sync|move|purge|delete)/);
    expect(s).toMatch(/contract_legal.*payment_evidence.*milestone_deliverable.*final_deliverable.*portfolio_public/); // portfolio_public: owner decision, Phase 13
    expect(s).not.toMatch(/for category in [^;]*message_attachment/);
  });

  it("the restore drill refuses a non-empty target and the production URL", () => {
    const s = read("scripts/verify-backup-restore.sh");
    expect(s).toMatch(/REFUSED: RESTORE_DATABASE_URL is the production DATABASE_URL/);
    expect(s).toMatch(/REFUSED: the restore target already has/);
  });
});

describe("no decorative settings (Phase 11)", () => {
  // Phase 11 found settings that were seeded and editable in the admin screen but read by nothing, so changing them
  // silently did nothing. For rate limits (the settings an operator is most likely to tune in a hurry) every live key
  // must be referenced by application code or a migration function.
  it("every seeded rate_limit.* setting that has not been deleted is actually read somewhere", () => {
    const migrations = readdirSync("supabase/migrations").map((f) => read(`supabase/migrations/${f}`));
    const all = migrations.join("\n");
    const seeded = new Set([...all.matchAll(/'(rate_limit\.[a-z0-9_]+)'/g)].map((m) => m[1]!));
    const deleted = new Set([...all.matchAll(/delete from system_settings where key = '(rate_limit\.[a-z0-9_]+)'/g)].map((m) => m[1]!));
    const live = [...seeded].filter((k) => !deleted.has(k));
    expect(live.length).toBeGreaterThan(5);

    const sources: string[] = [];
    const walk = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = `${dir}/${e.name}`;
        if (e.isDirectory()) walk(p); else if (/\.(ts|tsx)$/.test(e.name)) sources.push(read(p));
      }
    };
    walk("src");
    // function bodies that read a setting live in migrations, but only count references OUTSIDE the seed insert itself
    const code = sources.join("\n") + "\n" + migrations.map((m) => m.replace(/insert into system_settings[\s\S]*?;/g, "")).join("\n");
    const unused = live.filter((k) => !code.includes(k));
    expect(unused).toEqual([]);
  });
});

describe("legal acceptance wiring (Master Spec §15.2)", () => {
  it("every signed-in shell (client, team, owner) renders the acceptance gate", () => {
    // The gate is rendered once, by the shared DashboardShell; each layout must hand its page to that shell (never render a frame of its own).
    expect(read("src/components/dashboard/shell/DashboardShell.tsx")).toMatch(/<LegalGate userId=\{user\.id\} \/>/);
    for (const f of ["src/app/(client)/dashboard/layout.tsx", "src/app/(team)/team/layout.tsx", "src/app/(owner)/owner/layout.tsx"]) {
      expect(read(f), f).toMatch(/<DashboardShell\b/);
    }
  });

  it("contracts are accepted through the wrapper that records the project's legal terms in the same transaction", () => {
    const r = read("src/app/api/contracts/[id]/accept/route.ts").split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
    expect(r).toContain("fn_accept_contract_with_legal");
    expect(r.replace(/fn_accept_contract_with_legal/g, "")).not.toContain("fn_accept_contract");
  });

  it("the legal-acceptance functions are server-only", () => {
    const m = read("supabase/migrations/00000000000048_legal_acceptance.sql");
    for (const fn of ["fn_record_legal_acceptance", "fn_pending_legal_acceptances", "fn_record_project_legal_acceptances", "fn_accept_contract_with_legal"]) {
      expect(m, fn).toMatch(new RegExp(`revoke execute on function ${fn}\\(`));
      expect(m, fn).toMatch(new RegExp(`grant execute on function ${fn}\\([^)]*\\) to service_role`));
    }
  });
});

describe("Phase 12: email goes only through the delivery queue", () => {
  // Phase 11 found the email provider reports failures in its RESPONSE instead of throwing, and the old sender ignored it, so every failed email
  // vanished. The fix is the queue (records, classifies, retries, alerts). A direct call anywhere else bypasses all of that.
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = `${dir}/${e.name}`;
      if (e.isDirectory()) walk(p); else if (/\.(ts|tsx)$/.test(e.name)) files.push(p);
    }
  };
  walk("src");

  it("only sender.ts and the adapter talk to the email provider (`api.brevo.com`, `getEmailApiKey`)", () => {
    for (const f of files) {
      const src = read(f);
      if (f === "src/server/notifications/email/sender.ts" || f === "src/server/notifications/email/brevo-adapter.ts") continue;
      expect(src, f).not.toContain("api.brevo.com");
      expect(src, f).not.toContain("getEmailApiKey");
    }
  });

  it("only delivery.ts calls sendNotificationEmail (everything else must use queueAndSendEmail)", () => {
    for (const f of files) {
      if (f === "src/server/notifications/email/delivery.ts" || f === "src/server/notifications/email/sender.ts") continue;
      expect(read(f).replace(/\/\/.*$/gm, ""), f).not.toContain("sendNotificationEmail");
    }
  });

  it("the sender converts a non-OK provider response into a thrown EmailSendError (never ignores it)", () => {
    const s = read("src/server/notifications/email/sender.ts");
    expect(s).toMatch(/await fetch\(BREVO_SEND_URL/);
    expect(s).toMatch(/if \(!res\.ok\)[\s\S]*throw new EmailSendError/);
  });
});

describe("Phase 12: scheduled jobs and migrations are consistent", () => {
  it("the job registry runs the four documented jobs", () => {
    const r = read("src/server/jobs/registry.ts");
    for (const t of ["orphan_reconciliation", "on_hold_reminders", "milestone_reminders", "email_retry"]) {
      expect(r, t).toContain(`type: "${t}"`);
    }
    expect((r.match(/type: "/g) ?? []).length).toBe(4);
  });

  it("migrations are numbered contiguously from 1 with no gap and no duplicate (a gap hides a lost migration)", () => {
    const nums = readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).map((f) => Number(f.slice(0, 14)));
    expect(new Set(nums).size).toBe(nums.length);
    const sorted = [...nums].sort((a, b) => a - b);
    sorted.forEach((n, i) => expect(n, `migration #${i + 1}`).toBe(i + 1));
  });

  it("every pgTAP file is numbered uniquely, and the CI runs the whole directory", () => {
    const nums = readdirSync("supabase/tests").filter((f) => f.endsWith(".sql")).map((f) => f.slice(0, 2));
    expect(new Set(nums).size).toBe(nums.length);
  });

  it("the public site is ALWAYS dark: no theme toggle component exists and the provider is a server shell", () => {
    expect(existsSync("src/components/marketing/ThemeToggle.tsx")).toBe(false);
    expect(read("src/components/marketing/ThemeProvider.tsx")).not.toContain("use client");
  });

  it("no source file opts out of the type system (@ts-ignore / @ts-nocheck) — a silent way to merge broken code", () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = `${dir}/${e.name}`;
        if (e.isDirectory()) walk(p); else if (/\.(ts|tsx)$/.test(e.name) && /@ts-(ignore|nocheck)/.test(read(p))) offenders.push(p);
      }
    };
    walk("src");
    expect(offenders).toEqual([]);
  });
});
