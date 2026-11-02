import { readNumericSetting } from "@/server/settings/numeric-setting";
import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { createQuoteVersionSchema } from "@/validation/quotes";
import { itemsMatchSubtotal } from "@/domain/quotes/reconciliation";

// 03_API_CONTRACTS.md §4. Creates (or reuses) the quote container, then a
// new draft quote_version + its items, in one call — items are supplied
// up-front rather than via a separate PATCH, since a quote isn't meaningful
// without at least one line item (schema requires items.min(1)).
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = createQuoteVersionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid input" }, { status: 400 });
  }
  const d = parsed.data;

  const subtotal = d.items.reduce((acc, i) => acc + i.amount, 0);
  // Domain-layer check applied before anything is written — belt-and-
  // suspenders with the identical logic that would otherwise only surface
  // as a confusing later mismatch.
  if (!itemsMatchSubtotal(d.items, subtotal)) {
    return NextResponse.json({ error: "items do not sum to the stated subtotal" }, { status: 422 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data: canManage } = await supabase.rpc("fn_has_permission", { p_key: "manage_quotes_contracts" });
  if (!canManage) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const admin = createAdminClient();

  // Phase 10 (F-15 / Invariant 13): replacing a project's milestones is only legitimate BEFORE a quote
  // is accepted. The comment further down used to assert "creating a new draft version is itself only
  // possible pre-acceptance", but nothing checked it. Refuse up front, before writing ANY row, so a
  // rejected request never leaves a half-created quote version behind. (trg_lock_milestone_scope,
  // migration 0043, enforces the same rule for every caller if this check is ever bypassed.)
  if (d.milestones && d.milestones.length > 0) {
    const { data: locked, error: lockError } = await admin.rpc("fn_project_scope_locked", { p_project_id: d.projectId });
    if (lockError) return NextResponse.json({ error: "could not verify project scope" }, { status: 500 });
    if (locked) {
      return NextResponse.json(
        { error: "this project's scope is locked by an accepted quote; changes require an approved change request" },
        { status: 409 },
      );
    }
  }

  let { data: quote } = await admin.from("quotes").select("id").eq("project_id", d.projectId).maybeSingle();
  if (!quote) {
    const { data: newQuote, error: quoteError } = await admin
      .from("quotes").insert({ project_id: d.projectId }).select("id").single();
    if (quoteError || !newQuote) return NextResponse.json({ error: "could not create quote" }, { status: 500 });
    quote = newQuote;
  }

  const { data: existingVersions } = await admin
    .from("quote_versions").select("version_number").eq("quote_id", quote.id).order("version_number", { ascending: false }).limit(1);
  const nextVersionNumber = (existingVersions?.[0]?.version_number ?? 0) + 1;

  const { data: version, error: versionError } = await admin
    .from("quote_versions")
    .insert({
      quote_id: quote.id,
      version_number: nextVersionNumber,
      deposit_percent: d.depositPercent ?? (await readNumericSetting(admin, "default_deposit_percent", 50, { min: 0, max: 100 })),
      subtotal,
      total: subtotal, // no tax/discount model in the current schema — total === subtotal
      currency: d.currency,
      created_by: user.id,
    })
    .select("id")
    .single();
  if (versionError || !version) {
    return NextResponse.json({ error: "could not create quote version" }, { status: 500 });
  }

  const { error: itemsError } = await admin.from("quote_items").insert(
    d.items.map((i, idx) => ({
      quote_version_id: version.id,
      description: i.description,
      amount: i.amount,
      sort_order: idx,
    }))
  );
  if (itemsError) {
    return NextResponse.json({ error: "could not create quote items" }, { status: 500 });
  }

  // Milestones are project-scoped, not quote_version-scoped (migration
  // 0006), and no milestone here can have progressed past 'pending' yet —
  // a project can't reach a state where milestones are actionable without
  // first having an ACCEPTED quote, and creating a new draft version is
  // itself only possible pre-acceptance. So replacing the set outright on
  // every draft (re)submission is safe: there is nothing in flight to lose.
  if (d.milestones && d.milestones.length > 0) {
    const { error: deleteError } = await admin.from("milestones").delete().eq("project_id", d.projectId);
    if (deleteError) {
      return NextResponse.json({ error: "could not update milestones" }, { status: 500 });
    }
    const { error: milestonesError } = await admin.from("milestones").insert(
      d.milestones.map((m, idx) => ({
        project_id: d.projectId,
        title: m.title,
        amount: m.amount,
        sequence: idx + 1,
      }))
    );
    if (milestonesError) {
      return NextResponse.json({ error: "could not create milestones" }, { status: 500 });
    }
  }

  await writeAuditEvent({
    actorId: user.id,
    action: "QUOTE_VERSION_CREATED",
    entityType: "quote_versions",
    entityId: version.id,
  });

  return NextResponse.json({ status: "draft", quoteId: quote.id, quoteVersionId: version.id }, { status: 201 });
}
