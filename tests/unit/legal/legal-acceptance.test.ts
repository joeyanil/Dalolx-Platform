import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const state = { rows: [] as { key: string; version: number }[], error: null as unknown, publicNull: false };
vi.mock("@/server/supabase/public-client", () => ({
  createPublicSupabaseClient: () =>
    state.publicNull ? null : { from: () => ({ select: () => ({ in: () => ({ not: async () => ({ data: state.rows, error: state.error }) }) }) }) },
}));

import { ACCOUNT_LEGAL_KEYS, getPublishedAccountLegalDocs, getPendingLegalAcceptances, recordAccountAcceptances } from "@/server/legal/legal-acceptance";

beforeEach(() => { state.rows = []; state.error = null; state.publicNull = false; vi.spyOn(console, "error").mockImplementation(() => {}); });

describe("the account-level document list", () => {
  it("is exactly the list the database function uses (migration 0048 `required`)", () => {
    const sql = readFileSync("supabase/migrations/00000000000048_legal_acceptance.sql", "utf8");
    const m = sql.match(/with required\(k\) as \(values (.*?)\),\s*latest/s)![1]!;
    const dbKeys = [...m.matchAll(/'([a-z_]+)'/g)].map((x) => x[1]);
    expect(dbKeys).toEqual([...ACCOUNT_LEGAL_KEYS]);
  });
});

describe("getPublishedAccountLegalDocs (the sign-up checkbox)", () => {
  it("returns nothing while the documents are unpublished placeholders (sign-up must work)", async () => {
    expect(await getPublishedAccountLegalDocs()).toEqual([]);
  });
  it("returns the LATEST published version of each, with title and public slug", async () => {
    state.rows = [{ key: "terms_of_service", version: 2 }, { key: "terms_of_service", version: 4 }, { key: "privacy_policy", version: 2 }];
    const docs = await getPublishedAccountLegalDocs();
    expect(docs.map((d) => [d.documentKey, d.version])).toEqual([["terms_of_service", 4], ["privacy_policy", 2]]);
    expect(docs[0]!.title).toBeTruthy();
    expect(docs[0]!.slug).toBeTruthy();
  });
  it("lists only the documents that are published (Terms yes, Privacy not yet)", async () => {
    state.rows = [{ key: "terms_of_service", version: 2 }];
    expect((await getPublishedAccountLegalDocs()).map((d) => d.documentKey)).toEqual(["terms_of_service"]);
  });
  it("on a read error returns nothing but logs it (the dashboard gate is the net)", async () => {
    state.error = { message: "boom" };
    expect(await getPublishedAccountLegalDocs()).toEqual([]);
    expect(console.error).toHaveBeenCalled();
  });
  it("with no public client configured returns nothing instead of throwing", async () => {
    state.publicNull = true;
    expect(await getPublishedAccountLegalDocs()).toEqual([]);
  });
});

describe("getPendingLegalAcceptances", () => {
  it("maps database rows to titled, linkable documents and ignores unknown keys", async () => {
    const admin = { rpc: async () => ({ data: [{ document_key: "privacy_policy", document_version: 3 }, { document_key: "mystery", document_version: 1 }], error: null }) } as never;
    const out = await getPendingLegalAcceptances(admin, "u1");
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ documentKey: "privacy_policy", version: 3 });
  });
  it("returns nothing (and logs) if the lookup fails, rather than locking everyone out", async () => {
    const admin = { rpc: async () => ({ data: null, error: { message: "x" } }) } as never;
    expect(await getPendingLegalAcceptances(admin, "u1")).toEqual([]);
  });
});

describe("recordAccountAcceptances — the event is decided server-side", () => {
  const make = (priorCount: number, rpcImpl?: (name: string, args: Record<string, unknown>) => unknown) => {
    const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => (rpcImpl ? rpcImpl(name, args) : { data: true, error: null }));
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "eq", "is"]) chain[m] = () => chain;
    chain.then = (res: (v: unknown) => unknown) => Promise.resolve({ count: priorCount }).then(res);
    return { admin: { rpc, from: () => chain } as never, rpc };
  };
  const call = (rpc: ReturnType<typeof make>["rpc"], i = 0) => rpc.mock.calls[i]![1] as Record<string, unknown>;

  it("at registration the event is `signup`, with no project, and no history lookup is needed", async () => {
    const { admin, rpc } = make(0);
    const r = await recordAccountAcceptances(admin, "u1", [{ documentKey: "terms_of_service", version: 2 }], true);
    expect(r).toEqual({ recorded: 1, rejected: [] });
    expect(call(rpc)).toMatchObject({ p_user_id: "u1", p_document_key: "terms_of_service", p_document_version: 2, p_event: "signup", p_project_id: null });
  });
  it("an existing user's FIRST acceptance of a document is `first_acceptance`", async () => {
    const { admin, rpc } = make(0);
    await recordAccountAcceptances(admin, "u1", [{ documentKey: "privacy_policy", version: 1 }], false);
    expect(call(rpc).p_event).toBe("first_acceptance");
  });
  it("after an earlier acceptance it is `reacceptance`", async () => {
    const { admin, rpc } = make(1);
    await recordAccountAcceptances(admin, "u1", [{ documentKey: "terms_of_service", version: 4 }], false);
    expect(call(rpc).p_event).toBe("reacceptance");
  });
  it("refuses documents outside the account-level list without touching the database (no accepting a project doc as an account doc)", async () => {
    const { admin, rpc } = make(0);
    const r = await recordAccountAcceptances(admin, "u1", [{ documentKey: "payment_terms", version: 2 }], false);
    expect(r).toEqual({ recorded: 0, rejected: ["payment_terms"] });
    expect(rpc).not.toHaveBeenCalled();
  });
  it("a database refusal (unpublished / unknown version) is reported as rejected, not swallowed", async () => {
    const { admin } = make(0, () => ({ data: null, error: { message: "document terms_of_service version 9 is not published" } }));
    const r = await recordAccountAcceptances(admin, "u1", [{ documentKey: "terms_of_service", version: 9 }], false);
    expect(r).toEqual({ recorded: 0, rejected: ["terms_of_service"] });
  });
  it("a repeat that the database treats as a no-op is not counted as recorded", async () => {
    const { admin } = make(1, () => ({ data: false, error: null }));
    expect((await recordAccountAcceptances(admin, "u1", [{ documentKey: "terms_of_service", version: 2 }], false)).recorded).toBe(0);
  });
});
