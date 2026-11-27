import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { JumpEntry } from "@/components/dashboard/shell/quick-jump-search";
import { filterJumpEntries, isTypingTarget, jumpEntriesFromGroups, wrapIndex } from "@/components/dashboard/shell/quick-jump-search";
import { getAreaNav } from "@/components/dashboard/shell/nav-config";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => "/team/projects/5" }));

import { QuickJump } from "@/components/dashboard/shell/QuickJump";

const entries: JumpEntry[] = [
  { href: "/team", label: "Overview", icon: "overview", group: "Work" },
  { href: "/team/projects", label: "Projects", icon: "projects", group: "Work" },
  { href: "/team/payments", label: "Payments", icon: "payments", group: "Clients and money" },
  { href: "/team/support", label: "Support", icon: "support", group: "Account" },
];

describe("quick jump search", () => {
  it("returns everything for an empty query", () => expect(filterJumpEntries(entries, "  ")).toHaveLength(4));
  it("finds pages by the words people type", () => {
    expect(filterJumpEntries(entries, "invoice").map((e) => e.label)).toEqual(["Payments"]);
    expect(filterJumpEntries(entries, "help").map((e) => e.label)).toEqual(["Support"]);
  });
  it("ranks name matches before keyword matches and needs every word", () => {
    expect(filterJumpEntries(entries, "pay")[0]?.label).toBe("Payments");
    expect(filterJumpEntries(entries, "pay zzz")).toEqual([]);
  });
  it("builds entries from real navigation without duplicates", () => {
    const list = jumpEntriesFromGroups(getAreaNav("team", { isOwner: false }).groups);
    expect(list.length).toBeGreaterThan(5);
    expect(new Set(list.map((e) => e.href)).size).toBe(list.length);
  });
  it("wraps indexes and spots typing targets", () => {
    expect(wrapIndex(-1, 4)).toBe(3);
    expect(wrapIndex(4, 4)).toBe(0);
    expect(wrapIndex(1, 0)).toBe(0);
    expect(isTypingTarget(document.createElement("input"))).toBe(true);
    expect(isTypingTarget(document.createElement("button"))).toBe(false);
  });
});

describe("QuickJump", () => {
  beforeEach(() => push.mockClear());
  afterEach(() => cleanup());

  it("opens with / and filters as you type", () => {
    render(<div className="dash"><QuickJump entries={entries} /></div>);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.keyDown(document.body, { key: "/" });
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "pay" } });
    expect(screen.getAllByRole("option")).toHaveLength(1);
  });

  it("does not open while typing in a field", () => {
    render(<div className="dash"><input aria-label="x" /><QuickJump entries={entries} /></div>);
    fireEvent.keyDown(screen.getByLabelText("x"), { key: "/" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("arrow down then Enter goes to that page", () => {
    render(<div className="dash"><QuickJump entries={entries} /></div>);
    fireEvent.keyDown(document.body, { key: "k", ctrlKey: true });
    const box = screen.getByRole("combobox");
    fireEvent.keyDown(box, { key: "ArrowDown" });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/team/projects");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("marks the current page and closes with Escape, returning focus", () => {
    vi.useFakeTimers();
    render(<div className="dash"><QuickJump entries={entries} /></div>);
    const trigger = screen.getByRole("button", { name: "Jump to a page" });
    trigger.focus();
    fireEvent.click(trigger);
    expect(screen.getByText("You are here")).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    act(() => { vi.runAllTimers(); });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
    vi.useRealTimers();
  });
});

import { helpFor } from "@/components/dashboard/shell/help-content";
import { HelpDrawer } from "@/components/dashboard/shell/HelpDrawer";

describe("help drawer", () => {
  afterEach(() => cleanup());
  it("finds the longest matching page and falls back to the area", () => {
    expect(helpFor("/team/projects/abc", "team").title).toBe("Projects");
    expect(helpFor("/elsewhere", "team").title).toBe("Team area");
    expect(helpFor("/dashboard/projects/new", "client").title).toBe("New request");
  });
  it("opens as a dialog, explains statuses and closes with Escape", () => {
    vi.useFakeTimers();
    render(<div className="dash"><HelpDrawer area="team" supportHref="/team/support" /></div>);
    const btn = screen.getByRole("button", { name: "Help for this page" });
    fireEvent.click(btn);
    expect(screen.getByRole("dialog", { name: "Projects" })).toBeTruthy();
    expect(screen.getByText("Deposit needed")).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    act(() => { vi.runAllTimers(); });
    expect(screen.queryByRole("dialog")).toBeNull();
    vi.useRealTimers();
  });
});
