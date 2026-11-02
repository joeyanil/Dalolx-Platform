import { describe, expect, it, vi } from "vitest";
import { listDirectMessageTargets, shapeDirectMessageTargets } from "@/server/messaging/direct-targets";

const U1 = "11111111-1111-1111-1111-111111111111";
const U2 = "22222222-2222-2222-2222-222222222222";

describe("shapeDirectMessageTargets", () => {
  it("maps rows, sorts by name and keeps the shared projects", () => {
    const out = shapeDirectMessageTargets([
      { user_id: U2, name: "Zoe", role_label: "Engineer", projects: ["Site", "Store"] },
      { user_id: U1, name: "Amy", role_label: "Client", projects: ["Site"] },
    ]);
    expect(out.map((t) => t.name)).toEqual(["Amy", "Zoe"]);
    expect(out[1]).toEqual({ userId: U2, name: "Zoe", roleLabel: "Engineer", projects: ["Site", "Store"] });
  });
  it("shows one entry per person even if the database repeats a row", () => {
    expect(shapeDirectMessageTargets([{ user_id: U1, name: "Amy" }, { user_id: U1, name: "Amy" }])).toHaveLength(1);
  });
  it("drops malformed rows and tolerates missing fields and null", () => {
    expect(shapeDirectMessageTargets(null)).toEqual([]);
    expect(shapeDirectMessageTargets([{ name: "No id" }, { user_id: 5 }])).toEqual([]);
    expect(shapeDirectMessageTargets([{ user_id: U1, name: "  ", projects: [1, "Site", null] }])[0]).toEqual({ userId: U1, name: "Unnamed", roleLabel: "", projects: ["Site"] });
  });
});

describe("listDirectMessageTargets", () => {
  it("asks the database for THIS user's list only, with no other input", async () => {
    const rpc = vi.fn(async () => ({ data: [{ user_id: U2, name: "Zoe", role_label: "Engineer", projects: ["Site"] }], error: null }));
    const out = await listDirectMessageTargets({ rpc } as never, U1);
    expect(rpc).toHaveBeenCalledWith("fn_list_direct_message_targets", { p_actor: U1 });
    expect(out).toHaveLength(1);
  });
  it("a database failure is a generic error that does not leak the database message", async () => {
    const rpc = vi.fn(async () => ({ data: null, error: { message: 'relation "secret" does not exist' } }));
    await expect(listDirectMessageTargets({ rpc } as never, U1)).rejects.toThrow("Could not load who you can message.");
  });
});
