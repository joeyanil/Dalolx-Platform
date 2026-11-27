import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { toCsv, csvResponse } from "@/lib/csv";

// Master Spec §8.3: Financial reporting's "Export" action, scoped to
// refund history (the line-item detail the page's summary cards roll up).
// refunds RLS already restricts this to owner/founder-visible rows via the
// same payments->projects->organization chain every other financial table
// uses (0013) — no separate check needed here.
export async function GET() {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  // Team only. RLS would let a client organization read its own rows, but this download is a team tool (Phase 13 owner decision).
  const { data: isTeam } = await supabase.rpc("fn_is_team");
  if (isTeam !== true) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const { data: refunds, error } = await supabase
    .from("refunds")
    .select("id, amount, reason, created_at, payments(id, currency, payment_allocations(invoices(projects(title))))")
    .order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: "could not export financial report" }, { status: 500 });

  const rows = (refunds ?? []).map((r) => {
    const payment = r.payments as unknown as { currency: string; payment_allocations: { invoices: { projects: { title: string } | null } | null }[] } | null;
    return {
      id: r.id,
      amount: r.amount,
      currency: payment?.currency ?? "",
      project: payment?.payment_allocations?.[0]?.invoices?.projects?.title ?? "",
      reason: r.reason,
      created_at: r.created_at,
    };
  });

  const csv = toCsv(rows, ["id", "created_at", "amount", "currency", "project", "reason"]);
  return csvResponse(`refunds-${new Date().toISOString().slice(0, 10)}.csv`, csv);
}
