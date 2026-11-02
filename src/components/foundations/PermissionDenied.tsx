import { ShieldAlert } from "lucide-react";

// Invariant 3/0: rendered when a client-side check pre-empts a call that
// would fail server-side anyway — this component is UX only, never the
// actual authorization boundary (17_UX_ARCHITECTURE.md's non-revealing
// pattern: cross-org access looks like "not found," not "forbidden," at the
// data layer; this component is for the rarer case where the UI itself
// legitimately knows a role lacks a capability, e.g. a nav item's target).
export function PermissionDenied({ message = "You don't have access to this page." }: { message?: string }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-border-subtle px-6 py-16 text-center dark:border-border-subtle-dark">
      <ShieldAlert className="h-6 w-6 text-text-tertiary" aria-hidden="true" />
      <p className="text-body text-text-secondary dark:text-text-secondary-dark">{message}</p>
    </div>
  );
}
