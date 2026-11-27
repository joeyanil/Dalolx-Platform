import type { NextRequest } from "next/server";
import { categoryPatchSchema } from "@/validation/services";
import { catalogueWrite } from "@/server/services/manage";

const toRow = (d: { name?: string; slug?: string; description?: string; sortOrder?: number }) => ({
  ...(d.name !== undefined && { name: d.name }), ...(d.slug !== undefined && { slug: d.slug }), ...(d.description !== undefined && { description: d.description || null }), ...(d.sortOrder !== undefined && { sort_order: d.sortOrder }),
});

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return catalogueWrite(request, { table: "service_categories", entity: "SERVICE_CATEGORY", method: "PATCH", id, schema: categoryPatchSchema as never, toRow: toRow as never });
}
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return catalogueWrite(request, { table: "service_categories", entity: "SERVICE_CATEGORY", method: "DELETE", id });
}
