import { describe, expect, it, vi } from "vitest";
import { loadClientTimeline, loadProjectTeam } from "@/server/projects/timeline";

const P = "11111111-1111-1111-1111-111111111111";
const U = "22222222-2222-2222-2222-222222222222";

describe("timeline loaders", () => {
  it("the client timeline is requested for THIS user and project, and built for the client audience", async () => {
    const rpc = vi.fn(async () => ({ data: [{ to_status: "submitted", created_at: "2026-10-01T00:00:00Z" }], error: null }));
    const out = await loadClientTimeline({ rpc } as never, U, P, []);
    expect(rpc).toHaveBeenCalledWith("fn_project_timeline", { p_actor: U, p_project_id: P });
    expect(out).toEqual([expect.objectContaining({ label: "Request received", by: "Dalolx team" })]);
  });
  it("the team card is requested for THIS user and project and shaped to name/role/title", async () => {
    const rpc = vi.fn(async () => ({ data: [{ display_name: "Lena", role_label: "Engineer", job_title: null, email: "x@y" }], error: null }));
    const out = await loadProjectTeam({ rpc } as never, U, P);
    expect(rpc).toHaveBeenCalledWith("fn_project_team", { p_actor: U, p_project_id: P });
    expect(out).toEqual([{ name: "Lena", role: "Engineer", title: null }]);
  });
  it("a database refusal becomes a generic error that does not leak the database message", async () => {
    const rpc = vi.fn(async () => ({ data: null, error: { message: "you do not have access to this project" } }));
    await expect(loadClientTimeline({ rpc } as never, U, P, [])).rejects.toThrow("Could not load the project timeline.");
    await expect(loadProjectTeam({ rpc } as never, U, P)).rejects.toThrow("Could not load the project team.");
  });
});
