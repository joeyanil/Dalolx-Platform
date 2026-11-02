import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { isEmailVerified } from "@/server/auth/require-verified";
import { generateStorageKey, createUploadUrl } from "@/server/files/presign";
import { isMimeTypeAllowed, maxSizeForCategory } from "@/domain/files/categories";
import { categoryUploadRule } from "@/domain/files/authorization";
import { requestUploadUrlSchema } from "@/validation/files";
import { checkRateLimit } from "@/server/rate-limit/limiter";

// 07_FILE_STORAGE_SPEC.md §1 step 1-3: validate category/MIME/size, create
// a `files` row in 'pending' state with a non-guessable storage_key
// (Invariant 8), issue a short-lived presigned PUT URL. The object itself
// goes browser -> R2 directly; this Worker never proxies the bytes.
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = requestUploadUrlSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid input" }, { status: 400 });
  }
  const d = parsed.data;

  if (!isMimeTypeAllowed(d.category, d.mimeType)) {
    return NextResponse.json({ error: "file type not allowed for this category" }, { status: 422 });
  }
  if (d.sizeBytes > maxSizeForCategory(d.category)) {
    return NextResponse.json({ error: "file exceeds the maximum size for this category" }, { status: 413 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  // 04_AUTH_SECURITY_SPEC.md §1 / 12_TESTING_ACCEPTANCE_SPEC.md §2.9: an
  // unverified account must not be able to upload a file.
  if (!isEmailVerified(user)) {
    return NextResponse.json({ error: "email verification required" }, { status: 403 });
  }

  // 07_FILE_STORAGE_SPEC.md §1 step 2 / Invariant 8 (00_SYSTEM_INVARIANTS.md):
  // "category allowed for this actor" and "project membership", neither of
  // which this route checked at all before this Phase 5 session — any
  // authenticated, verified user could request an upload URL for any
  // category (including contract_legal, which is server-generated only) with
  // any organizationId/projectId, regardless of membership. See
  // src/domain/files/authorization.ts for the per-category policy and the
  // reasoning behind each rule.
  const rule = categoryUploadRule(d.category);
  if (rule.kind === "blocked") {
    return NextResponse.json({ error: "this file category cannot be uploaded directly" }, { status: 403 });
  }

  // fn_is_team() is resolved once (not per-branch) since it's reused below
  // as an override on the org/project membership checks: a team member
  // acting on a client's project is legitimate even when they hold no
  // organization_members/project_members row for that specific org/project.
  let isTeam = false;
  if (rule.kind === "team" || d.organizationId || d.projectId) {
    const { data } = await supabase.rpc("fn_is_team");
    isTeam = data === true;
  }
  if (rule.kind === "team" && !isTeam) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  if (rule.kind === "permission") {
    const { data: hasPermission } = await supabase.rpc("fn_has_permission", { p_key: rule.key });
    if (!hasPermission) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
  }
  if (rule.kind === "founder") {
    const { data: isFounder } = await supabase.rpc("fn_is_founder_or_owner");
    if (isFounder !== true) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
  }
  if (d.organizationId && !isTeam) {
    const { data: isOrgMember } = await supabase.rpc("fn_is_org_member", { p_organization_id: d.organizationId });
    if (!isOrgMember) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
  }
  if (d.projectId && !isTeam) {
    const { data: isProjectAccessible } = await supabase.rpc("fn_is_project_accessible", { p_project_id: d.projectId });
    if (!isProjectAccessible) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
  }

  const admin = createAdminClient();

  // 04_AUTH_SECURITY_SPEC.md §7 names file-upload requests as a rate-limited
  // action; system_settings already seeded `rate_limit.file_upload_per_hour`
  // (migration 0014) — this is the first code that reads it. Per-user, not
  // per-IP: an authenticated user is already the stronger identity signal
  // here (unlike pre-auth actions such as login/register).
  const rateCheck = await checkRateLimit(admin, {
    settingKey: "rate_limit.file_upload_per_hour",
    fallbackLimit: 50,
    windowMs: 60 * 60 * 1000,
    countedEventTypes: ["file_upload_requested"],
    userId: user.id,
    exceededEventType: "file_upload_rate_limit_exceeded",
  });
  if (!rateCheck.allowed) {
    return NextResponse.json({ error: "too many upload requests, try again later" }, { status: 429 });
  }

  const storageKey = generateStorageKey(d.category);
  const { data: fileRow, error } = await admin
    .from("files")
    .insert({
      storage_key: storageKey,
      category: d.category,
      lifecycle_state: "pending",
      organization_id: d.organizationId ?? null,
      project_id: d.projectId ?? null,
      uploaded_by: user.id,
      size_bytes: d.sizeBytes,
      mime_type: d.mimeType,
    })
    .select("id")
    .single();
  if (error || !fileRow) {
    return NextResponse.json({ error: "could not create file record" }, { status: 500 });
  }

  let uploadUrl: string;
  try {
    uploadUrl = await createUploadUrl(storageKey, d.mimeType);
  } catch (err) {
    console.error("presign failed", err);
    return NextResponse.json({ error: "could not create upload url" }, { status: 500 });
  }

  await admin.from("security_events").insert({ user_id: user.id, event_type: "file_upload_requested" });
  await writeAuditEvent({
    actorId: user.id,
    action: "FILE_UPLOAD_INITIATED",
    entityType: "files",
    entityId: fileRow.id,
    metadata: { category: d.category },
  });

  return NextResponse.json({ fileId: fileRow.id, uploadUrl }, { status: 201 });
}
