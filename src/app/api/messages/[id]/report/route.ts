import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { toSafeApiError } from "@/lib/safe-api-error";
import { z } from "zod";

const paramsSchema = z.object({ id: z.string().uuid() });
const bodySchema = z.object({
  reason: z.string().trim().min(1).max(200),
  details: z.string().trim().max(2000).optional(),
});

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!paramsSchema.safeParse({ id }).success) {
    return NextResponse.json({ error: "invalid id" }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid input" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const admin = createAdminClient();
  const { data: reportId, error } = await admin.rpc("fn_report_message", {
    p_message_id: id,
    p_reporter_id: user.id,
    p_reason: parsed.data.reason,
    p_details: parsed.data.details ?? null,
  });

  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      { test: /message .* not found/i, status: 404, message: "message not found" },
      { test: /not part of/i, status: 403, message: "you can only report messages in conversations you're part of" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  return NextResponse.json({ reportId }, { status: 201 });
}
