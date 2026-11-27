import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { KpiCard } from "@/components/dashboard/ui/KpiCard";
import { SectionHeader } from "@/components/dashboard/ui/SectionHeader";
import { DataTable } from "@/components/dashboard/ui/DataTable";
import { formatDate, formatMoney } from "@/lib/project-status";
import { EmptyState } from "@/components/foundations/EmptyState";
import type { Tone } from "@/lib/project-status";
import { ExportCsvLink } from "@/components/dashboard/ExportCsvLink";
import { DollarSign, FileClock, Undo2 } from "lucide-react";

const INVOICE_TONE: Record<string, Tone> = {
  issued: "warning",
  partially_paid: "warning",
  paid: "success",
  void: "neutral",
};

// Master Spec §8.3: "Financial reporting | Full financial view | Revenue,
// outstanding invoices, refund history | Export" — previously had no route
// or page at all (only the team-side Reports page existed, a narrower
// operational-metrics view, not a full financial view).
export default async function OwnerFinancialReportingPage() {
  const supabase = await createServerSupabaseClient();

  const [{ data: verifiedPayments, error: paymentsError }, { data: outstandingInvoices, error: invoicesError }, { data: refunds, error: refundsError }] = await Promise.all([
    supabase.from("payments").select("amount, currency").eq("status", "verified"),
    supabase
      .from("invoices")
      .select("id, amount, currency, status, due_at, projects(title)")
      .in("status", ["issued", "partially_paid"])
      .order("due_at", { ascending: true }),
    supabase
      .from("refunds")
      // A payment belongs to a project through the invoices it was allocated to (payments has no project_id of its own).
      .select("id, amount, reason, created_at, payments(currency, payment_allocations(invoices(projects(title))))")
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  if (paymentsError || invoicesError || refundsError) throw new Error("Could not load financial reporting.");

  const revenueByCurrency = new Map<string, number>();
  for (const p of verifiedPayments ?? []) {
    revenueByCurrency.set(p.currency, (revenueByCurrency.get(p.currency) ?? 0) + Number(p.amount));
  }
  const refundTotalByCurrency = new Map<string, number>();
  for (const r of refunds ?? []) {
    const currency = (r.payments as unknown as { currency: string } | null)?.currency ?? "USD";
    refundTotalByCurrency.set(currency, (refundTotalByCurrency.get(currency) ?? 0) + Number(r.amount));
  }

  const outstandingByCurrency = new Map<string, number>();
  for (const i of outstandingInvoices ?? []) outstandingByCurrency.set(i.currency, (outstandingByCurrency.get(i.currency) ?? 0) + Number(i.amount));
  const money = (m: Map<string, number>) => (m.size === 0 ? "None yet" : [...m.entries()].map(([c, a]) => formatMoney(a, c)).join(" · "));

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Financial reporting" description="What came in, what is still owed, and what went back out. Each currency is shown on its own and never converted." actions={<ExportCsvLink href="/api/financial/export" />} />

      <div className="clay-stagger grid gap-4 sm:grid-cols-3">
        <KpiCard label="Verified revenue" value={<span className="text-h3">{money(revenueByCurrency)}</span>} icon={<DollarSign className="h-5 w-5" />} hint="Payments a team member verified" />
        <KpiCard label="Invoiced, not yet paid" value={<span className="text-h3">{money(outstandingByCurrency)}</span>} icon={<FileClock className="h-5 w-5" />} hint={`${outstandingInvoices?.length ?? 0} open invoices`} tone={(outstandingInvoices?.length ?? 0) > 0 ? "attention" : "default"} />
        <KpiCard label="Refunded (last 50)" value={<span className="text-h3">{money(refundTotalByCurrency)}</span>} icon={<Undo2 className="h-5 w-5" />} hint={`${refunds?.length ?? 0} refunds`} />
      </div>

      <section>
        <SectionHeader title="Outstanding invoices" hint="Oldest due date first" />
        {!outstandingInvoices || outstandingInvoices.length === 0 ? (
          <EmptyState title="No outstanding invoices" description="Everything issued has been paid. An invoice appears here the moment it is issued and stays until it is settled." />
        ) : (
          <DataTable
            caption="Outstanding invoices"
            pageSize={10}
            columns={[
              { key: "project", label: "Project", sortable: true },
              { key: "amount", label: "Amount", sortable: true, align: "right", mono: true },
              { key: "due", label: "Due", sortable: true },
              { key: "status", label: "Status", sortable: true },
            ]}
            rows={outstandingInvoices.map((inv) => ({
              id: inv.id as string,
              cells: {
                project: { text: (inv.projects as unknown as { title: string } | null)?.title ?? "-" },
                amount: { text: formatMoney(Number(inv.amount), inv.currency), sort: Number(inv.amount) },
                due: { text: inv.due_at ? formatDate(inv.due_at) : "", sort: inv.due_at ? Date.parse(inv.due_at) : 0 },
                status: { text: inv.status.replace(/_/g, " "), badge: INVOICE_TONE[inv.status] ?? "neutral" },
              },
            }))}
            filterKey="status"
            filterLabel="Filter by status"
            sortKey="due"
            sortDir="asc"
            emptyText="No invoices match."
          />
        )}
      </section>

      <section>
        <SectionHeader title="Refund history" hint="Latest 50" />
        {!refunds || refunds.length === 0 ? (
          <EmptyState title="No refunds issued" description="No money has gone back to a client. A refund shows here with its reason once a founder issues one." />
        ) : (
          <DataTable
            caption="Refund history"
            pageSize={10}
            columns={[
              { key: "when", label: "Date", sortable: true },
              { key: "project", label: "Project", sortable: true },
              { key: "amount", label: "Amount", sortable: true, align: "right", mono: true },
              { key: "reason", label: "Reason" },
            ]}
            rows={refunds.map((r) => {
              const payment = r.payments as unknown as { currency: string; payment_allocations: { invoices: { projects: { title: string } | null } | null }[] } | null;
              return {
                id: r.id as string,
                cells: {
                  when: { text: formatDate(r.created_at), sort: Date.parse(r.created_at) },
                  project: { text: payment?.payment_allocations?.[0]?.invoices?.projects?.title ?? "-" },
                  amount: { text: formatMoney(Number(r.amount), payment?.currency ?? "USD"), sort: Number(r.amount) },
                  reason: { text: r.reason ?? "" },
                },
              };
            })}
            sortKey="when"
            sortDir="desc"
            emptyText="No refunds match."
          />
        )}
      </section>
    </div>
  );
}
