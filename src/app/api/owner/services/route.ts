import type { NextRequest } from "next/server";
import { serviceSchema } from "@/validation/services";
import { catalogueWrite } from "@/server/services/manage";

const toRow = (d: { categoryId: string; name: string; slug: string; description: string; status: string }) => ({
  category_id: d.categoryId, name: d.name, slug: d.slug, description: d.description || null, status: d.status,
});

/** Founder/owner adds a service to the catalogue. */
export async function POST(request: NextRequest) {
  return catalogueWrite(request, { table: "services", entity: "SERVICE", method: "POST", schema: serviceSchema as never, toRow: toRow as never });
}
