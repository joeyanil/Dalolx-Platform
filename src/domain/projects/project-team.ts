/**
 * "Your project team" — what a client may know about the people assigned to their project: a name, a role, an optional job title.
 * `shapeProjectTeam` COPIES exactly those three fields into a fresh object, so nothing else the database might one day return
 * (email, phone, ids, permissions) can reach the page.
 */
export interface ProjectTeamMember { name: string; role: string; title: string | null }

export function shapeProjectTeam(rows: Array<Record<string, unknown>> | null | undefined): ProjectTeamMember[] {
  const out: ProjectTeamMember[] = [];
  for (const r of rows ?? []) {
    const name = typeof r.display_name === "string" ? r.display_name.trim() : "";
    if (!name) continue;
    const role = typeof r.role_label === "string" && r.role_label.trim() ? r.role_label.trim() : "Team member";
    const title = typeof r.job_title === "string" && r.job_title.trim() ? r.job_title.trim() : null;
    out.push({ name, role, title });
  }
  return out;
}
