import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { Card } from "@/components/foundations/Card";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { EmptyState } from "@/components/foundations/EmptyState";
import { ExportCsvLink } from "@/components/dashboard/ExportCsvLink";
import { DollarSign } from "lucide-react";

const INVOICE_TONE: Record<string, "neutral" | "success" | "warning" | "error" | "info"> = {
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
      .select("id, amount, reason, created_at, payments(currency, projects(title))")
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

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Financial reporting" description="Revenue, outstanding invoices, and refund history." actions={<ExportCsvLink href="/api/financial/export" />} />

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <div className="flex items-center gap-2 text-text-tertiary">
            <DollarSign className="h-4 w-4" aria-hidden="true" />
            <p className="text-caption">Verified revenue</p>
          </div>
          {revenueByCurrency.size === 0 ? (
            <p className="mt-2 text-body-sm text-text-tertiary">No verified payments yet.</p>
          ) : (
            <div className="mt-2 flex flex-col gap-1">
              {[...revenueByCurrency.entries()].map(([currency, amount]) => (
                <p key={currency} className="text-h3 font-semibold text-text-primary dark:text-text-primary-dark">
                  {amount.toLocaleString(undefined, { style: "currency", currency })}
                </p>
              ))}
            </div>
          )}
        </Card>
        <Card>
          <p className="text-caption text-text-tertiary">Refunded (last 50)</p>
          {refundTotalByCurrency.size === 0 ? (
            <p className="mt-2 text-body-sm text-text-tertiary">No refunds issued.</p>
          ) : (
            <div className="mt-2 flex flex-col gap-1">
              {[...refundTotalByCurrency.entries()].map(([currency, amount]) => (
                <p key={currency} className="text-h3 font-semibold text-text-primary dark:text-text-primary-dark">
                  {amount.toLocaleString(undefined, { style: "currency", currency })}
                </p>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div>
        <h2 className="text-h4 font-medium text-text-primary dark:text-text-primary-dark">Outstanding invoices</h2>
        {!outstandingInvoices || outstandingInvoices.length === 0 ? (
          <div className="mt-4">
            <EmptyState title="No outstanding invoices" description="Issued or partially-paid invoices will show up here." />
          </div>
        ) : (
          <div className="mt-4 divide-y divide-border-subtle border-t border-border-subtle dark:divide-border-subtle-dark dark:border-border-subtle-dark">
            {outstandingInvoices.map((inv) => (
              <div key={inv.id} className="flex items-center justify-between gap-4 py-3">
                <div>
                  <p className="text-body-sm font-medium text-text-primary dark:text-text-primary-dark">
                    {(inv.projects as unknown as { title: string } | null)?.title ?? "—"}
                  </p>
                  <p className="text-caption text-text-tertiary">
                    {Number(inv.amount).toLocaleString(undefined, { style: "currency", currency: inv.currency })}
                    {inv.due_at && <> · due {new Date(inv.due_at).toLocaleDateString()}</>}
                  </p>
                </div>
                <StatusBadge label={inv.status.replace(/_/g, " ")} tone={INVOICE_TONE[inv.status] ?? "neutral"} />
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <h2 className="text-h4 font-medium text-text-primary dark:text-text-primary-dark">Refund history</h2>
        {!refunds || refunds.length === 0 ? (
          <div className="mt-4">
            <EmptyState title="No refunds issued" description="Refunds will show up here once one is issued against a payment." />
          </div>
        ) : (
          <div className="mt-4 divide-y divide-border-subtle border-t border-border-subtle dark:divide-border-subtle-dark dark:border-border-subtle-dark">
            {refunds.map((r) => {
              const payment = r.payments as unknown as { currency: string; projects: { title: string } | null } | null;
              return (
                <div key={r.id} className="flex items-center justify-between gap-4 py-3">
                  <div>
                    <p className="text-body-sm font-medium text-text-primary dark:text-text-primary-dark">{payment?.projects?.title ?? "—"}</p>
                    <p className="text-caption text-text-tertiary">{r.reason}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-body-sm font-medium text-text-primary dark:text-text-primary-dark">
                      {Number(r.amount).toLocaleString(undefined, { style: "currency", currency: payment?.currency ?? "USD" })}
                    </p>
                    <p className="text-caption text-text-tertiary">{new Date(r.created_at).toLocaleDateString()}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
