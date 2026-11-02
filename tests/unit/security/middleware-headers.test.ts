import { afterEach, describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "../../../src/middleware";

// NOTE: These tests verify the security header logic only — the Supabase
// session-refresh path (the real supabase.auth.getUser() call) degrades
// gracefully when NEXT_PUBLIC_SUPABASE_URL is not set, falling through to
// the "no session" branch, which is exactly what we want to exercise here.

const directive = (csp: string, name: string) => csp.split("; ").find((d) => d.startsWith(`${name} `)) ?? "";

describe("middleware — security headers", () => {
  it("applies the required baseline headers on a public path", async () => {
    const req = new NextRequest("https://dalolx.example/services");
    const res = await middleware(req);

    expect(res.headers.get("Strict-Transport-Security")).toContain("max-age=");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(res.headers.get("Permissions-Policy")).toContain("camera=()");
    expect(res.headers.get("X-Frame-Options")).toBe("SAMEORIGIN");
    expect(res.headers.get("Cross-Origin-Opener-Policy")).toBe("same-origin");

    const csp = res.headers.get("Content-Security-Policy") ?? "";
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'self'");
    expect(csp).not.toMatch(/script-src[^;]*\*/);
    // Founder decision (Phase 10): inline SCRIPTS are allowed on public marketing pages only —
    // inline styles, eval and wildcards are still refused there. See the dedicated block below.
    expect(directive(csp, "style-src")).not.toContain("unsafe-inline");
    expect(csp).not.toContain("unsafe-eval");
  });

  it("forces no-store on every /api path EXCEPT GET /api/public-media/* (case-study images, route sets its own cache header)", async () => {
    const api = await middleware(new NextRequest("https://dalolx.example/api/projects"));
    expect(api.headers.get("Cache-Control")).toBe("private, no-store");
    const media = await middleware(new NextRequest("https://dalolx.example/api/public-media/7b0f2a3e-0000-4000-8000-000000000001"));
    expect(media.headers.get("Cache-Control")).not.toBe("private, no-store");
    expect(media.headers.get("X-Content-Type-Options")).toBe("nosniff");
    const other = await middleware(new NextRequest("https://dalolx.example/api/public-mediax/1"));
    expect(other.headers.get("Cache-Control")).toBe("private, no-store");
    const write = await middleware(new NextRequest("https://dalolx.example/api/public-media/1", { method: "POST" }));
    expect(write.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("tightens frame-ancestors and forces no-store on a protected path", async () => {
    const req = new NextRequest("https://dalolx.example/dashboard/projects");
    const res = await middleware(req);

    expect(res.headers.get("X-Frame-Options")).toBe("DENY");
    expect(res.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("never emits unsafe-inline or a wildcard CORS header on a private route", async () => {
    const req = new NextRequest("https://dalolx.example/team/payments");
    const res = await middleware(req);

    expect(res.headers.get("Content-Security-Policy")).not.toContain("'unsafe-inline'");
    expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("generates a distinct nonce per request (strict routes)", async () => {
    const res1 = await middleware(new NextRequest("https://dalolx.example/login"));
    const res2 = await middleware(new NextRequest("https://dalolx.example/login"));

    const nonce1 = res1.headers.get("x-nonce");
    const nonce2 = res2.headers.get("x-nonce");
    expect(nonce1).toBeTruthy();
    expect(nonce1).not.toBe(nonce2);
  });

  it("redirects an unauthenticated request away from a protected path", async () => {
    const req = new NextRequest("https://dalolx.example/dashboard/projects");
    const res = await middleware(req);
    // No Supabase env vars → degrades to "no session" → redirect
    expect(res.status).toBe(307);
    const location = res.headers.get("location");
    expect(location).toContain("/login");
    // The redirect response itself still carries the security headers
    expect(res.headers.get("Content-Security-Policy")).toBeTruthy();
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("does not redirect a public path with no session", async () => {
    const req = new NextRequest("https://dalolx.example/services");
    const res = await middleware(req);
    expect(res.status).not.toBe(307);
  });

  it("forces no-store on an API path even though it isn't in PROTECTED, and never redirects it", async () => {
    // DALOLX_SECURITY_HTTP_HARDENING_ARCHITECTURE.md §1/§10: every /api/**
    // response needs Cache-Control: private, no-store — independent of
    // PROTECTED, which only gates the login-redirect behavior. An
    // unauthenticated API call must still reach the route handler (which
    // returns a JSON 401) rather than an HTML redirect.
    const req = new NextRequest("https://dalolx.example/api/conversations");
    const res = await middleware(req);
    expect(res.status).not.toBe(307);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(res.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
  });
});

// ---------------------------------------------------------------------------------------------
// FOUNDER DECISION (Phase 10): strict nonce policy stays on anything touching accounts, money or
// private data; public marketing pages (pre-built for speed) may run inline scripts. These tests
// pin BOTH halves so the lenient policy can never quietly spread to a private route.
// ---------------------------------------------------------------------------------------------
describe("middleware — route-aware CSP (founder decision)", () => {
  const STRICT = ["/login", "/register", "/reset-password", "/verify-email", "/invite/abc", "/dashboard/projects", "/team/payments", "/owner/settings", "/api/projects"];
  const PUBLIC = ["/", "/services", "/services/web", "/portfolio", "/portfolio/x", "/about", "/contact", "/legal", "/legal/terms", "/some-404-path"];

  it.each(STRICT)("%s keeps the strict nonce policy", async (path) => {
    const res = await middleware(new NextRequest(`https://dalolx.example${path}`));
    const csp = res.headers.get("Content-Security-Policy") ?? "";
    const script = directive(csp, "script-src");
    expect(script).toMatch(/'nonce-[^']+'/);
    expect(script).toContain("'strict-dynamic'");
    expect(script).not.toContain("'unsafe-inline'");
    expect(directive(csp, "style-src")).toMatch(/'nonce-[^']+'/);
    expect(csp).toContain("frame-src 'none'");
    expect(res.headers.get("x-nonce")).toBeTruthy();
  });

  it.each(PUBLIC)("%s (public) allows inline scripts but nothing else loosened", async (path) => {
    const res = await middleware(new NextRequest(`https://dalolx.example${path}`));
    const csp = res.headers.get("Content-Security-Policy") ?? "";
    const script = directive(csp, "script-src");
    expect(script).toContain("'unsafe-inline'");
    // strict-dynamic would make browsers IGNORE unsafe-inline — it must not be present here.
    expect(script).not.toContain("'strict-dynamic'");
    expect(script).not.toContain("unsafe-eval");
    expect(script).not.toContain("*");
    expect(directive(csp, "style-src")).toBe("style-src 'self'");
    expect(directive(csp, "object-src")).toBe("object-src 'none'");
    expect(directive(csp, "base-uri")).toBe("base-uri 'self'");
    expect(directive(csp, "form-action")).toBe("form-action 'self'");
    expect(csp).toContain("frame-ancestors 'self'");
    expect(res.headers.get("x-nonce")).toBeNull();
  });

  it("only /contact may load Cloudflare's human check (script + frame); no other page", async () => {
    const contact = (await middleware(new NextRequest("https://dalolx.example/contact"))).headers.get("Content-Security-Policy") ?? "";
    expect(directive(contact, "script-src")).toContain("https://challenges.cloudflare.com");
    expect(directive(contact, "frame-src")).toBe("frame-src https://challenges.cloudflare.com");

    for (const path of ["/", "/services", "/login", "/dashboard"]) {
      const csp = (await middleware(new NextRequest(`https://dalolx.example${path}`))).headers.get("Content-Security-Policy") ?? "";
      expect(csp).not.toContain("challenges.cloudflare.com");
    }
  });

  it("forwards the strict policy + nonce to Next on the REQUEST so it can stamp its own scripts", async () => {
    const res = await middleware(new NextRequest("https://dalolx.example/login"));
    // Next reads these "x-middleware-request-*" overrides; without them no nonce ever reaches the HTML.
    expect(res.headers.get("x-middleware-override-headers") ?? "").toContain("content-security-policy");
    expect(res.headers.get("x-middleware-request-content-security-policy")).toContain("'nonce-");
    expect(res.headers.get("x-middleware-request-x-nonce")).toBe(res.headers.get("x-nonce"));
  });

  it("does NOT forward a nonce policy for public pages (there is nothing for Next to stamp)", async () => {
    const res = await middleware(new NextRequest("https://dalolx.example/services"));
    expect(res.headers.get("x-middleware-request-content-security-policy")).toBeNull();
  });

  it("a path that merely starts with a private word is not treated as private (/teamwork)", async () => {
    const csp = (await middleware(new NextRequest("https://dalolx.example/teamwork"))).headers.get("Content-Security-Policy") ?? "";
    expect(directive(csp, "script-src")).toContain("'unsafe-inline'");
  });
});

describe("middleware — file uploads can reach B2 under the strict CSP", () => {
  const set = (account?: string, bucket?: string) => {
    if (account) process.env.B2_ENDPOINT = `https://${account}`; else delete process.env.B2_ENDPOINT;
    if (bucket) process.env.B2_BUCKET_NAME = bucket; else delete process.env.B2_BUCKET_NAME;
  };
  const connect = async (path: string) =>
    directive((await middleware(new NextRequest(`https://dalolx.example${path}`))).headers.get("Content-Security-Policy") ?? "", "connect-src");
  afterEach(() => set());

  it("allows exactly the account host and the bucket-subdomain host on dashboards", async () => {
    set("s3.us-west-004.backblazeb2.com", "dalolx-files");
    const c = await connect("/dashboard/files");
    expect(c).toContain("https://s3.us-west-004.backblazeb2.com");
    expect(c).toContain("https://dalolx-files.s3.us-west-004.backblazeb2.com");
    expect(c).not.toContain("*");
  });
  it("adds nothing when B2 is not configured", async () => {
    set();
    expect(await connect("/dashboard/files")).not.toContain("backblazeb2.com");
  });
  it("never opens B2 to public marketing pages", async () => {
    set("s3.us-west-004.backblazeb2.com", "dalolx-files");
    expect(await connect("/")).not.toContain("backblazeb2.com");
    expect(await connect("/contact")).not.toContain("backblazeb2.com");
  });
});

describe("middleware — cross-site API writes are refused (CSRF defence-in-depth)", () => {
  const call = (init: { method?: string; headers?: Record<string, string>; path?: string }) =>
    middleware(new NextRequest(`https://dalolx.example${init.path ?? "/api/projects"}`, { method: init.method ?? "POST", headers: init.headers }));

  it("refuses a POST that declares a foreign Origin, with security headers and no-store", async () => {
    const res = await call({ headers: { origin: "https://evil.example" } });
    expect(res.status).toBe(403);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(res.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
    expect(await res.json()).toEqual({ error: "cross-origin request refused" });
  });
  it.each(["PUT", "PATCH", "DELETE"])("also refuses %s", async (method) => {
    expect((await call({ method, headers: { origin: "https://evil.example" } })).status).toBe(403);
  });
  it("lets the site's own origin through", async () => {
    expect((await call({ headers: { origin: "https://dalolx.example" } })).status).not.toBe(403);
  });
  it("lets a request with no Origin through (server-to-server / webhook)", async () => {
    expect((await call({})).status).not.toBe(403);
  });
  it("refuses a browser-declared cross-site request that omits Origin", async () => {
    expect((await call({ headers: { "sec-fetch-site": "cross-site" } })).status).toBe(403);
  });
  it("never blocks reads, even cross-origin (GET is not a write)", async () => {
    expect((await call({ method: "GET", headers: { origin: "https://evil.example" }, path: "/api/conversations" })).status).not.toBe(403);
  });
  it("does not touch non-API routes", async () => {
    expect((await call({ method: "POST", headers: { origin: "https://evil.example" }, path: "/contact" })).status).not.toBe(403);
  });
});

describe("middleware — development ergonomics never leak into production", () => {
  afterEach(() => { vi.unstubAllEnvs(); });
  const script = async (path: string) =>
    directive((await middleware(new NextRequest(`https://dalolx.example${path}`))).headers.get("Content-Security-Policy") ?? "", "script-src");

  it("allows eval ONLY when NODE_ENV is development", async () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(await script("/login")).toContain("'unsafe-eval'");
    expect(await script("/")).toContain("'unsafe-eval'");
  });
  it.each(["production", "test"])("never allows eval when NODE_ENV is %s", async (env) => {
    vi.stubEnv("NODE_ENV", env);
    expect(await script("/login")).not.toContain("unsafe-eval");
    expect(await script("/")).not.toContain("unsafe-eval");
  });
  it("uses the scheme the Supabase URL really has (local = http/ws, hosted = https/wss)", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
    const local = directive((await middleware(new NextRequest("https://dalolx.example/"))).headers.get("Content-Security-Policy") ?? "", "connect-src");
    expect(local).toContain("http://127.0.0.1:54321");
    expect(local).toContain("ws://127.0.0.1:54321");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abc.supabase.co");
    const hosted = directive((await middleware(new NextRequest("https://dalolx.example/"))).headers.get("Content-Security-Policy") ?? "", "connect-src");
    expect(hosted).toContain("https://abc.supabase.co");
    expect(hosted).toContain("wss://abc.supabase.co");
    expect(hosted).not.toContain("http://abc");
  });
});

