import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";

// D-3.1: tasks are internal. RLS already gives clients no read access; this guard makes sure nobody wires a client-facing
// page, shared component or the public site to the table or to the task API in a later change.
function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir)) {
    const p = `${dir}/${e}`;
    if (statSync(p).isDirectory()) walk(p, out); else if (/\.(ts|tsx)$/.test(e)) out.push(p);
  }
  return out;
}

describe("tasks stay internal", () => {
  it("no client-dashboard, public or messaging file references project_tasks or the task API", () => {
    const roots = ["src/app/(client)", "src/app/(public)", "src/components/marketing", "src/components/messaging", "src/server/public"];
    const offenders: string[] = [];
    for (const root of roots) {
      for (const f of walk(root)) {
        const src = readFileSync(f, "utf8");
        if (/project_tasks|\/api\/tasks|TaskBoard|TaskControls|ProjectTasksCard/.test(src)) offenders.push(f);
      }
    }
    expect(offenders).toEqual([]);
  });
  it("only team pages, the task routes and the notification helper touch the table", () => {
    const allowed = new Set([
      "src/app/(team)/team/page.tsx",
      "src/app/(team)/team/tasks/page.tsx",
      "src/app/(team)/team/projects/[id]/page.tsx",
      "src/app/api/tasks/[id]/route.ts",
      "src/app/api/projects/[id]/tasks/route.ts",
      "src/server/notifications/domain-events.ts",
    ]);
    const offenders = walk("src").filter((f) => /["'`]project_tasks["'`]/.test(readFileSync(f, "utf8")) && !allowed.has(f));
    expect(offenders).toEqual([]);
  });
});
