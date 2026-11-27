import { ShieldAlert } from "lucide-react";

// Invariant 3/0: rendered when a client-side check pre-empts a call that would fail server-side anyway — this component is
// UX only, never the actual authorization boundary.
export function PermissionDenied({ message = "You don't have access to this page." }: { message?: string }) {
  return (
    <div className="clay-well flex flex-col items-center gap-3 rounded-[28px] px-6 py-16 text-center">
      <ShieldAlert className="h-6 w-6 text-dash-text-3" aria-hidden="true" />
      <h1 className="text-h4 font-semibold text-dash-text">No access here</h1>
      <p className="max-w-sm text-body text-dash-text-2">{message}</p>
    </div>
  );
}
