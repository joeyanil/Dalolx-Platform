"use client";

import { CornerDownLeft, Search, X } from "lucide-react";
import { useRouter, usePathname } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";
import { NAV_ICONS } from "./icons";
import { filterJumpEntries, isTypingTarget, wrapIndex, type JumpEntry } from "./quick-jump-search";

/**
 * Quick jump: a page finder for the signed-in areas. Press "/" (or Ctrl/⌘ + K) anywhere, type a few letters, press Enter.
 * It lists the pages of the area you are in (what the side navigation holds, plus the words people actually type for them).
 *
 * It is a dialog: focus moves into the search box, Tab stays inside, Escape closes, and focus goes back to where it was.
 * It is rendered inside the `.dash` frame (not on <body>) so it picks up the same colours and light/dark theme.
 */
export function QuickJump({ entries }: { entries: JumpEntry[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const uid = useId();
  const listId = `${uid}-list`;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [root, setRoot] = useState<Element | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);

  const results = useMemo(() => filterJumpEntries(entries, query), [entries, query]);
  // The page you are on: the longest address that is a prefix of the current one ("/team/projects/5" -> "/team/projects").
  const current = useMemo(() => {
    let best: string | null = null;
    for (const e of entries) {
      if ((pathname === e.href || pathname.startsWith(`${e.href}/`)) && (best === null || e.href.length > best.length)) best = e.href;
    }
    return best;
  }, [entries, pathname]);

  const openFinder = useCallback(() => {
    const el = document.activeElement;
    returnTo.current = el instanceof HTMLElement && el !== document.body ? el : trigger.current;
    setRoot(trigger.current?.closest(".dash") ?? document.body);
    setQuery("");
    setActive(0);
    setOpen(true);
  }, []);

  const close = useCallback((restoreFocus = true) => {
    setOpen(false);
    if (restoreFocus) window.setTimeout(() => returnTo.current?.focus(), 0);
  }, []);

  // The shortcuts work from anywhere in the frame; "/" is ignored while someone is typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (open) close(); else openFinder();
        return;
      }
      if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !open && !isTypingTarget(e.target)) {
        e.preventDefault();
        openFinder();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, openFinder, close]);

  // While open: focus the search box and stop the page behind from scrolling.
  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    document.getElementById(`${uid}-opt-${active}`)?.scrollIntoView?.({ block: "nearest" });
  }, [active, open, uid]);

  const pick = (entry: JumpEntry | undefined) => {
    if (!entry) return;
    close(false);
    router.push(entry.href);
  };

  const onInputKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => wrapIndex(i + 1, results.length)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => wrapIndex(i - 1, results.length)); }
    else if (e.key === "Enter") { e.preventDefault(); pick(results[active]); }
  };

  // Escape closes; Tab loops between the search box and the close button so focus never leaves the dialog.
  const onPanelKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key !== "Tab") return;
    const first = input.current;
    const last = closeButton.current;
    if (!first || !last) return;
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  const dialog = (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center bg-black/50 px-4 pt-[10vh] sm:pt-[14vh]"
      onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Jump to a page"
        onKeyDown={onPanelKey}
        className="clay clay-float clay-rise w-full max-w-lg p-3 sm:p-4"
      >
        <div className="flex items-center gap-2">
          <label className="clay-well flex min-h-[52px] flex-1 items-center gap-3 px-4 focus-within:ring-2 focus-within:ring-dash-accent">
            <Search className="h-5 w-5 shrink-0 text-dash-text-3" aria-hidden="true" />
            <span className="sr-only">Page name</span>
            <input
              ref={input}
              value={query}
              onChange={(e) => { setQuery(e.target.value); setActive(0); }}
              onKeyDown={onInputKey}
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={results.length > 0 ? `${uid}-opt-${active}` : undefined}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              placeholder="Type a page name, like payments"
              className="h-12 min-w-0 flex-1 bg-transparent text-body text-dash-text outline-none placeholder:text-dash-text-3"
            />
          </label>
          <button
            ref={closeButton}
            type="button"
            onClick={() => close()}
            aria-label="Close"
            className="clay clay-press inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-dash-text-2 hover:text-dash-text"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p className="sr-only" role="status" aria-live="polite">
          {results.length === 0 ? "No pages match." : `${results.length} ${results.length === 1 ? "page" : "pages"}. Use the arrow keys, then Enter.`}
        </p>

        {results.length === 0 ? (
          <p className="px-3 py-8 text-center text-body-sm text-dash-text-2">
            Nothing matches “{query.trim()}”. Try a shorter word, like “pay” or “help”.
          </p>
        ) : (
          <ul id={listId} role="listbox" aria-label="Pages" className="mt-3 flex max-h-[46vh] flex-col gap-1 overflow-y-auto">
            {results.map((entry, i) => {
              const Icon = NAV_ICONS[entry.icon];
              const isActive = i === active;
              return (
                <li
                  key={entry.href}
                  id={`${uid}-opt-${i}`}
                  role="option"
                  aria-selected={isActive}
                  onMouseMove={() => { if (!isActive) setActive(i); }}
                  onClick={() => pick(entry)}
                  className={cn(
                    "flex min-h-[48px] cursor-pointer items-center gap-3 rounded-2xl px-3 text-body-sm font-medium",
                    isActive ? "bg-dash-soft text-dash-text ring-2 ring-dash-accent" : "text-dash-text-2",
                  )}
                >
                  <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">{entry.label}</span>
                  {entry.href === current && <span className="shrink-0 text-caption text-dash-text-3">You are here</span>}
                  {entry.group && entry.href !== current && <span className="hidden shrink-0 text-caption text-dash-text-3 sm:inline">{entry.group}</span>}
                  {isActive && <CornerDownLeft className="h-4 w-4 shrink-0 text-dash-accent" aria-hidden="true" />}
                </li>
              );
            })}
          </ul>
        )}

        <p className="mt-3 hidden px-1 text-caption text-dash-text-3 sm:block" aria-hidden="true">
          Arrow keys to move · Enter to open · Esc to close
        </p>
      </div>
    </div>
  );

  return (
    <>
      <button
        ref={trigger}
        type="button"
        onClick={openFinder}
        aria-label="Jump to a page"
        aria-haspopup="dialog"
        aria-keyshortcuts="/ Control+K Meta+K"
        className="clay clay-press inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center gap-2 rounded-full px-3 text-body-sm font-medium text-dash-text-2 hover:text-dash-text md:px-4"
      >
        <Search className="h-4 w-4" aria-hidden="true" />
        <span className="hidden md:inline">Jump to…</span>
        <kbd className="hidden rounded-md bg-dash-well px-1.5 py-0.5 text-caption font-semibold text-dash-text-3 md:inline">/</kbd>
      </button>
      {open && root ? createPortal(dialog, root) : null}
    </>
  );
}
