import { Wallet } from "lucide-react";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { Card } from "@/components/foundations/Card";
import { EmptyState } from "@/components/foundations/EmptyState";
import { PaymentVerifyActions } from "@/components/dashboard/PaymentVerifyActions";
import { RefundAction } from "@/components/dashboard/RefundAction";

export default async function TeamPaymentsPage() {
  const supabase = await createServerSupabaseClient();
  const { data: payments, error } = await supabase
    .from("payments")
    .select("id, method, amount, currency, submitted_at, organizations(name), payment_proofs(transaction_reference, amount_claimed, transaction_datetime)")
    .eq("status", "submitted")
    .order("submitted_at", { ascending: true });
  if (error) throw new Error("Could not load the payments queue.");

  // Verified payments and refund history (Master Spec §8.2: Incoming, Verified, Refunds; "Issue refund" for those holding
  // `issue_refunds`). RLS decides what the viewer may read; the refund API re-checks permission, step-up and the amount.
  const [{ data: canRefundRaw }, { data: verified }, { data: refunds }] = await Promise.all([
    supabase.rpc("fn_has_permission", { p_key: "issue_refunds" }),
    supabase.from("payments").select("id, method, amount, currency, verified_at, organizations(name)").eq("status", "verified").order("verified_at", { ascending: false }).limit(25),
    supabase.from("refunds").select("id, payment_id, amount, reason, created_at, payments(currency, organizations(name))").order("created_at", { ascending: false }).limit(25),
  ]);
  const canRefund = canRefundRaw === true;
  const refundedByPayment = new Map<string, number>();
  for (const r of refunds ?? []) refundedByPayment.set(r.payment_id as string, (refundedByPayment.get(r.payment_id as string) ?? 0) + Number(r.amount));

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Payments to verify" description="Manual review of submitted payment proofs — first in, first out." />

      {!payments || payments.length === 0 ? (
        <EmptyState icon={<Wallet className="h-6 w-6" />} title="Nothing waiting" description="Submitted payments needing verification will appear here." />
      ) : (
        <div className="flex flex-col gap-4">
          {payments.map((p) => {
            const org = p.organizations as unknown as { name: string } | null;
            const proof = (p.payment_proofs as unknown as { transaction_reference: string; amount_claimed: number; transaction_datetime: string }[])?.[0];
            const fmt = (n: number) => Number(n).toLocaleString(undefined, { style: "currency", currency: p.currency });
            // A claimed amount that differs from the recorded payment is the
            // single most useful thing to surface at the confirm step.
            const mismatch = proof ? Number(proof.amount_claimed) !== Number(p.amount) : false;
            const summary = [
              { label: "Client", value: org?.name ?? "—" },
              { label: "Method", value: p.method.toUpperCase() },
              { label: "Amount recorded", value: fmt(p.amount) },
              ...(proof
                ? [
                    { label: "Amount on proof", value: fmt(proof.amount_claimed), warn: mismatch },
                    { label: "Reference", value: proof.transaction_reference },
                    { label: "Transaction time", value: new Date(proof.transaction_datetime).toLocaleString() },
                  ]
                : [{ label: "Proof", value: "none attached", warn: true }]),
            ];
            return (
              <Card key={p.id} className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-body font-medium text-text-primary dark:text-text-primary-dark">
                    {org?.name ?? "—"} · {Number(p.amount).toLocaleString(undefined, { style: "currency", currency: p.currency })}
                  </p>
                  <p className="mt-1 text-caption text-text-tertiary">
                    {p.method.toUpperCase()}{proof ? ` · ref ${proof.transaction_reference}` : ""} · submitted {new Date(p.submitted_at).toLocaleDateString()}
                  </p>
                </div>
                <PaymentVerifyActions paymentId={p.id} summary={summary} />
              </Card>
            );
          })}
        </div>
      )}

      <section className="flex flex-col gap-3" aria-labelledby="verified-heading">
        <h2 id="verified-heading" className="text-h4 font-medium text-text-primary dark:text-text-primary-dark">Verified payments</h2>
        {!verified || verified.length === 0 ? (
          <p className="text-body-sm text-text-secondary dark:text-text-secondary-dark">No verified payments yet.</p>
        ) : (
          <div className="flex flex-col gap-3">
            {verified.map((p) => {
              const org = p.organizations as unknown as { name: string } | null;
              const refunded = refundedByPayment.get(p.id as string) ?? 0;
              const remaining = Math.max(0, Number(p.amount) - refunded);
              const fmt = (n: number) => n.toLocaleString(undefined, { style: "currency", currency: p.currency as string });
              return (
                <Card key={p.id as string} className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-body font-medium text-text-primary dark:text-text-primary-dark">{org?.name ?? "—"} · {fmt(Number(p.amount))}</p>
                    <p className="mt-1 text-caption text-text-tertiary">
                      {(p.method as string).toUpperCase()} · verified {p.verified_at ? new Date(p.verified_at as string).toLocaleDateString() : "—"}
                      {refunded > 0 ? ` · refunded ${fmt(refunded)}` : ""}
                    </p>
                  </div>
                  {canRefund && remaining > 0 && <RefundAction paymentId={p.id as string} remaining={remaining} currency={p.currency as string} clientName={org?.name ?? "client"} />}
                </Card>
              );
            })}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="refunds-heading">
        <h2 id="refunds-heading" className="text-h4 font-medium text-text-primary dark:text-text-primary-dark">Refund history</h2>
        {!refunds || refunds.length === 0 ? (
          <p className="text-body-sm text-text-secondary dark:text-text-secondary-dark">No refunds issued.</p>
        ) : (
          <div className="divide-y divide-border-subtle border-t border-border-subtle dark:divide-border-subtle-dark dark:border-border-subtle-dark">
            {refunds.map((r) => {
              const pay = r.payments as unknown as { currency: string; organizations: { name: string } | null } | null;
              return (
                <div key={r.id as string} className="flex items-center justify-between gap-4 py-3">
                  <div>
                    <p className="text-body-sm text-text-primary dark:text-text-primary-dark">{pay?.organizations?.name ?? "—"} · {Number(r.amount).toLocaleString(undefined, { style: "currency", currency: pay?.currency ?? "USD" })}</p>
                    <p className="text-caption text-text-tertiary">{r.reason as string}</p>
                  </div>
                  <p className="text-caption text-text-tertiary">{new Date(r.created_at as string).toLocaleDateString()}</p>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
