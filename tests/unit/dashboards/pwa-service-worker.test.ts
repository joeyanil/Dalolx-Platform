import { describe, it, expect, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";

// Runs the REAL public/sw.js against fake service-worker globals so the
// caching rules in 09 §5 are verified, not just documented.
const SRC = fs.readFileSync(path.resolve(__dirname, "../../../public/sw.js"), "utf8");

type Listener = (event: unknown) => void;
function boot(networkImpl: (url: string) => Promise<Response>) {
  const listeners: Record<string, Listener> = {};
  const store = new Map<string, Map<string, Response>>();
  const caches = {
    open: async (name: string) => {
      if (!store.has(name)) store.set(name, new Map());
      const m = store.get(name)!;
      return {
        match: async (req: { url: string }) => m.get(req.url)?.clone(),
        put: async (req: { url: string }, res: Response) => { m.set(req.url, res); },
      };
    },
    keys: async () => [...store.keys()],
    delete: async (n: string) => store.delete(n),
  };
  const fetchFn = vi.fn((req: { url: string }) => networkImpl(req.url));
  const self = {
    location: { origin: "https://app.dalolx.test" },
    addEventListener: (t: string, l: Listener) => { listeners[t] = l; },
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn(async () => {}) },
  };
  new Function("self", "caches", "fetch", "Response", "URL", SRC)(self, caches, fetchFn, Response, URL);

  async function request(init: { url: string; method?: string; mode?: string }) {
    let responded: Promise<Response> | undefined;
    listeners.fetch!({
      request: { method: "GET", mode: "cors", ...init },
      respondWith: (p: Promise<Response>) => { responded = p; },
    });
    return responded ? await responded : undefined; // undefined = SW passed the request through
  }
  return { listeners, store, fetchFn, self, request };
}
const ORIGIN = "https://app.dalolx.test";
// A same-origin browser fetch yields type "basic"; Node's `new Response()` is
// "default", so tag it — otherwise the worker (correctly) refuses to cache it.
const tagged = (body: string, status = 200, type: ResponseType = "basic") => {
  const r = new Response(body, { status });
  Object.defineProperty(r, "type", { value: type });
  return r;
};
const ok = (body = "x") => Promise.resolve(tagged(body));

describe("service worker — what it must never cache (09 §5 hard rule)", () => {
  it.each([
    "/api/projects", "/api/payments/verify", "/dashboard", "/dashboard/payments", "/team/projects/abc",
    "/owner/financial", "/dashboard/projects/p1?_rsc=abc123", "/api/financial/export",
  ])("passes %s straight through to the network and stores nothing", async (p) => {
    const sw = boot(() => ok("SENSITIVE"));
    const res = await sw.request({ url: ORIGIN + p });
    expect(res).toBeUndefined();          // SW didn't intercept at all
    expect(sw.fetchFn).not.toHaveBeenCalled();
    expect(sw.store.size).toBe(0);
  });

  it("never intercepts non-GET requests (mutations)", async () => {
    const sw = boot(() => ok());
    expect(await sw.request({ url: ORIGIN + "/_next/static/a.js", method: "POST" })).toBeUndefined();
    expect(await sw.request({ url: ORIGIN + "/api/x", method: "DELETE" })).toBeUndefined();
  });

  it("never intercepts cross-origin requests", async () => {
    const sw = boot(() => ok());
    expect(await sw.request({ url: "https://evil.example/_next/static/a.js" })).toBeUndefined();
    expect(await sw.request({ url: "https://xyz.supabase.co/rest/v1/payments" })).toBeUndefined();
  });

  it("does not cache a page navigation's HTML even on a successful load", async () => {
    const sw = boot(() => ok("<html>private dashboard</html>"));
    const res = await sw.request({ url: ORIGIN + "/dashboard", mode: "navigate" });
    expect(await res!.text()).toContain("private dashboard");
    expect(sw.store.size).toBe(0);
  });
});

describe("service worker — static assets", () => {
  it("caches /_next/static and /icons cache-first", async () => {
    const sw = boot(() => ok("chunk"));
    const url = ORIGIN + "/_next/static/chunks/main-abc.js";
    expect(await (await sw.request({ url }))!.text()).toBe("chunk");
    expect(sw.fetchFn).toHaveBeenCalledTimes(1);
    expect(await (await sw.request({ url }))!.text()).toBe("chunk");
    expect(sw.fetchFn).toHaveBeenCalledTimes(1); // second hit served from cache
    await sw.request({ url: ORIGIN + "/icons/icon-192.png" });
    expect(sw.fetchFn).toHaveBeenCalledTimes(2);
  });
  it("does not cache failed or non-200 asset responses", async () => {
    const sw = boot(() => Promise.resolve(tagged("nope", 404)));
    const url = ORIGIN + "/_next/static/missing.js";
    await sw.request({ url });
    await sw.request({ url });
    expect(sw.fetchFn).toHaveBeenCalledTimes(2);
  });
});

