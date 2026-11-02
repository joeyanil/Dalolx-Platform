import { AlertTriangle } from "lucide-react";

interface ErrorStateProps {
  message: string;
  onRetry?: () => void;
}

// Motion addendum §39: preserves context, explains, offers retry — no
// full-screen red flash, no generic "something went wrong" when the server
// gave a safe, specific message via the shared safe-error architecture.
export function ErrorState({ message, onRetry }: ErrorStateProps) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-lg border border-error/20 bg-error/5 px-6 py-10 text-center">
      <AlertTriangle className="h-6 w-6 text-error" aria-hidden="true" />
      <p className="text-body text-text-primary dark:text-text-primary-dark">{message}</p>
      {onRetry && (
        <button
          onClick={onRetry}
          className="text-body-sm font-medium text-accent-text underline underline-offset-2 dark:text-accent-text-dark"
        >
          Try again
        </button>
      )}
    </div>
  );
}
