import { AlertTriangle } from "lucide-react";

interface ErrorStateProps {
  message: string;
  onRetry?: () => void;
}

/** Keeps what the person was doing in view, says what went wrong in plain words, and offers a retry. */
export function ErrorState({ message, onRetry }: ErrorStateProps) {
  return (
    <div role="alert" className="clay flex flex-col items-center gap-3 px-6 py-10 text-center">
      <span aria-hidden="true" className="grid h-12 w-12 place-items-center rounded-full bg-dash-crit/15 text-dash-crit"><AlertTriangle className="h-6 w-6" /></span>
      <p className="max-w-md text-body text-dash-text">{message}</p>
      {onRetry && (
        <button onClick={onRetry} className="clay clay-press mt-1 inline-flex min-h-[44px] cursor-pointer items-center rounded-full px-5 text-body-sm font-semibold text-dash-text">
          Try again
        </button>
      )}
    </div>
  );
}
