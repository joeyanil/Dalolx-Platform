/**
 * Pure check: do a quote's line items sum to its stated subtotal? Mirrors
 * the DB-level intent noted in migration 0005's comment on `quote_items`
 * (kept out of a DB CHECK constraint since it spans a parent/child
 * aggregate) — enforced here, at the point items are assembled, before the
 * quote_version row is ever written.
 */
export function itemsMatchSubtotal(
  items: { amount: number }[],
  subtotal: number,
  epsilon = 0.01
): boolean {
  const sum = items.reduce((acc, i) => acc + i.amount, 0);
  return Math.abs(sum - subtotal) < epsilon;
}
