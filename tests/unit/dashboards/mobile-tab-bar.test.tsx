import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Home, Folder, Bell, Settings, LifeBuoy } from "lucide-react";

let mockPathname = "/dashboard";
vi.mock("next/navigation", () => ({ usePathname: () => mockPathname }));

import { MobileTabBar } from "@/components/dashboard/MobileTabBar";

afterEach(() => { cleanup(); mockPathname = "/dashboard"; });

const primary = [
  { href: "/dashboard", label: "Home", icon: Home },
  { href: "/dashboard/projects", label: "Projects", icon: Folder },
  { href: "/dashboard/notifications", label: "Alerts", icon: Bell },
];
const more = [
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
  { href: "/dashboard/support", label: "Support", icon: LifeBuoy },
];

describe("MobileTabBar", () => {
  it("renders every primary item as a link and is phone-only (sm:hidden)", () => {
    render(<MobileTabBar primary={primary} />);
    const nav = screen.getByRole("navigation", { name: "Primary" });
    expect(nav.className).toContain("sm:hidden");
    expect(within(nav).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(primary.map((p) => p.href));
  });

  it("marks only the current section active — /dashboard must not match every nested route", () => {
    mockPathname = "/dashboard/projects/abc/milestones";
    render(<MobileTabBar primary={primary} />);
    expect(screen.getByRole("link", { name: "Projects" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Home" })).not.toHaveAttribute("aria-current");
  });

  it("marks Home active only on the exact home route", () => {
    mockPathname = "/dashboard";
    render(<MobileTabBar primary={primary} />);
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Projects" })).not.toHaveAttribute("aria-current");
  });

  it("does not match a sibling route that merely shares a prefix", () => {
    mockPathname = "/dashboard/projects-archive";
    render(<MobileTabBar primary={primary} />);
    expect(screen.getByRole("link", { name: "Projects" })).not.toHaveAttribute("aria-current");
  });

  it("shows no More tab when there is no overflow", () => {
    render(<MobileTabBar primary={primary} />);
    expect(screen.queryByRole("button", { name: /more/i })).toBeNull();
  });

  it("makes overflow pages reachable: More opens a dialog listing them, and closing works", async () => {
    render(<MobileTabBar primary={primary} more={more} />);
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /more/i }));
    const dialog = screen.getByRole("dialog", { name: "More navigation" });
    expect(within(dialog).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(more.map((m) => m.href));
    await userEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("closes the sheet when an overflow link is chosen", async () => {
    render(<MobileTabBar primary={primary} more={more} />);
    await userEvent.click(screen.getByRole("button", { name: /more/i }));
    await userEvent.click(screen.getByRole("link", { name: "Support" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps tap targets at least 44px tall", () => {
    render(<MobileTabBar primary={primary} more={more} />);
    for (const el of [...screen.getAllByRole("link"), screen.getByRole("button", { name: /more/i })]) {
      expect(el.className).toContain("min-h-[44px]");
    }
  });
});
