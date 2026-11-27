import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import fs from "node:fs";
import path from "node:path";

type Ctx = { id: string; email: string; displayName: string; isOwner: boolean; isTeam: boolean; roleKeys: string[]; organizationId: string | null } | null;
let ctx: Ctx = null;
vi.mock("@/server/auth/user-context", () => ({ getUserContext: async () => ctx }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => { throw new Error(`NEXT_REDIRECT:${to}`); },
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  usePathname: () => "/team",
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("@/components/dashboard/NotificationBell", () => ({ NotificationBell: () => <span data-testid="bell" /> }));
vi.mock("@/components/dashboard/LogoutButton", () => ({ LogoutButton: () => <span /> }));
vi.mock("@/server/legal/LegalGate", () => ({ LegalGate: () => null })); // acceptance gate has its own tests (tests/unit/legal)

const mk = (over: Partial<NonNullable<Ctx>>): Ctx => ({ id: "u1", email: "a@b.c", displayName: "A", isOwner: false, isTeam: false, roleKeys: [], organizationId: null, ...over });
afterEach(() => { cleanup(); ctx = null; });

// The layouts hand the page to <DashboardShell>, an async SERVER component: call it to get the markup it would send.
async function layout(mod: string, props = { children: <p>child</p> }) {
  const { default: L } = await import(mod);
  const el = await L(props);
  return typeof el?.type === "function" ? await el.type(el.props) : el;
}
const redirectOf = async (mod: string) => layout(mod).then(() => null, (e: Error) => e.message);

describe("team layout access (Master Spec §8.3: owner gets everything in §8.2)", () => {
  it("lets an OWNER through to /team — previously redirected to /owner, locking them out of every team page", async () => {
    ctx = mk({ isOwner: true, isTeam: true, roleKeys: ["founder"] });
    expect(await redirectOf("@/app/(team)/team/layout")).toBeNull();
  });
  it("lets a normal team member through", async () => {
    ctx = mk({ isTeam: true, roleKeys: ["engineer"] });
    expect(await redirectOf("@/app/(team)/team/layout")).toBeNull();
  });
  it("still bounces a client to /dashboard", async () => {
    ctx = mk({ organizationId: "o1", roleKeys: ["client"] });
    expect(await redirectOf("@/app/(team)/team/layout")).toBe("NEXT_REDIRECT:/dashboard");
  });
  it("sends unauthenticated visitors to login", async () => {
    ctx = null;
    expect(await redirectOf("@/app/(team)/team/layout")).toMatch(/NEXT_REDIRECT:\/login/);
  });
  it("shows the Owner-tools link to owners only", async () => {
    ctx = mk({ isOwner: true, isTeam: true });
    render(await layout("@/app/(team)/team/layout"));
    expect(screen.getAllByRole("link", { name: /owner tools/i }).length).toBeGreaterThan(0);
    cleanup();
    ctx = mk({ isTeam: true });
    render(await layout("@/app/(team)/team/layout"));
    expect(screen.queryByRole("link", { name: /owner tools/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /^owner$/i })).toBeNull();
  });
  it("links every §8.2 page from the sidebar, including Notifications which had no entry point", async () => {
    ctx = mk({ isTeam: true });
    render(await layout("@/app/(team)/team/layout"));
    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    for (const h of ["/team", "/team/requests", "/team/projects", "/team/tasks", "/team/clients", "/team/messages", "/team/payments", "/team/contracts", "/team/team", "/team/portfolio", "/team/reports", "/team/notifications", "/team/settings"]) {
      expect(hrefs).toContain(h);
    }
  });
});

describe("client layout", () => {
  it("keeps owners and team members out of the client dashboard", async () => {
    ctx = mk({ isOwner: true, isTeam: true });
    expect(await redirectOf("@/app/(client)/dashboard/layout")).toBe("NEXT_REDIRECT:/owner");
    ctx = mk({ isTeam: true });
    expect(await redirectOf("@/app/(client)/dashboard/layout")).toBe("NEXT_REDIRECT:/team");
  });
  it("exposes exactly the 09 §4 five phone tabs, and every other page via More", async () => {
    ctx = mk({ organizationId: "o1" });
    render(await layout("@/app/(client)/dashboard/layout"));
    const bar = screen.getByRole("navigation", { name: "Primary" });
    const tabs = Array.from(bar.querySelectorAll("a")).map((a) => a.getAttribute("href"));
    expect(tabs).toEqual(["/dashboard", "/dashboard/projects", "/dashboard/messages", "/dashboard/notifications", "/dashboard/settings"]);
    await userEvent.click(screen.getByRole("button", { name: /more/i }));
    const dialog = screen.getByRole("dialog");
    expect(Array.from(dialog.querySelectorAll("a")).map((a) => a.getAttribute("href"))).toEqual(["/dashboard/files", "/dashboard/payments", "/dashboard/support"]);
  });
});

describe("owner layout", () => {
  it("admits owners and founders, rejects other team members", async () => {
    ctx = mk({ isOwner: true, isTeam: true });
    expect(await redirectOf("@/app/(owner)/owner/layout")).toBeNull();
    ctx = mk({ isTeam: true, roleKeys: ["founder"] });
    expect(await redirectOf("@/app/(owner)/owner/layout")).toBeNull();
    ctx = mk({ isTeam: true, roleKeys: ["engineer"] });
    expect(await redirectOf("@/app/(owner)/owner/layout")).not.toBeNull();
  });
  it("links the two previously-missing owner pages and a way back to the team dashboard", async () => {
    ctx = mk({ isOwner: true, isTeam: true });
    render(await layout("@/app/(owner)/owner/layout"));
    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    for (const h of ["/owner/financial", "/owner/content", "/team"]) expect(hrefs).toContain(h);
  });
});

describe("route-group error boundaries", () => {
  const cases = [["client", "@/app/(client)/dashboard/error"], ["team", "@/app/(team)/team/error"], ["owner", "@/app/(owner)/owner/error"]] as const;
  for (const [name, mod] of cases) {
    it(`${name}: offers retry wired to reset, and never leaks the raw error message`, async () => {
      const spy = vi.spyOn(console, "error").mockImplementation(() => {});
      const reset = vi.fn();
      const { default: Boundary } = await import(mod);
      render(<Boundary error={new Error('relation "secret_table" does not exist')} reset={reset} />);
      expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong loading this page.");
      expect(document.body.textContent).not.toContain("secret_table");
      await userEvent.click(screen.getByRole("button", { name: "Try again" }));
      expect(reset).toHaveBeenCalledOnce();
      spy.mockRestore();
    });
  }
});

describe("route-group not-found boundaries", () => {
  const cases = [["client", "@/app/(client)/dashboard/not-found", "/dashboard"], ["team", "@/app/(team)/team/not-found", "/team"], ["owner", "@/app/(owner)/owner/not-found", "/owner"]] as const;
  for (const [name, mod, home] of cases) {
    it(`${name}: is non-revealing (same copy for missing vs. forbidden) and links home`, async () => {
      const { default: NF } = await import(mod);
      render(<NF />);
      expect(screen.getByText(/doesn't exist, or isn't available to your account/i)).toBeInTheDocument();
      expect(document.body.textContent).not.toMatch(/forbidden|permission|another (org|organization)/i);
      expect(screen.getByRole("link")).toHaveAttribute("href", home);
    });
  }
});

// Phase 8 DoD guard: every page in 00_MASTER_PLATFORM_SPEC.md §8 / 09 §2 exists,
// and every data-bearing one has a loading skeleton (own or inherited).
describe("Phase 8 route coverage", () => {
  const app = path.resolve(__dirname, "../../../src/app");
  const exists = (p: string) => fs.existsSync(path.join(app, p));
  const routes: Record<string, string[]> = {
    "(client)/dashboard": ["", "projects", "projects/[id]", "projects/[id]/milestones", "payments", "messages", "files", "notifications", "settings", "support"],
    "(team)/team": ["", "requests", "projects", "projects/[id]", "tasks", "clients", "messages", "payments", "contracts", "team", "portfolio", "reports", "notifications", "settings"],
    "(owner)/owner": ["", "roles", "audit-logs", "security", "financial", "content", "settings"],
  };
  for (const [root, subs] of Object.entries(routes)) {
    for (const sub of subs) {
      it(`${root}/${sub || "(index)"} has a page`, () => expect(exists(path.join(root, sub, "page.tsx"))).toBe(true));
    }
    it(`${root} has root loading, error and not-found boundaries`, () => {
      for (const f of ["loading.tsx", "error.tsx", "not-found.tsx"]) expect(exists(path.join(root, f))).toBe(true);
    });
  }
  it("client pages named in 09 §2 each have their own shape-matched skeleton (Support is spec'd '—')", () => {
    for (const sub of ["", "projects", "projects/[id]", "projects/[id]/milestones", "payments", "messages", "files", "notifications", "settings"]) {
      expect(exists(path.join("(client)/dashboard", sub, "loading.tsx")), sub).toBe(true);
    }
    expect(exists("(client)/dashboard/support/loading.tsx")).toBe(false);
  });
  it("every page has its own shape-matched loading.tsx except Support (spec'd '—')", () => {
    const allPages = Object.entries(routes).flatMap(([root, subs]) => subs.map((s) => path.join(root, s)));
    const withoutOwn = allPages.filter((p) => !exists(path.join(p, "loading.tsx")));
    expect(withoutOwn).toEqual(["(client)/dashboard/support"]);
  });
  it("no loading.tsx is a client component or does its own data fetching (must render instantly)", () => {
    const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
    for (const f of walk(app).filter((f) => f.endsWith("loading.tsx"))) {
      const src = fs.readFileSync(f, "utf8");
      expect(src, f).not.toMatch(/async function|await |createServerSupabaseClient/);
    }
  });
});
