import { beforeEach, describe, expect, it, vi } from "vitest";

// Records every filter applied so the tests can assert on the query the page really sends.
type Call = [string, ...unknown[]];
let calls: Call[];
let result: { data: unknown; error: unknown };

function builder(table: string) {
  const b: Record<string, unknown> = {};
  const rec = (name: string) => (...args: unknown[]) => { calls.push([`${table}.${name}`, ...args]); return b; };
  for (const m of ["select", "eq", "not", "order", "limit", "in"]) b[m] = rec(m);
  b.maybeSingle = async () => result;
  b.then = (res: (v: unknown) => unknown) => Promise.resolve(result).then(res);
  return b;
}

vi.mock("@/server/supabase/public-client", () => ({
  createPublicSupabaseClient: () => ({ from: (t: string) => builder(t) }),
}));

import { getPublishedContent, getServices, getTestimonials } from "@/server/public/content";

beforeEach(() => {
  calls = [];
  result = { data: [], error: null };
});

describe("public content queries", () => {
  it("testimonials require BOTH public visibility AND client consent (RLS only checks visibility)", async () => {
    await getTestimonials();
    expect(calls).toContainEqual(["testimonials.eq", "visibility", "public"]);
    expect(calls).toContainEqual(["testimonials.eq", "client_consent_given", true]);
  });

  it("services never filter on the non-existent 'active' status", async () => {
    await getServices();
    expect(calls.some((c) => c[0] === "services.eq" && c[1] === "status")).toBe(false);
  });

  it("maps nested joins and drops rows with an unknown status", async () => {
    result = {
      error: null,
      data: [
        { id: "a", name: "Web", slug: "web", description: null, status: "available", category_id: "c", service_categories: { name: "Eng" }, service_technologies: [{ technologies: { id: "t", name: "Next.js" } }] },
        { id: "b", name: "Odd", slug: "odd", description: null, status: "active", category_id: "c", service_categories: null, service_technologies: [] },
      ],
    };
    const out = await getServices();
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ slug: "web", categoryName: "Eng", technologies: [{ id: "t", name: "Next.js" }] });
  });

  it("returns [] (not a throw) when the database errors", async () => {
    result = { data: null, error: { message: "boom" } };
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await getServices()).toEqual([]);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it("legal content reads only PUBLISHED versions, newest first", async () => {
    await getPublishedContent("privacy_policy");
    expect(calls).toContainEqual(["site_content.not", "published_at", "is", null]);
    expect(calls).toContainEqual(["site_content.order", "version", { ascending: false }]);
  });
});
