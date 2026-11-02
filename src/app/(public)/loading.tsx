/**
 * Public route loading skeleton.
 *
 * It MUST be at least one viewport tall: a short skeleton leaves the footer on screen, and when the real page replaces it the footer
 * is pushed off — a measured layout shift (CLS 0.3–0.6) in the Phase 12 browser pass. `min-h-[100svh]` (small-viewport units, so the
 * mobile browser bar cannot cause a second shift) makes the swap invisible to the footer.
 */
export default function PublicLoading() {
  return (
    <div role="status" aria-label="Loading" className="min-h-[100svh]">
      <div className="mx-auto max-w-6xl animate-pulse px-6 py-24">
        <div className="h-4 w-32 rounded bg-pub-border" />
        <div className="mt-6 h-12 w-2/3 rounded bg-pub-border" />
        <div className="mt-4 h-4 w-1/2 rounded bg-pub-border" />
      </div>
    </div>
  );
}