describe("service worker — static assets (edge cases)", () => {
  it("does not cache opaque / cross-origin-typed responses even from a static path", async () => {
    const sw = boot(() => Promise.resolve(tagged("x", 200, "opaque")));
    const url = ORIGIN + "/_next/static/odd.js";
    await sw.request({ url });
    await sw.request({ url });
    expect(sw.fetchFn).toHaveBeenCalledTimes(2);
  });
});

describe("service worker — offline", () => {
  it("shows a clear offline page (503, no-store) when a navigation's network fails", async () => {
    const sw = boot(() => Promise.reject(new TypeError("Failed to fetch")));
    const res = await sw.request({ url: ORIGIN + "/dashboard/payments", mode: "navigate" });
    expect(res!.status).toBe(503);
    expect(res!.headers.get("Cache-Control")).toBe("no-store");
    const html = await res!.text();
    expect(html).toContain("You're offline");
    expect(html).not.toMatch(/<script/i);
  });
  it("does not replace a real HTTP error page with the offline page", async () => {
    const sw = boot(() => Promise.resolve(tagged("boom", 500)));
    const res = await sw.request({ url: ORIGIN + "/dashboard", mode: "navigate" });
    expect(res!.status).toBe(500);
  });
});

describe("service worker — lifecycle", () => {
  it("does NOT skipWaiting on install (updates wait for the user)", () => {
    const sw = boot(() => ok());
    sw.listeners.install!({});
    expect(sw.self.skipWaiting).not.toHaveBeenCalled();
  });
  it("skips waiting only when the app sends SKIP_WAITING", () => {
    const sw = boot(() => ok());
    sw.listeners.message!({ data: { type: "something-else" } });
    sw.listeners.message!({ data: null });
    expect(sw.self.skipWaiting).not.toHaveBeenCalled();
    sw.listeners.message!({ data: { type: "SKIP_WAITING" } });
    expect(sw.self.skipWaiting).toHaveBeenCalledOnce();
  });
  it("on activate, deletes old dalolx caches, keeps the current one, leaves other origins' caches alone", async () => {
    const sw = boot(() => ok());
    await (await import("vitest")).vi.waitFor(() => {});
    sw.store.set("dalolx-static-v0", new Map());
    sw.store.set("dalolx-static-v1", new Map());
    sw.store.set("someone-elses-cache", new Map());
    let done: Promise<unknown> | undefined;
    sw.listeners.activate!({ waitUntil: (p: Promise<unknown>) => { done = p; } });
    await done;
    expect([...sw.store.keys()].sort()).toEqual(["dalolx-static-v1", "someone-elses-cache"]);
    expect(sw.self.clients.claim).toHaveBeenCalled();
  });
});

describe("manifest + icons", () => {
  it("declares a valid installable manifest whose icons exist on disk", async () => {
    const { default: manifest } = await import("@/app/manifest");
    const m = manifest();
    expect(m.display).toBe("standalone");
    expect(m.start_url).toBe("/dashboard");
    expect(m.name && m.short_name).toBeTruthy();
    const sizes = (m.icons ?? []).map((i) => i.sizes);
    expect(sizes).toContain("192x192");
    expect(sizes).toContain("512x512");
    expect((m.icons ?? []).some((i) => i.purpose === "maskable")).toBe(true);
    for (const icon of m.icons ?? []) {
      expect(fs.existsSync(path.resolve(__dirname, "../../../public", icon.src.replace(/^\//, ""))), icon.src).toBe(true);
    }
  });
  it("the CSP already permits the worker and manifest we serve (same-origin)", () => {
    const mw = fs.readFileSync(path.resolve(__dirname, "../../../src/middleware.ts"), "utf8");
    expect(mw).toContain("worker-src 'self'");
    expect(mw).toContain("manifest-src 'self'");
  });
  it("the middleware matcher does not put /sw.js behind the login redirect", () => {
    const mw = fs.readFileSync(path.resolve(__dirname, "../../../src/middleware.ts"), "utf8");
    const protectedList = /const PROTECTED = \[(.*?)\]/.exec(mw)![1]!;
    expect(protectedList).not.toMatch(/sw\.js|manifest|icons/);
  });
});
