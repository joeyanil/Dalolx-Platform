import { CheckCircle2, Undo2, Wallet } from "lucide-react";
import { KpiCard } from "@/components/dashboard/ui/KpiCard";
import { DataTable } from "@/components/dashboard/ui/DataTable";
import { formatDate, formatMoney, relativeDays } from "@/lib/project-status";
import { Reveal } from "@/components/dashboard/ui/Reveal";
import { StatusBadge } from "@/components/foundations/StatusBadge";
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
      <PageHeader title="Payments to verify" description={(payments?.length ?? 0) > 0 ? `${payments?.length} ${payments?.length === 1 ? "proof is" : "proofs are"} waiting. Check each against the bank or wallet, oldest first.` : "The queue is clear. Proofs appear here as soon as a client sends one."} />

      <div className="clay-stagger grid gap-4 sm:grid-cols-3">
        <KpiCard label="Waiting for review" value={payments?.length ?? 0} icon={<Wallet className="h-5 w-5" />} tone={(payments?.length ?? 0) > 0 ? "attention" : "default"} />
        <KpiCard label="Verified (latest 25)" value={verified?.length ?? 0} icon={<CheckCircle2 className="h-5 w-5" />} />
        <KpiCard label="Refunds issued (latest 25)" value={refunds?.length ?? 0} icon={<Undo2 className="h-5 w-5" />} />
      </div>

      {!payments || payments.length === 0 ? (
        <EmptyState icon={<Wallet className="h-6 w-6" />} title="Nothing waiting" description="Every payment has been reviewed. When a client sends proof, it lands here with the reference and the amount to check." />
      ) : (
        <div className="clay-stagger flex flex-col gap-4">
          {payments.map((p) => {
            const org = p.organizations as unknown as { name: string } | null;
            const proof = (p.payment_proofs as unknown as { transaction_reference: string; amount_claimed: number; transaction_datetime: string }[])?.[0];
            const fmt = (n: number) => Number(n).toLocaleString(undefined, { style: "currency", currency: p.currency });
            // A claimed amount that differs from the recorded payment is the
            // single most useful thing to surface at the confirm step.
            const mismatch = proof ? Number(proof.amount_claimed) !== Number(p.amount) : false;
            const summary = [
              { label: "Client", value: org?.name ?? "Unknown client" },
              { label: "Method", value: p.method.toUpperCase() },
              { label: "Amount recorded", value: fmt(p.amount) },
              ...(proof
                ? [
                    { label: "Amount on proof", value: fmt(proof.amount_claimed), warn: mismatch },
                    { label: "Reference", value: proof.transaction_reference || "Screenshot only" },
                    { label: "Transaction time", value: new Date(proof.transaction_datetime).toLocaleString() },
                  ]
                : [{ label: "Proof", value: "none attached", warn: true }]),
            ];
            return (
              <Card key={p.id} className="clay-lift flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-h4 font-bold tabular-nums text-dash-text">
                    {Number(p.amount).toLocaleString(undefined, { style: "currency", currency: p.currency })}
                    <span className="ml-2 text-body-sm font-medium text-dash-text-2">from {org?.name ?? "a client"}</span>
                  </p>
                  <p className="mt-1 text-caption text-dash-text-3">
                    {p.method.toUpperCase()}{proof?.transaction_reference ? `, reference ${proof.transaction_reference}` : ""}, sent {relativeDays(p.submitted_at)}
                  </p>
                  {(mismatch || !proof) && <div className="mt-2"><StatusBadge label={proof ? "Amount on proof differs" : "No proof attached"} tone="warning" /></div>}
                </div>
                <PaymentVerifyActions paymentId={p.id} summary={summary} />
              </Card>
            );
          })}
        </div>
      )}

      <Reveal><section className="flex flex-col gap-3" aria-labelledby="verified-heading">
        <h2 id="verified-heading" className="text-h4 font-semibold text-dash-text">Verified payments</h2>
        {!verified || verified.length === 0 ? (
          <p className="clay-well p-5 text-center text-body-sm text-dash-text-2">Nothing verified yet. Approved payments are listed here, with refunds if you have the permission.</p>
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
                    <p className="text-body font-semibold tabular-nums text-dash-text">{fmt(Number(p.amount))}<span className="ml-2 text-body-sm font-medium text-dash-text-2">from {org?.name ?? "a client"}</span></p>
                    <p className="mt-1 text-caption text-dash-text-3">
                      {(p.method as string).toUpperCase()}, verified {p.verified_at ? formatDate(p.verified_at as string) : "on an earlier date"}
                      {refunded > 0 ? `, refunded ${fmt(refunded)}` : ""}
                    </p>
                  </div>
                  {canRefund && remaining > 0 && <RefundAction paymentId={p.id as string} remaining={remaining} currency={p.currency as string} clientName={org?.name ?? "client"} />}
                </Card>
              );
            })}
          </div>
        )}
      </section></Reveal>

      <Reveal><section className="flex flex-col gap-3" aria-labelledby="refunds-heading">
        <h2 id="refunds-heading" className="text-h4 font-semibold text-dash-text">Refund history</h2>
        {!refunds || refunds.length === 0 ? (
          <p className="clay-well p-5 text-center text-body-sm text-dash-text-2">No refunds have been issued.</p>
        ) : (
          <DataTable
            caption="Refunds issued, newest first"
            pageSize={10}
            columns={[
              { key: "when", label: "Date", sortable: true },
              { key: "client", label: "Client", sortable: true },
              { key: "amount", label: "Amount", sortable: true, align: "right", mono: true },
              { key: "reason", label: "Reason" },
            ]}
            rows={refunds.map((r) => {
              const pay = r.payments as unknown as { currency: string; organizations: { name: string } | null } | null;
              return {
                id: r.id as string,
                cells: {
                  when: { text: formatDate(r.created_at as string), sort: Date.parse(r.created_at as string) },
                  client: { text: pay?.organizations?.name ?? "-" },
                  amount: { text: formatMoney(Number(r.amount), pay?.currency ?? "USD"), sort: Number(r.amount) },
                  reason: { text: (r.reason as string) ?? "" },
                },
              };
            })}
            sortKey="when"
            sortDir="desc"
            emptyText="No refunds match."
          />
        )}
      </section></Reveal>
    </div>
  );
}
