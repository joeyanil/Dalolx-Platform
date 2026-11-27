"use client";

import { CircleHelp, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { STATUS_LABEL, NEXT_ACTION, statusTone } from "@/lib/project-status";
import { helpFor } from "./help-content";
import type { Area } from "./nav-config";

const LEGEND = ["submitted", "quote_sent", "deposit_pending", "in_progress", "milestone_review", "on_hold", "disputed", "completed"] as const;

/**
 * A side drawer that explains the page you are on, the project status words, and the shortcuts. Opens from the "?" button in the
 * top bar. Dialog behaviour: focus moves in, Tab stays inside, Escape closes, focus returns to the button. It is drawn inside
 * the `.dash` frame so it keeps the theme.
 */
export function HelpDrawer({ area, supportHref }: { area: Area; supportHref: string }) {
  const pathname = usePathname();
  const help = helpFor(pathname, area);
  const [open, setOpen] = useState(false);
  const [root, setRoot] = useState<Element | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const lastLink = useRef<HTMLAnchorElement>(null);

  const openIt = () => { setRoot(trigger.current?.closest(".dash") ?? document.body); setOpen(true); };
  const close = () => { setOpen(false); window.setTimeout(() => trigger.current?.focus(), 0); };

  useEffect(() => {
    if (!open) return;
    closeBtn.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [open]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key !== "Tab") return;
    const first = closeBtn.current; const last = lastLink.current;
    if (!first || !last) return;
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  const drawer = (
    <div className="fixed inset-0 z-[70] flex justify-end bg-black/50" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <aside role="dialog" aria-modal="true" aria-labelledby="help-title" onKeyDown={onKey} className="clay clay-float flex h-full w-full max-w-md flex-col gap-5 overflow-y-auto rounded-none p-5 sm:rounded-l-[28px] sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-caption font-semibold text-dash-text-3">About this page</p>
            <h2 id="help-title" className="text-h3 font-bold text-dash-text">{help.title}</h2>
          </div>
          <button ref={closeBtn} type="button" onClick={close} aria-label="Close help" className="clay clay-press inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-dash-text-2 hover:text-dash-text">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <p className="text-body text-dash-text-2">{help.what}</p>
        <ol className="flex flex-col gap-2.5">
          {help.steps.map((s, i) => (
            <li key={s} className="flex gap-3 text-body-sm text-dash-text">
              <span aria-hidden="true" className="clay-well grid h-7 w-7 shrink-0 place-items-center rounded-full text-caption font-bold text-dash-text-2">{i + 1}</span>
              <span className="pt-0.5">{s}</span>
            </li>
          ))}
        </ol>

        <section aria-labelledby="legend-title" className="clay-soft rounded-[22px] p-4">
          <h3 id="legend-title" className="mb-3 text-body-sm font-semibold text-dash-text">What the status words mean</h3>
          <ul className="flex flex-col gap-2.5">
            {LEGEND.map((k) => (
              <li key={k} className="flex flex-col gap-1">
                <span><StatusBadge label={STATUS_LABEL[k] ?? k} tone={statusTone(k)} /></span>
                <span className="text-caption text-dash-text-2">{NEXT_ACTION[k]}</span>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="keys-title">
          <h3 id="keys-title" className="mb-2 text-body-sm font-semibold text-dash-text">Shortcuts</h3>
          <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 text-body-sm text-dash-text-2">
            <dt><kbd className="rounded-md bg-dash-well px-2 py-0.5 text-caption font-semibold">/</kbd></dt><dd>Jump to a page</dd>
            <dt><kbd className="rounded-md bg-dash-well px-2 py-0.5 text-caption font-semibold">Ctrl K</kbd></dt><dd>Same, from anywhere</dd>
            <dt><kbd className="rounded-md bg-dash-well px-2 py-0.5 text-caption font-semibold">Esc</kbd></dt><dd>Close a window</dd>
          </dl>
        </section>

        <Link ref={lastLink} href={supportHref} onClick={() => setOpen(false)} className="clay clay-press mt-auto inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-full px-5 text-body-sm font-semibold text-dash-text">
          Still stuck? Contact support
        </Link>
      </aside>
    </div>
  );

  return (
    <>
      <button ref={trigger} type="button" onClick={openIt} aria-label="Help for this page" aria-haspopup="dialog" className="clay clay-press inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-dash-text-2 hover:text-dash-text">
        <CircleHelp className="h-[18px] w-[18px]" aria-hidden="true" />
      </button>
      {open && root ? createPortal(drawer, root) : null}
    </>
  );
}
