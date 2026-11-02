import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * files_read RLS (migration 0013) only ever allows a row through for
 * fn_is_team(), the uploader themselves, or an explicit file_access grant —
 * there is no rule keyed off files.project_id/organization_id at all. Any
 * file a TEAM member uploads on a client's behalf (a generated contract PDF,
 * a milestone deliverable, a final deliverable) is therefore invisible to
 * that client unless something writes a file_access row. Call this right
 * after such an upload; skipping it silently produces a file the client can
 * never open, with no error anywhere to reveal that.
 */
export async function grantFileAccessToOrganization(
  admin: SupabaseClient,
  fileId: string,
  organizationId: string,
  grantedBy: string
): Promise<void> {
  await admin.from("file_access").insert({
    file_id: fileId,
    grantee_organization_id: organizationId,
    granted_by: grantedBy,
  });
}
