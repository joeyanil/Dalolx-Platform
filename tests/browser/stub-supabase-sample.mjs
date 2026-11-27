// Design-review stand-in for Supabase: like stub-supabase.mjs, but answers the catalogue queries with SAMPLE rows
// (the seven catalogue areas from the master spec, mixed statuses) so the public pages can be judged with content in them.
// Sample data for local review ONLY — never shipped to the real database, never shown on the live site.
import { createServer } from "node:http";
const port = Number(process.env.STUB_PORT ?? 54321);
const cats = [
  ["web-development", "Web Development", "Business websites, web apps, dashboards and custom platforms."],
  ["ai-integration", "AI Integration", "Adding AI to software you already run, with a person checking the results."],
  ["automation", "Automation", "Taking repeated manual work off your team's plate."],
  ["api-backend", "API & Backend Engineering", "The parts of your product people never see but always rely on."],
  ["database-design", "Database Design", "Data that stays tidy as the business grows."],
  ["cybersecurity", "Cybersecurity", "Security testing on systems you own or are authorised to test."],
  ["ui-ux", "UI/UX", "Interfaces that people find their way around without help."],
].map(([slug, name, description], i) => ({ id: `c${i}`, slug, name, description, sort_order: i }));
const statuses = ["available", "available", "company_capability", "available", "company_capability", "available", "coming_soon"];
const services = cats.map((c, i) => ({
  id: `s${i}`, category_id: c.id, name: c.name, slug: c.slug, description: c.description, status: statuses[i],
  service_categories: { name: c.name }, service_technologies: [],
}));
createServer((req, res) => {
  res.writeHead(200, { "content-type": "application/json", "access-control-allow-origin": "*", "access-control-allow-headers": "*" });
  if (req.method === "OPTIONS") return res.end("");
  const u = req.url ?? "";
  if (u.includes("/rest/v1/services")) return res.end(JSON.stringify(services));
  if (u.includes("/rest/v1/service_categories")) return res.end(JSON.stringify(cats));
  // SAMPLE_WORK=1 pretends one client-approved project exists, to review the navigation with "Work" present.
  if (process.env.SAMPLE_WORK && u.includes("/rest/v1/portfolio_projects")) {
    return res.end(JSON.stringify([{ id: "p1", title: "Sample project", slug: "sample-project", summary: "Sample summary for design review only.", description: null, updated_at: "2026-01-01T00:00:00Z", portfolio_media: [] }]));
  }
  res.end("[]");
}).listen(port, "127.0.0.1", () => console.log(`sample stub on ${port}`));
