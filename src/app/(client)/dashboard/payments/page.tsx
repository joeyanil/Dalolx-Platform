import { redirect } from "next/navigation";
import { getUserContext } from "@/server/auth/user-context";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { Card } from "@/components/foundations/Card";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { EmptyState } from "@/components/foundations/EmptyState";
import { PaymentSubmitForm } from "@/components/dashboard/PaymentSubmitForm";

const STATUS_TONE: Record<string, "neutral" | "success" | "warning" | "error" | "info"> = {
  submitted: "info",
  verified: "success",
  rejected: "error",
};

export default async function ClientPaymentsPage() {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login?next=/dashboard/payments");
  if (!ctx.organizationId) {
    return (
      <div className="flex flex-col gap-8">
        <PageHeader title="Payments" />
        <Card><p className="text-body text-text-secondary dark:text-text-secondary-dark">No organization found for your account.</p></Card>
      </div>
    );
  }

  const supabase = await createServerSupabaseClient();
  const { data: payments, error } = await supabase
    .from("payments")
    .select("id, amount, currency, method, status, rejected_reason, submitted_at, verified_at")
    .order("submitted_at", { ascending: false });
  if (error) throw new Error("Could not load your payments.");

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Payments" description="Submit a payment for verification and track its status." />

      <Card>
        <h2 className="mb-4 text-h4 font-medium text-text-primary dark:text-text-primary-dark">Submit a payment</h2>
        <PaymentSubmitForm organizationId={ctx.organizationId} />
      </Card>

      <div>
        <h2 className="text-h4 font-medium text-text-primary dark:text-text-primary-dark">History</h2>
        {!payments || payments.length === 0 ? (
          <div className="mt-4">
            <EmptyState title="No payments yet" description="Payments you submit will show up here." />
          </div>
        ) : (
          <div className="mt-4 divide-y divide-border-subtle border-t border-border-subtle dark:divide-border-subtle-dark dark:border-border-subtle-dark">
            {payments.map((p) => (
              <div key={p.id} className="flex items-center justify-between py-4">
                <div>
                  <p className="text-body font-medium text-text-primary dark:text-text-primary-dark">
                    {Number(p.amount).toLocaleString(undefined, { style: "currency", currency: p.currency })}
                  </p>
                  <p className="text-caption text-text-tertiary">
                    {p.method.replace(/_/g, " ")} · {new Date(p.submitted_at).toLocaleDateString()}
                  </p>
                  {p.status === "rejected" && p.rejected_reason && (
                    <p className="mt-1 text-caption text-error">{p.rejected_reason}</p>
                  )}
                </div>
                <StatusBadge label={p.status} tone={STATUS_TONE[p.status] ?? "neutral"} />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
