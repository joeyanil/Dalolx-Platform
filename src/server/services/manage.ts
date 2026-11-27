import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import type { ZodType } from "zod";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { recordSecurityEvent } from "@/server/audit/security-event";
import { getClientIp } from "@/server/rate-limit/client-ip";
import { toSafeApiError } from "@/lib/safe-api-error";

type Table = "services" | "service_categories";

/** Public pages that show the catalogue are cached; a change here must show up on them straight away. */
export function refreshCatalogue() {
  try { for (const p of ["/", "/services"]) revalidatePath(p); revalidatePath("/services/[slug]", "page"); } catch { /* not in a request scope (tests) */ }
}

const ERRORS = [
  { test: /duplicate key/i, status: 409, message: "that address (slug) is already in use" },
  { test: /row-level security|permission denied/i, status: 403, message: "forbidden" },
  { test: /violates foreign key/i, status: 409, message: "this still has services in it, move or delete them first" },
];

/** Shared create / update / delete for the catalogue. Founder or owner only; the write itself runs under the caller's own database permissions. */
export async function catalogueWrite(request: NextRequest, opts: {
  table: Table; entity: string; method: "POST" | "PATCH" | "DELETE"; schema?: ZodType<Record<string, unknown>>; toRow?: (d: never) => Record<string, unknown>; id?: string;
}) {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { data: allowed } = await supabase.rpc("fn_is_founder_or_owner");
  if (allowed !== true) {
    await recordSecurityEvent(createAdminClient(), { userId: user.id, eventType: "forbidden_catalogue_edit", ip: getClientIp(request), metadata: { table: opts.table, method: opts.method } });
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  let result;
  if (opts.method === "DELETE") {
    if (!opts.id) return NextResponse.json({ error: "missing id" }, { status: 400 });
    result = await supabase.from(opts.table).delete().eq("id", opts.id).select("id").maybeSingle();
  } else {
    const parsed = opts.schema!.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "please check the fields" }, { status: 400 });
    const row = opts.toRow!(parsed.data as never);
    result = opts.method === "POST"
      ? await supabase.from(opts.table).insert(row).select("id").single()
      : await supabase.from(opts.table).update(row).eq("id", opts.id!).select("id").maybeSingle();
  }
  if (result.error) {
    const safe = toSafeApiError(new Error(result.error.message), ERRORS);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }
  if (!result.data) return NextResponse.json({ error: "not found" }, { status: 404 });

  await writeAuditEvent({ actorId: user.id, action: `${opts.entity}_${opts.method === "POST" ? "CREATED" : opts.method === "PATCH" ? "UPDATED" : "DELETED"}`, entityType: opts.table, entityId: result.data.id, metadata: {} });
  refreshCatalogue();
  return NextResponse.json({ id: result.data.id }, { status: opts.method === "POST" ? 201 : 200 });
}
