import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

let mockPathname = "/dashboard";
vi.mock("next/navigation", () => ({ usePathname: () => mockPathname }));
import { PwaProvider } from "@/components/pwa/PwaProvider";

type Handler = (e?: unknown) => void;
function fakeServiceWorker(opts: { controller: boolean; waiting?: boolean }) {
  const swListeners: Record<string, Handler[]> = {};
  const regListeners: Record<string, Handler[]> = {};
  const waitingWorker = { postMessage: vi.fn(), addEventListener: vi.fn(), state: "installed" };
  const registration = {
    waiting: opts.waiting ? waitingWorker : null,
    installing: null as null | { state: string; addEventListener: (t: string, h: Handler) => void },
    update: vi.fn(async () => {}),
    addEventListener: (t: string, h: Handler) => { (regListeners[t] ??= []).push(h); },
    removeEventListener: vi.fn(),
  };
  const sw = {
    controller: opts.controller ? {} : null,
    register: vi.fn(async () => registration),
    addEventListener: (t: string, h: Handler) => { (swListeners[t] ??= []).push(h); },
  };
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: sw });
  return {
    sw, registration, waitingWorker,
    emitSw: (t: string) => (swListeners[t] ?? []).forEach((h) => h()),
    // Simulate a new worker being found, then finishing install.
    discoverUpdate() {
      let onState: Handler = () => {};
      const worker = { state: "installing", addEventListener: (_: string, h: Handler) => { onState = h; } };
      registration.installing = worker;
      (regListeners.updatefound ?? []).forEach((h) => h());
      worker.state = "installed";
      onState();
      return worker;
    },
  };
}

function setOnline(v: boolean) { Object.defineProperty(navigator, "onLine", { configurable: true, value: v }); }
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

beforeEach(() => { mockPathname = "/dashboard"; setOnline(true); });
afterEach(() => { cleanup(); Reflect.deleteProperty(navigator, "serviceWorker"); });

describe("PwaProvider — registration", () => {
  it("renders nothing and registers nothing when register=false (dev/test)", async () => {
    const f = fakeServiceWorker({ controller: false });
    const { container } = render(<PwaProvider register={false} />);
    await flush();
    expect(f.sw.register).not.toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
  });
  it("registers /sw.js bypassing the HTTP cache so updates are detected", async () => {
    const f = fakeServiceWorker({ controller: false });
    render(<PwaProvider register />);
    await flush();
    expect(f.sw.register).toHaveBeenCalledWith("/sw.js", { updateViaCache: "none" });
  });
  it("survives a browser without service worker support or a failed registration", async () => {
    render(<PwaProvider register />);           // no navigator.serviceWorker at all
    await flush();
    cleanup();
    const f = fakeServiceWorker({ controller: false });
    f.sw.register.mockRejectedValueOnce(new Error("blocked"));
    render(<PwaProvider register />);
    await flush();
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("PwaProvider — update flow (no silent swaps)", () => {
  it("does not prompt on the very first install (no controller yet)", async () => {
    const f = fakeServiceWorker({ controller: false });
    render(<PwaProvider register />);
    await flush();
    act(() => { f.discoverUpdate(); });
    expect(screen.queryByText(/new version/i)).toBeNull();
  });
  it("prompts when an already-waiting update exists on load", async () => {
    fakeServiceWorker({ controller: true, waiting: true });
    render(<PwaProvider register />);
    await flush();
    expect(screen.getByText(/new version of Dalolx is available/i)).toBeInTheDocument();
  });
  it("prompts when a new worker finishes installing during the session, and does NOT activate it on its own", async () => {
    const f = fakeServiceWorker({ controller: true });
    render(<PwaProvider register />);
    await flush();
    expect(screen.queryByText(/new version/i)).toBeNull();
    act(() => { f.discoverUpdate(); });
    expect(screen.getByRole("button", { name: /refresh/i })).toBeInTheDocument();
    expect(f.waitingWorker.postMessage).not.toHaveBeenCalled();
  });
  it("tells the waiting worker to take over only when the user clicks Refresh, then reloads exactly once", async () => {
    const f = fakeServiceWorker({ controller: true, waiting: true });
    const reload = vi.fn();
    const original = window.location;
    Object.defineProperty(window, "location", { configurable: true, value: { ...original, reload } });
    render(<PwaProvider register />);
    await flush();
    await userEvent.click(screen.getByRole("button", { name: /refresh/i }));
    expect(f.waitingWorker.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
    expect(reload).not.toHaveBeenCalled();          // waits for the controller swap
    f.emitSw("controllerchange");
    f.emitSw("controllerchange");                   // duplicate event must not loop
    expect(reload).toHaveBeenCalledTimes(1);
    Object.defineProperty(window, "location", { configurable: true, value: original });
  });
});

describe("PwaProvider — install prompt (user-initiated, deferred)", () => {
  function fireInstallPrompt() {
    const prompt = vi.fn(async () => {});
    const ev = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt, userChoice: Promise.resolve({ outcome: "accepted" as const }) });
    act(() => { window.dispatchEvent(ev); });
    return { ev, prompt };
  }
  it("suppresses the browser's automatic mini-infobar and shows nothing until in the app", async () => {
    mockPathname = "/services";
    render(<PwaProvider register={false} />);
    const { ev } = fireInstallPrompt();
    expect(ev.defaultPrevented).toBe(true);
    expect(screen.queryByRole("button", { name: /install/i })).toBeNull();
  });
  it("offers Install inside the signed-in app and only calls prompt() on click", async () => {
    render(<PwaProvider register={false} />);
    const { prompt } = fireInstallPrompt();
    expect(prompt).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: /^install/i }));
    expect(prompt).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: /^install/i })).toBeNull(); // single-use event
  });
  it("can be dismissed", async () => {
    render(<PwaProvider register={false} />);
    fireInstallPrompt();
    await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByText(/install dalolx/i)).toBeNull();
  });
  it("hides after the app is installed", () => {
    render(<PwaProvider register={false} />);
    fireInstallPrompt();
    act(() => { window.dispatchEvent(new Event("appinstalled")); });
    expect(screen.queryByText(/install dalolx/i)).toBeNull();
  });
});

describe("PwaProvider — offline state", () => {
  it("is hidden while online, appears on going offline, disappears on reconnect", () => {
    render(<PwaProvider register={false} />);
    expect(screen.queryByText(/you're offline/i)).toBeNull();
    act(() => { window.dispatchEvent(new Event("offline")); });
    expect(screen.getByText(/you're offline/i)).toBeInTheDocument();
    act(() => { window.dispatchEvent(new Event("online")); });
    expect(screen.queryByText(/you're offline/i)).toBeNull();
  });
  it("shows immediately if the page loads while already offline", () => {
    setOnline(false);
    render(<PwaProvider register={false} />);
    expect(screen.getByText(/you're offline/i)).toBeInTheDocument();
  });
  it("is announced politely to screen readers", () => {
    setOnline(false);
    render(<PwaProvider register={false} />);
    expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
  });
  it("doesn't nag about installing while offline", () => {
    render(<PwaProvider register={false} />);
    const ev = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt: vi.fn(), userChoice: Promise.resolve({ outcome: "dismissed" as const }) });
    act(() => { window.dispatchEvent(ev); window.dispatchEvent(new Event("offline")); });
    expect(screen.queryByRole("button", { name: /^install/i })).toBeNull();
  });
});
