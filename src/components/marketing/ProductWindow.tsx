"use client";

import { Check, FileText, Flag, FolderOpen, LayoutDashboard, MessageSquare, Upload, Wallet, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

/**
 * A working illustration of the client project page, drawn for the landing hero. Everything in it is an example (labelled so),
 * and every part mirrors something the real portal does: approve a milestone, message the team, share files, send a payment
 * proof as a screenshot. It cycles through its four views on its own until the visitor touches it, and every control works.
 * Only transform and opacity animate; under reduced motion nothing moves by itself.
 */
type TabId = "milestones" | "messages" | "files" | "payments";
const TABS: { id: TabId; label: string; icon: LucideIcon }[] = [
  { id: "milestones", label: "Milestones", icon: Flag },
  { id: "messages", label: "Messages", icon: MessageSquare },
  { id: "files", label: "Files", icon: FolderOpen },
  { id: "payments", label: "Payments", icon: Wallet },
];

const EMBER = "text-[#F26B45]";

export function ProductWindow({ className }: { className?: string }) {
  const [tab, setTab] = useState<TabId>("milestones");
  const [touched, setTouched] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setVisible(!!e?.isIntersecting), { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (touched || !visible) return;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const t = window.setTimeout(() => setTab((cur) => TABS[(TABS.findIndex((x) => x.id === cur) + 1) % TABS.length]?.id ?? cur), 6500);
    return () => window.clearTimeout(t);
  }, [tab, touched, visible]);

  function pick(id: TabId) {
    setTouched(true);
    setTab(id);
  }

  function onKey(e: React.KeyboardEvent) {
    const i = TABS.findIndex((x) => x.id === tab);
    const next = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : null;
    if (next === null) return;
    e.preventDefault();
    const t = TABS[(next + TABS.length) % TABS.length];
    if (!t) return;
    pick(t.id);
    document.getElementById(`pw-tab-${t.id}`)?.focus();
  }

  return (
    <div ref={rootRef} className={cn("overflow-hidden rounded-2xl border border-white/10 bg-[#141418] text-left text-[#F6F4EF] shadow-[0_40px_80px_-30px_rgba(0,0,0,0.9),0_0_0_1px_rgba(255,255,255,0.03)]", className)}>
      {/* window chrome */}
      <div className="flex items-center gap-3 border-b border-white/10 bg-[#101014] px-4 py-3">
        <span className="flex gap-1.5" aria-hidden="true">
          <span className="h-2.5 w-2.5 rounded-full bg-white/15" /><span className="h-2.5 w-2.5 rounded-full bg-white/15" /><span className="h-2.5 w-2.5 rounded-full bg-white/15" />
        </span>
        <p className="min-w-0 flex-1 truncate text-center text-xs font-medium text-[#9A9893]">Ordering app for a bakery</p>
        <span className="rounded-full border border-dashed border-white/25 px-2.5 py-0.5 text-[11px] font-medium text-[#B9B7B0]">Example project</span>
      </div>

      <div className="grid sm:grid-cols-[11rem_1fr]">
        {/* sidebar (tabs on small screens become a pill row above the panel) */}
        <aside className="hidden border-r border-white/10 bg-[#111115] p-3 sm:block" aria-hidden="true">
          <p className="mb-2 flex items-center gap-2 px-2 text-xs font-semibold text-[#F6F4EF]"><LayoutDashboard className="h-3.5 w-3.5" /> Project</p>
          {TABS.map(({ id, label, icon: Icon }) => (
            <p key={id} className={cn("flex items-center gap-2 rounded-lg px-2 py-2 text-xs font-medium transition-colors duration-300", tab === id ? "bg-white/10 text-[#F6F4EF]" : "text-[#8C8A84]")}>
              <Icon className={cn("h-3.5 w-3.5", tab === id && EMBER)} /> {label}
            </p>
          ))}
        </aside>

        <div className="min-w-0">
          <div role="tablist" aria-label="Project page views" onKeyDown={onKey} className="flex gap-1.5 overflow-x-auto border-b border-white/10 px-3 py-2.5">
            {TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                id={`pw-tab-${id}`}
                role="tab"
                type="button"
                aria-selected={tab === id}
                aria-controls="pw-panel"
                tabIndex={tab === id ? 0 : -1}
                onClick={() => pick(id)}
                className={cn(
                  "inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-[background-color,color,transform] duration-200 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F26B45]",
                  tab === id ? "bg-[#F6F4EF] text-[#16161A]" : "text-[#B9B7B0] hover:bg-white/10 hover:text-[#F6F4EF]",
                )}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" /> {label}
              </button>
            ))}
          </div>

          <div id="pw-panel" role="tabpanel" aria-labelledby={`pw-tab-${tab}`} className="min-h-[21rem] p-4 sm:p-5">
            <div key={tab} className="pw-in">
              {tab === "milestones" && <Milestones onTouch={() => setTouched(true)} />}
              {tab === "messages" && <Messages />}
              {tab === "files" && <Files />}
              {tab === "payments" && <Payments />}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Milestones({ onTouch }: { onTouch: () => void }) {
  const [state, setState] = useState<"review" | "approved" | "changes">("review");
  const done = state === "approved" ? 3 : 2;
  const pct = Math.round((done / 4) * 100);
  const rows: { name: string; note: string; status: "done" | "review" | "next" }[] = [
    { name: "Design approved", note: "Approved by you", status: "done" },
    { name: "Ordering flow", note: "Approved by you", status: "done" },
    { name: "Payments and receipts", note: state === "approved" ? "Approved by you" : state === "changes" ? "Changes requested. The team has been told." : "Waiting for your review", status: state === "approved" ? "done" : "review" },
    { name: "Launch", note: "Starts after the last approval", status: "next" },
  ];
  return (
    <div>
      <div className="flex items-end justify-between">
        <p className="text-sm font-semibold">Where the project stands</p>
        <p className="text-sm tabular-nums text-[#B9B7B0]"><span className="font-bold text-[#F6F4EF]">{pct}%</span> done</p>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Project progress">
        <div className={cn("h-full origin-left rounded-full bg-[#F26B45] transition-transform duration-700 ease-out", pct === 75 ? "scale-x-75" : "scale-x-50")} />
      </div>
      <ol className="mt-4 space-y-2">
        {rows.map((r, i) => (
          <li key={r.name} className={cn("pw-row flex items-center gap-3 rounded-xl border p-3 transition-colors duration-300", r.status === "review" ? "border-[#F26B45]/40 bg-[#F26B45]/[0.07]" : "border-white/10 bg-white/[0.03]")} data-i={i}>
            <span aria-hidden="true" className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full text-[#16161A] transition-colors duration-300", r.status === "done" ? "bg-[#F26B45]" : r.status === "review" ? "border-2 border-[#F26B45]" : "border-2 border-white/20")}>
              {r.status === "done" && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{r.name}</span>
              <span className="block truncate text-xs text-[#9A9893]">{r.note}</span>
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-4 flex min-h-[44px] flex-wrap items-center gap-2">
        {state === "review" ? (
          <>
            <button type="button" onClick={() => { onTouch(); setState("approved"); }} className="inline-flex min-h-[44px] cursor-pointer items-center rounded-full bg-[#F26B45] px-5 text-xs font-bold text-[#16161A] transition-[transform,background-color] duration-150 hover:bg-[#F58463] active:scale-95">Approve</button>
            <button type="button" onClick={() => { onTouch(); setState("changes"); }} className="inline-flex min-h-[44px] cursor-pointer items-center rounded-full border border-white/20 px-5 text-xs font-semibold text-[#F6F4EF] transition-[transform,background-color] duration-150 hover:bg-white/10 active:scale-95">Ask for changes</button>
          </>
        ) : (
          <>
            <p role="status" className="pw-in text-xs font-medium text-[#F6F4EF]">{state === "approved" ? "Approved. The team starts the next step." : "Sent. You will see the reply in Messages."}</p>
            <button type="button" onClick={() => { onTouch(); setState("review"); }} className={cn("inline-flex min-h-[44px] cursor-pointer items-center rounded-full px-3 text-xs font-semibold underline underline-offset-4", EMBER)}>Try again</button>
          </>
        )}
      </div>
    </div>
  );
}

function Messages() {
  return (
    <div className="flex min-h-[18rem] flex-col justify-end gap-2.5 text-sm">
      <p className="pw-row max-w-[85%] self-start rounded-2xl rounded-bl-md border border-white/10 bg-white/[0.05] px-3.5 py-2" data-i="0">The payments step is ready for your review.</p>
      <p className="pw-row max-w-[85%] self-end rounded-2xl rounded-br-md bg-[#F26B45] px-3.5 py-2 font-medium text-[#16161A]" data-i="1">Looks good. Can the receipt show the branch name?</p>
      <p className="pw-row max-w-[85%] self-start rounded-2xl rounded-bl-md border border-white/10 bg-white/[0.05] px-3.5 py-2" data-i="2">Yes, done. Check it and approve when ready.</p>
      <p className="pw-row flex w-fit items-center gap-1 self-start rounded-2xl rounded-bl-md border border-white/10 bg-white/[0.05] px-3.5 py-3" data-i="3" aria-label="The team is typing">
        <span className="pw-dot h-1.5 w-1.5 rounded-full bg-[#B9B7B0]" /><span className="pw-dot h-1.5 w-1.5 rounded-full bg-[#B9B7B0] [animation-delay:150ms]" /><span className="pw-dot h-1.5 w-1.5 rounded-full bg-[#B9B7B0] [animation-delay:300ms]" />
      </p>
      <p className="mt-1 rounded-xl border border-white/10 px-3.5 py-3 text-xs text-[#8C8A84]">Write a message to the team…</p>
    </div>
  );
}

function Files() {
  const files = [
    ["Design-v3.pdf", "Shared by the team"],
    ["Brand-kit.zip", "Shared by you"],
    ["Contract.pdf", "Signed by both sides"],
  ];
  return (
    <div>
      <p className="text-sm font-semibold">Files for this project</p>
      <ul className="mt-3 space-y-2">
        {files.map(([n, by], i) => (
          <li key={n} className="pw-row flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 transition-colors duration-200 hover:bg-white/[0.07]" data-i={i}>
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white/[0.07]"><FileText className={cn("h-4 w-4", EMBER)} aria-hidden="true" /></span>
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{n}</span><span className="block text-xs text-[#9A9893]">{by}</span></span>
          </li>
        ))}
      </ul>
      <p className="pw-row mt-3 flex items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 px-3 py-5 text-xs font-medium text-[#B9B7B0]" data-i="3"><Upload className="h-4 w-4" aria-hidden="true" /> Drop a file here to share it</p>
    </div>
  );
}

function Payments() {
  const steps = [
    ["Screenshot sent", "You upload the bank or Telebirr screenshot. That is all we need.", true],
    ["We check it", "A person on the team matches it to the invoice.", true],
    ["Marked as paid", "You get a notification and the milestone moves on.", false],
  ] as const;
  return (
    <div>
      <p className="text-sm font-semibold">Paying for a milestone</p>
      <div className="mt-3 flex flex-wrap gap-2" aria-label="Ways to pay">
        {["Bank (CBE)", "Telebirr", "USDT", "Payoneer"].map((m, i) => (
          <span key={m} className={cn("rounded-full border px-3 py-1 text-xs font-semibold", i === 1 ? "border-[#F26B45] bg-[#F26B45]/10 text-[#F6F4EF]" : "border-white/15 text-[#B9B7B0]")}>{m}</span>
        ))}
      </div>
      <ol className="mt-4 space-y-3">
        {steps.map(([t, d, on], i) => (
          <li key={t} className="pw-row flex gap-3" data-i={i}>
            <span className={cn("mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-[#16161A]", on ? "bg-[#F26B45]" : "border-2 border-white/20")} aria-hidden="true">{on && <Check className="h-3.5 w-3.5" strokeWidth={3} />}</span>
            <span><span className="block text-sm font-medium">{t}</span><span className="block text-xs leading-relaxed text-[#9A9893]">{d}</span></span>
          </li>
        ))}
      </ol>
    </div>
  );
}
