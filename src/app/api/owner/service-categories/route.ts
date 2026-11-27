import type { NextRequest } from "next/server";
import { categorySchema } from "@/validation/services";
import { catalogueWrite } from "@/server/services/manage";

const toRow = (d: { name: string; slug: string; description: string; sortOrder?: number }) => ({ name: d.name, slug: d.slug, description: d.description || null, ...(d.sortOrder !== undefined && { sort_order: d.sortOrder }) });

/** Founder/owner adds a category (a group of services). */
export async function POST(request: NextRequest) {
  return catalogueWrite(request, { table: "service_categories", entity: "SERVICE_CATEGORY", method: "POST", schema: categorySchema as never, toRow: toRow as never });
}
