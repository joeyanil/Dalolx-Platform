import { greetingFor } from "@/lib/greeting";
import { CountUp } from "@/components/dashboard/ui/CountUp";
import { Reveal } from "@/components/dashboard/ui/Reveal";
import { Banknote, Building2, FolderKanban, ShieldAlert, Wallet } from "lucide-react";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { ChecklistCard, type ChecklistStep } from "@/components/dashboard/ui/ChecklistCard";
import { KpiCard } from "@/components/dashboard/ui/KpiCard";
import { PipelineBar, type PipelineSegment } from "@/components/dashboard/ui/PipelineBar";
import { SectionHeader } from "@/components/dashboard/ui/SectionHeader";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { formatMoney, relativeDays } from "@/lib/project-status";

// The owner's first screen: money, work in flight and anything that is waiting on a decision, then the most recent security events.
export default async function OwnerOverviewPage() {
  const supabase = await createServerSupabaseClient();
  const [
    { count: projectCount, error: e1 }, { count: activeCount, error: e2 }, { count: orgCount, error: e3 }, { count: pendingPayments, error: e4 },
    { data: statuses }, { data: verified }, { data: invoices }, { count: openDisputes }, { data: events },
  ] = await Promise.all([
    supabase.from("projects").select("id", { count: "exact", head: true }),
    supabase.from("projects").select("id", { count: "exact", head: true }).eq("status", "in_progress"),
    supabase.from("organizations").select("id", { count: "exact", head: true }).eq("kind", "client"),
    supabase.from("payments").select("id", { count: "exact", head: true }).eq("status", "submitted"),
    supabase.from("projects").select("status").limit(1000),
    supabase.from("payments").select("amount, currency").eq("status", "verified"),
    supabase.from("invoices").select("amount, currency").in("status", ["issued", "partially_paid"]),
    supabase.from("disputes").select("id", { count: "exact", head: true }).eq("status", "open"),
    supabase.from("audit_logs").select("id, action, created_at").order("created_at", { ascending: false }).limit(5),
  ]);
  if (e1 || e2 || e3 || e4) throw new Error("Could not load the owner overview.");

  const { data: { user } } = await supabase.auth.getUser();
  const [{ data: profile }, { count: serviceCount }, { count: publishedCount }] = await Promise.all([
    user ? supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("services").select("id", { count: "exact", head: true }),
    supabase.from("site_content").select("key", { count: "exact", head: true }).not("published_at", "is", null),
  ]);
  const steps: ChecklistStep[] = [
    { label: "Set your display name", hint: "It is what the team sees next to your actions.", href: "/owner/settings", done: Boolean(profile?.display_name), cta: "Open settings" },
    { label: "Fill the services catalogue", hint: "What you add shows on the public Services page straight away.", href: "/owner/services", done: (serviceCount ?? 0) > 0, cta: "Add services" },
    { label: "Publish your legal documents", hint: "The starter drafts are not public until a lawyer has reviewed and you publish them.", href: "/owner/content", done: (publishedCount ?? 0) > 0, cta: "Open content" },
  ];

  const sum = (rows: { amount: unknown; currency: string }[] | null) => {
    const m = new Map<string, number>();
    for (const r of rows ?? []) m.set(r.currency, (m.get(r.currency) ?? 0) + Number(r.amount));
    return m.size === 0 ? "None yet" : [...m.entries()].map(([c, a]) => formatMoney(a, c)).join(" + ");
  };
  // One currency counts up; several stay as text so no figure is ever merged or converted.
  const money = (rows: { amount: unknown; currency: string }[] | null) => {
    const cur = new Set((rows ?? []).map((r) => r.currency));
    if (cur.size !== 1) return sum(rows);
    const [c] = [...cur];
    return <CountUp value={(rows ?? []).reduce((t, r) => t + Number(r.amount), 0)} decimals={2} prefix={`${c} `} />;
  };
  const n = (list: string[]) => (statuses ?? []).filter((r) => list.includes(r.status)).length;
  const pipeline: PipelineSegment[] = [
    { key: "request", label: "Requests", count: n(["submitted", "under_review", "consultation"]), tone: "info" },
    { key: "quote", label: "Quotes", count: n(["quote_sent", "awaiting_approval", "approved", "deposit_pending"]), tone: "warning" },
    { key: "build", label: "In build", count: n(["in_progress", "milestone_review", "revision_requested", "milestone_approved"]), tone: "success" },
    { key: "hold", label: "On hold / dispute", count: n(["on_hold", "disputed"]), tone: "error" },
    { key: "done", label: "Done", count: n(["completed", "closed"]), tone: "neutral" },
  ];

  return (
    <div className="clay-stagger flex flex-col gap-8">
      <PageHeader title={`${greetingFor(new Date().getHours())}${profile?.display_name ? `, ${profile.display_name.split(" ")[0]}` : ""}`} description={(pendingPayments ?? 0) + (openDisputes ?? 0) > 0 ? `${(pendingPayments ?? 0) > 0 ? `${pendingPayments} ${pendingPayments === 1 ? "payment needs" : "payments need"} verifying` : ""}${(pendingPayments ?? 0) > 0 && (openDisputes ?? 0) > 0 ? " and " : ""}${(openDisputes ?? 0) > 0 ? `${openDisputes} ${openDisputes === 1 ? "dispute is" : "disputes are"} open` : ""}. Everything else is running.` : "Nothing is waiting on you. Money, work in flight and the latest activity are below."} />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        <KpiCard label="Verified revenue" value={<span className="text-h3">{money(verified)}</span>} icon={<Banknote className="h-5 w-5" />} href="/owner/financial" />
        <KpiCard label="Invoiced, not yet paid" value={<span className="text-h3">{money(invoices)}</span>} icon={<Wallet className="h-5 w-5" />} href="/owner/financial" />
        <KpiCard label="Payments to verify" value={pendingPayments ?? 0} icon={<Wallet className="h-5 w-5" />} href="/team/payments" tone={(pendingPayments ?? 0) > 0 ? "attention" : "default"} />
        <KpiCard label="Projects" value={projectCount ?? 0} hint={`${activeCount ?? 0} in progress`} icon={<FolderKanban className="h-5 w-5" />} href="/team/projects" />
        <KpiCard label="Client organizations" value={orgCount ?? 0} icon={<Building2 className="h-5 w-5" />} href="/team/clients" />
        <KpiCard label="Open disputes" value={openDisputes ?? 0} icon={<ShieldAlert className="h-5 w-5" />} href="/team/projects?status=disputed" tone={(openDisputes ?? 0) > 0 ? "attention" : "default"} />
      </div>

      <Reveal><section aria-label="Pipeline" className="clay p-5 sm:p-6">
        <SectionHeader title="Pipeline" hint="All projects, by stage" />
        <PipelineBar segments={pipeline} label="Projects by stage" />
      </section></Reveal>

      <Reveal><section aria-label="Recent security events">
        <SectionHeader title="Latest activity" hint="From the audit log" href="/owner/audit-logs" />
        {(events ?? []).length === 0 ? (
          <p className="clay-well p-5 text-body-sm text-dash-text-2">Nothing recorded yet. Sign-ins, role changes and money movements are logged here as they happen.</p>
        ) : (
          <ul className="clay divide-y divide-dash-line/60 p-2">
            {(events ?? []).map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl p-3">
                <span className="text-body-sm text-dash-text">{e.action.replace(/_/g, " ").toLowerCase()}</span>
                <StatusBadge label={relativeDays(e.created_at)} tone="neutral" />
              </li>
            ))}
          </ul>
        )}
      </section></Reveal>

      <ChecklistCard title="Getting started" steps={steps} />
    </div>
  );
}
