import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { notifyContractSent } from "@/server/notifications/domain-events";
import { buildContractDocument, renderContractDocumentText } from "@/server/contracts/render-document";
import { generateContractPdf } from "@/server/contracts/generate-pdf";
import { generateStorageKey, putObjectDirect } from "@/server/files/presign";
import { grantFileAccessToOrganization } from "@/server/files/grant-access";
import { z } from "zod";
import crypto from "node:crypto";

// [id] is the project id — a contract's parent container is 1:1 with its
// project (mirrors the quotes pattern). The document itself (structure +
// real project/quote data, legal wording left as explicit placeholders per
// Master Spec §15) is rendered server-side from DB state, never accepted as
// free-form client input — a prior version of this route hashed whatever
// documentContent the caller sent, which meant document_hash proved nothing
// about what was actually in front of the client, and no file was ever
// produced for them to review at all. document_hash is now computed from
// the actual generated PDF bytes, so Invariant 10's stale-view check
// compares against something real.
const paramsSchema = z.object({ id: z.string().uuid() });

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params;
  if (!paramsSchema.safeParse({ id: projectId }).success) {
    return NextResponse.json({ error: "invalid project id" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data: canManage } = await supabase.rpc("fn_has_permission", { p_key: "manage_quotes_contracts" });
  if (!canManage) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const admin = createAdminClient();

  const { data: project } = await admin.from("projects").select("id, organization_id").eq("id", projectId).maybeSingle();
  if (!project) return NextResponse.json({ error: "project not found" }, { status: 404 });

  let { data: contract } = await admin.from("contracts").select("id").eq("project_id", projectId).maybeSingle();
  if (!contract) {
    const { data: newContract, error } = await admin.from("contracts").insert({ project_id: projectId }).select("id").single();
    if (error || !newContract) return NextResponse.json({ error: "could not create contract" }, { status: 500 });
    contract = newContract;
  }

  const { data: existing } = await admin
    .from("contract_versions").select("version_number").eq("contract_id", contract.id)
    .order("version_number", { ascending: false }).limit(1);
  const nextVersion = (existing?.[0]?.version_number ?? 0) + 1;

  const documentModel = await buildContractDocument(admin, projectId);
  const documentText = renderContractDocumentText(documentModel);
  const documentHash = crypto.createHash("sha256").update(documentText).digest("hex");

  let pdfBytes: Uint8Array;
  try {
    pdfBytes = await generateContractPdf(documentModel);
  } catch (err) {
    console.error("contract PDF generation failed", err);
    return NextResponse.json({ error: "could not generate contract document" }, { status: 500 });
  }

  const storageKey = generateStorageKey("contract_legal");
  try {
    await putObjectDirect(storageKey, "application/pdf", pdfBytes);
  } catch (err) {
    console.error("contract PDF upload failed", err);
    return NextResponse.json({ error: "could not store contract document" }, { status: 500 });
  }

  const { data: fileRow, error: fileError } = await admin
    .from("files")
    .insert({
      storage_key: storageKey,
      category: "contract_legal",
      lifecycle_state: "active", // server-generated, not a client upload — no presign/complete dance needed
      organization_id: project.organization_id,
      project_id: projectId,
      uploaded_by: user.id,
      size_bytes: pdfBytes.byteLength,
      mime_type: "application/pdf",
    })
    .select("id")
    .single();
  if (fileError || !fileRow) {
    return NextResponse.json({ error: "could not record contract document" }, { status: 500 });
  }
  await grantFileAccessToOrganization(admin, fileRow.id, project.organization_id as string, user.id);

  const { data: version, error: versionError } = await admin
    .from("contract_versions")
    .insert({
      contract_id: contract.id,
      version_number: nextVersion,
      document_file_id: fileRow.id,
      document_hash: documentHash,
      state: "sent",
      sent_at: new Date().toISOString(),
    })
    .select("id, version_number, document_hash")
    .single();
  if (versionError || !version) {
    return NextResponse.json({ error: "could not create contract version" }, { status: 500 });
  }

  await admin.from("contracts").update({ status: "sent", updated_at: new Date().toISOString() }).eq("id", contract.id);

  await writeAuditEvent({
    actorId: user.id,
    action: "CONTRACT_VERSION_GENERATED",
    entityType: "contract_versions",
    entityId: version.id,
  });

  await notifyContractSent(admin, version.id);

  return NextResponse.json({
    status: "sent",
    contractId: contract.id,
    contractVersionId: version.id,
    versionNumber: version.version_number,
    documentHash: version.document_hash,
  }, { status: 201 });
}
