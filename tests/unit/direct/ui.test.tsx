import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));

import { NewMessageDialog } from "@/components/messaging/NewMessageDialog";
import type { DirectMessageTarget } from "@/server/messaging/direct-targets";

const T = (id: string, name: string, extra: Partial<DirectMessageTarget> = {}): DirectMessageTarget => ({ userId: id, name, roleLabel: "Engineer", projects: ["Site"], ...extra });
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) { this.removeAttribute("open"); };
  push.mockClear();
  fetchMock = vi.fn(async () => new Response(JSON.stringify({ conversationId: "conv-9" }), { status: 201 }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const open = async (targets: DirectMessageTarget[]) => {
  const u = userEvent.setup();
  render(<NewMessageDialog targets={targets} basePath="/dashboard/messages" />);
  await u.click(screen.getByRole("button", { name: "New message" }));
  return u;
};

describe("NewMessageDialog", () => {
  it("lists name, role and shared projects; nothing is requested until someone is picked", async () => {
    await open([T("u1", "Tina Team", { projects: ["Site", "Store"] })]);
    expect(screen.getByText("Tina Team")).toBeTruthy();
    expect(screen.getByText("Engineer · Site, Store")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("with nobody eligible it explains why, with no list and no search box", async () => {
    await open([]);
    expect(screen.getByText(/Once someone is assigned to one of your projects/)).toBeTruthy();
    expect(screen.queryByLabelText("Find a person")).toBeNull();
  });
  it("search narrows the list by name", async () => {
    const u = await open([T("u1", "Tina Team"), T("u2", "Omar Ops")]);
    await u.type(screen.getByLabelText("Find a person"), "omar");
    expect(screen.queryByText("Tina Team")).toBeNull();
    expect(screen.getByText("Omar Ops")).toBeTruthy();
    await u.clear(screen.getByLabelText("Find a person"));
    await u.type(screen.getByLabelText("Find a person"), "zzz");
    expect(screen.getByText("No one matches that name.")).toBeTruthy();
  });
  it("picking a person posts THEIR id to the existing route and opens the conversation", async () => {
    const u = await open([T("u1", "Tina Team"), T("u2", "Omar Ops")]);
    await u.click(screen.getByRole("button", { name: /Omar Ops/ }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/dashboard/messages/conv-9"));
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/conversations/direct");
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ otherUserId: "u2" });
  });
  it("a double click starts only ONE conversation request", async () => {
    let release!: () => void;
    fetchMock.mockImplementationOnce(() => new Promise((res) => { release = () => res(new Response(JSON.stringify({ conversationId: "conv-9" }), { status: 201 })); }));
    const u = await open([T("u1", "Tina Team"), T("u2", "Omar Ops")]);
    await u.click(screen.getByRole("button", { name: /Tina Team/ }));
    await u.click(screen.getByRole("button", { name: /Omar Ops/ }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    release();
    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
  });
  it("a refusal from the server is shown as an alert and nothing opens", async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: "unable to start this conversation" }), { status: 403 }));
    const u = await open([T("u1", "Tina Team")]);
    await u.click(screen.getByRole("button", { name: /Tina Team/ }));
    expect((await screen.findByRole("alert")).textContent).toBe("unable to start this conversation");
    expect(push).not.toHaveBeenCalled();
  });
  it("a response without a conversation id is treated as a failure, not a navigation", async () => {
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 201 }));
    const u = await open([T("u1", "Tina Team")]);
    await u.click(screen.getByRole("button", { name: /Tina Team/ }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
  });
  it("names with HTML are shown as text", async () => {
    await open([T("u1", "<img src=x onerror=1>")]);
    expect(document.querySelector("img")).toBeNull();
  });
});
