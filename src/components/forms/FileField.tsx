"use client";
import { useRef } from "react";
import { Paperclip, X, Loader2, Camera } from "lucide-react";
import { cn } from "@/lib/cn";

interface FileFieldProps {
  label: string;
  hint?: string;
  error?: string;
  accept: string;
  selectedFileName: string | null;
  uploading: boolean;
  onSelect: (file: File) => void;
  onClear: () => void;
  required?: boolean;
  /** Adds a "Take photo" button that opens the phone camera directly
   *  (09_DASHBOARD_UI_SPEC.md §4), in addition to — never instead of — the
   *  normal file chooser, since `capture` alone would hide the gallery. */
  allowCamera?: boolean;
}

// Wraps a native <input type="file"> (no need for a library here — motion
// addendum §53's "don't add a dependency the stack can't cleanly do without"
// applies just as much to non-motion UI) with the same label/hint/error
// shape as Input.tsx, so a form mixing text fields and a file field still
// reads as one consistent form.
export function FileField({ label, hint, error, accept, selectedFileName, uploading, onSelect, onClear, required, allowCamera }: FileFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-label font-medium text-text-primary dark:text-text-primary-dark">
        {label}
      </label>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        required={required}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onSelect(file);
          e.target.value = "";
        }}
      />
      {allowCamera && (
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          data-testid="camera-input"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onSelect(file);
            e.target.value = "";
          }}
        />
      )}
      {selectedFileName ? (
        <div className={cn(
          "flex items-center gap-2 rounded-md border border-border-subtle bg-background px-3 py-2 text-body-sm text-text-primary",
          "dark:border-border-subtle-dark dark:bg-surface-dark-raised dark:text-text-primary-dark"
        )}>
          {uploading ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" /> : <Paperclip className="h-4 w-4 shrink-0 text-text-tertiary" aria-hidden="true" />}
          <span className="flex-1 truncate">{selectedFileName}</span>
          {!uploading && (
            <button type="button" onClick={onClear} aria-label="Remove file" className="text-text-tertiary hover:text-text-primary">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className={cn(
              "flex flex-1 items-center justify-center gap-2 rounded-md border border-dashed px-3 py-3 text-body-sm text-text-secondary",
              "hover:bg-background dark:hover:bg-surface-dark-raised",
              error ? "border-error" : "border-border-strong dark:border-border-strong-dark",
              "dark:text-text-secondary-dark"
            )}
          >
            <Paperclip className="h-4 w-4" aria-hidden="true" />
            Choose file
          </button>
          {allowCamera && (
            <button
              type="button"
              onClick={() => cameraRef.current?.click()}
              className={cn(
                "flex flex-1 items-center justify-center gap-2 rounded-md border border-dashed px-3 py-3 text-body-sm text-text-secondary",
                "hover:bg-background dark:hover:bg-surface-dark-raised",
                error ? "border-error" : "border-border-strong dark:border-border-strong-dark",
                "dark:text-text-secondary-dark"
              )}
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
              Take photo
            </button>
          )}
        </div>
      )}
      {hint && !error && <p className="text-caption text-text-tertiary">{hint}</p>}
      {error && <p role="alert" className="text-caption text-error">{error}</p>}
    </div>
  );
}
