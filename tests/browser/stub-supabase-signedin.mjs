// Design-review stand-in for Supabase with a PRETEND SIGNED-IN PERSON, so the client / team / owner screens can be seen
// as that person would see them. Like stub-supabase-sample.mjs (sample catalogue), plus:
//   /auth/v1/user answers with the pretend person; profiles / user_roles / organization_members / system_owners answer to match.
// Everything else answers "no rows" — which is exactly what a brand-new account sees. Local review only; no real data.
//   STUB_PERSONA=client|team|owner   STUB_VERIFIED=1|0   STUB_HAS_ORG=0|1
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
const port = Number(process.env.STUB_PORT ?? 54321);
const persona = process.env.STUB_PERSONA ?? "client";
const verified = (process.env.STUB_VERIFIED ?? "1") === "1";
const hasOrg = (process.env.STUB_HAS_ORG ?? "0") === "1";
const userId = "00000000-0000-4000-8000-000000000001";
const user = {
  id: userId, aud: "authenticated", role: "authenticated", email: `${persona}@example.com`,
  email_confirmed_at: verified ? "2026-11-02T10:00:00Z" : null, app_metadata: {}, user_metadata: { full_name: "Sample Person" }, created_at: "2026-11-02T09:00:00Z",
};
const roleKey = persona === "client" ? "client" : "developer";
const sample = existsSync(new URL("./sample-data.json", import.meta.url)) ? JSON.parse(readFileSync(new URL("./sample-data.json", import.meta.url), "utf8")) : {};

const cats = [
  ["web-development", "Web Development"], ["ai-integration", "AI Integration"], ["automation", "Automation"], ["api-backend", "API & Backend Engineering"],
  ["database-design", "Database Design"], ["cybersecurity", "Cybersecurity"], ["ui-ux", "UI/UX"],
].map(([slug, name], i) => ({ id: `c${i}`, slug, name, description: "", sort_order: i }));

function rowsFor(table) {
  if (table in sample) return sample[table];
  switch (table) {
    case "profiles": return [{ id: userId, full_name: "Sample Person", display_name: null }];
    case "user_roles": return [{ roles: { key: roleKey } }];
    case "organization_members": return hasOrg ? [{ organization_id: "org-1" }] : [];
    case "system_owners": return persona === "owner" ? [{ user_id: userId }] : [];
    case "service_categories": return cats;
    case "services": return cats.map((c, i) => ({ id: `s${i}`, category_id: c.id, name: c.name, slug: c.slug, description: "", status: "available", service_categories: { name: c.name }, service_technologies: [] }));
    default: return [];
  }
}
createServer((req, res) => {
  const u = new URL(req.url ?? "/", "http://x");
  const send = (code, body, extra = {}) => { res.writeHead(code, { "content-type": "application/json", "access-control-allow-origin": "*", "access-control-allow-headers": "*", ...extra }); res.end(JSON.stringify(body)); };
  if (req.method === "OPTIONS") return send(200, "");
  if (u.pathname === "/auth/v1/user") return send(200, user);
  const m = u.pathname.match(/^\/rest\/v1\/([a-z_]+)/);
  if (!m) return send(200, []);
  if (m[1] === "rpc") return send(200, []);
  const rows = rowsFor(m[1]);
  if (req.method === "HEAD") return send(200, "", { "content-range": `0-0/${rows.length}` });
  if (u.pathname.startsWith("/rest/v1/rpc/")) return send(200, []);
  if (req.method !== "GET") return send(201, rows[0] ?? {});
  if ((req.headers.accept ?? "").includes("vnd.pgrst.object")) return rows.length ? send(200, rows[0]) : send(406, { code: "PGRST116", message: "no rows", details: "", hint: "" });
  return send(200, rows, { "content-range": `0-${Math.max(rows.length - 1, 0)}/${rows.length}` });
}).listen(port, "127.0.0.1", () => console.log(`signed-in stub (${persona}) on ${port}`));
