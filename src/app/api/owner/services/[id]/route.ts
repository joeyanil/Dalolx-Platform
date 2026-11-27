import type { NextRequest } from "next/server";
import { servicePatchSchema } from "@/validation/services";
import { catalogueWrite } from "@/server/services/manage";

const toRow = (d: { categoryId?: string; name?: string; slug?: string; description?: string; status?: string }) => ({
  ...(d.categoryId !== undefined && { category_id: d.categoryId }), ...(d.name !== undefined && { name: d.name }), ...(d.slug !== undefined && { slug: d.slug }),
  ...(d.description !== undefined && { description: d.description || null }), ...(d.status !== undefined && { status: d.status }),
});

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return catalogueWrite(request, { table: "services", entity: "SERVICE", method: "PATCH", id, schema: servicePatchSchema as never, toRow: toRow as never });
}
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return catalogueWrite(request, { table: "services", entity: "SERVICE", method: "DELETE", id });
}
