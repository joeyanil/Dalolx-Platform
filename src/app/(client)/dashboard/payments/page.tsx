import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckCircle2, Receipt } from "lucide-react";
import { getUserContext } from "@/server/auth/user-context";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { EmptyState } from "@/components/foundations/EmptyState";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { PaymentSubmitForm } from "@/components/dashboard/PaymentSubmitForm";
import { KpiCard } from "@/components/dashboard/ui/KpiCard";
import { Reveal } from "@/components/dashboard/ui/Reveal";
import { Tick } from "@/components/dashboard/ui/Tick";
import { SectionHeader } from "@/components/dashboard/ui/SectionHeader";
import { formatDate, formatMoney, relativeDays } from "@/lib/project-status";

const STATUS_TONE: Record<string, "neutral" | "success" | "warning" | "error" | "info"> = { submitted: "info", verified: "success", rejected: "error" };
const STATUS_LABEL: Record<string, string> = { submitted: "Waiting for verification", verified: "Verified", rejected: "Rejected" };
const METHOD_LABEL: Record<string, string> = { cbe: "Bank transfer (CBE)", telebirr: "Telebirr", usdt_trc20: "USDT (TRC20)", payoneer: "Payoneer" };

// What a client needs from this page, in order: what do I owe, how do I pay it, did my payment arrive.
export default async function ClientPaymentsPage() {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login?next=/dashboard/payments");
  if (!ctx.organizationId) {
    return (
      <div className="flex flex-col gap-8">
        <PageHeader title="Payments" />
        <EmptyState icon={<Receipt className="h-6 w-6" />} title="Nothing to pay yet" description="Payments appear here once you have a project with a quote. Start your first request to get going." action={<Link href="/dashboard/projects/new" className="text-body-sm font-semibold text-dash-accent-ink underline">Start your first request</Link>} />
      </div>
    );
  }

  const supabase = await createServerSupabaseClient();
  const [{ data: payments, error }, { data: invoices }] = await Promise.all([
    supabase.from("payments").select("id, amount, currency, method, status, rejected_reason, submitted_at, verified_at").order("submitted_at", { ascending: false }),
    supabase.from("invoices").select("id, amount, currency, status, due_at, projects(title)").in("status", ["issued", "partially_paid"]).order("due_at", { ascending: true }),
  ]);
  if (error) throw new Error("Could not load your payments.");

  const totalsBy = (rows: { amount: unknown; currency: string }[]) => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(r.currency, (m.get(r.currency) ?? 0) + Number(r.amount));
    return m.size === 0 ? "None" : [...m.entries()].map(([c, a]) => formatMoney(a, c)).join(" + ");
  };
  const due = invoices ?? [];
  const waiting = (payments ?? []).filter((p) => p.status === "submitted");
  const verified = (payments ?? []).filter((p) => p.status === "verified");
  const rejected = (payments ?? []).filter((p) => p.status === "rejected");
  const needsProof = due.length > 0 || rejected.length > 0;

  return (
    <div className="clay-stagger flex flex-col gap-8">
      <PageHeader title="Payments" description={due.length > 0 ? "Pay the invoice below, then send us the proof. We'll confirm once it arrives." : waiting.length > 0 ? "Thanks. We're checking your payment against the account and will confirm it here." : (payments?.length ?? 0) > 0 ? "You're all paid up. Every payment you've sent is listed below." : "When an invoice is issued, it shows up here with the ways you can pay."} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard label="Due now" value={<span className="text-h3">{totalsBy(due)}</span>} hint={due.length ? `${due.length} open invoice${due.length === 1 ? "" : "s"}` : "Nothing to pay"} icon={<Receipt className="h-5 w-5" />} tone={due.length ? "attention" : "default"} />
        <KpiCard label="Waiting for verification" value={<span className="text-h3">{totalsBy(waiting)}</span>} hint={waiting.length ? "We'll confirm it soon" : "All caught up"} icon={<CheckCircle2 className="h-5 w-5" />} />
        <KpiCard label="Paid and verified" value={<span className="text-h3">{totalsBy(verified)}</span>} icon={<CheckCircle2 className="h-5 w-5" />} />
      </div>

      {due.length > 0 && (
        <section aria-label="Invoices to pay">
          <SectionHeader title="Invoices to pay" hint="Pay each one, then send us the proof below." />
          <ul className="clay-stagger flex flex-col gap-3">
            {due.map((i) => (
              <li key={i.id} className="clay clay-lift flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
                <div className="min-w-0">
                  <p className="text-h4 font-bold tabular-nums text-dash-text">{formatMoney(Number(i.amount), i.currency)}</p>
                  <p className="truncate text-caption text-dash-text-2">{(i.projects as unknown as { title: string } | null)?.title ?? "Project"}</p>
                </div>
                <div className="flex items-center gap-3">
                  {i.due_at && <p className="text-caption text-dash-text-2">Due {formatDate(i.due_at)} ({relativeDays(i.due_at)})</p>}
                  <a href="#submit-payment" className="clay-accent clay-press inline-flex min-h-[44px] cursor-pointer items-center rounded-full px-5 text-body-sm font-semibold">I&apos;ve paid this</a>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {rejected.length > 0 && (
        <p role="status" className="clay-well rounded-2xl border border-dash-crit/40 px-4 py-3 text-body-sm text-dash-text">
          {rejected.length === 1 ? "One payment" : `${rejected.length} payments`} couldn&apos;t be verified. The reason is shown in your history. Send the proof again below and we&apos;ll re-check it.
        </p>
      )}

      <section id="submit-payment" aria-labelledby="submit-title" className="clay scroll-mt-24 p-5 sm:p-6">
        <details open={needsProof} className="group">
          <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 rounded-xl">
            <span>
              <span id="submit-title" className="block text-h4 font-semibold text-dash-text">Send us your payment proof</span>
              <span className="mt-1 block max-w-xl text-body-sm text-dash-text-2">Paid by bank transfer, mobile money or crypto? Enter the details and attach a screenshot. We check it against the account and mark it verified.</span>
            </span>
            <span aria-hidden="true" className="clay-well grid h-9 w-9 shrink-0 place-items-center rounded-full text-dash-text-2 transition-transform duration-300 group-open:rotate-45">+</span>
          </summary>
          <div className="mt-5"><PaymentSubmitForm organizationId={ctx.organizationId} /></div>
        </details>
      </section>

      <Reveal><section aria-label="Payment history">
        <SectionHeader title="History" />
        {!payments || payments.length === 0 ? (
          <EmptyState icon={<Receipt className="h-6 w-6" />} title="No payments yet" description="Once you send a payment, it appears here and you can follow it from sent, to being checked, to verified." />
        ) : (
          <ul className="clay divide-y divide-dash-line/60 p-2">
            {payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3 sm:p-4">
                <div className="min-w-0">
                  <p className="text-body font-semibold tabular-nums text-dash-text">{formatMoney(Number(p.amount), p.currency)}</p>
                  <p className="text-caption text-dash-text-2">{METHOD_LABEL[p.method] ?? p.method.replace(/_/g, " ")}, sent {formatDate(p.submitted_at)}{p.verified_at ? `, verified ${formatDate(p.verified_at)}` : ""}</p>
                  {p.status === "rejected" && p.rejected_reason && <p className="mt-1 text-caption text-dash-crit">Reason: {p.rejected_reason}</p>}
                  {p.status === "rejected" && <Link href="#submit-payment" className="mt-1 inline-flex min-h-[44px] items-center text-caption font-semibold text-dash-accent hover:underline">Send the proof again</Link>}
                </div>
                <span className="inline-flex items-center gap-2">{p.status === "verified" && <Tick className="h-5 w-5 text-dash-good" />}<StatusBadge label={STATUS_LABEL[p.status] ?? p.status} tone={STATUS_TONE[p.status] ?? "neutral"} /></span>
              </li>
            ))}
          </ul>
        )}
      </section></Reveal>
    </div>
  );
}
