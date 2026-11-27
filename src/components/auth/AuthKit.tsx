"use client";

import Link from "next/link";
import { useEffect, useId, useState, type ReactNode } from "react";
import { Check, Eye, EyeOff, Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * The building blocks of every sign-in screen (login, create account, reset password, verify email, invitation).
 * Dark, calm, and the same everywhere, so a person learns the pattern once. Behaviour belongs to each page; this file is
 * only how things look and feel: field focus, show/hide password, a live password checklist, a button that shows progress
 * without changing size, and an error that nudges once so it is noticed.
 */

/**
 * True once the page's scripts have taken over. A form submitted BEFORE that would be sent by the browser itself, as a GET, which
 * puts the typed email and password into the web address (and the history and the logs). Forms therefore declare method="post"
 * and keep their button disabled until this is true, so credentials can never travel in a URL.
 */
export function useHydrated(): boolean {
  const [ready, setReady] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the point is to flip once, after the first client render
  useEffect(() => setReady(true), []);
  return ready;
}

/** The server's messages are written in lower case ("too many attempts, try again later"); show them as sentences. */
export function sentence(message: string | null | undefined, fallback = "Something went wrong. Try again."): string {
  const m = (message ?? "").trim();
  if (!m) return fallback;
  const s = m.charAt(0).toUpperCase() + m.slice(1);
  return /[.!?]$/.test(s) ? s : `${s}.`;
}

export function AuthCard({ title, lead, children, className }: { title: string; lead?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("auth-rise", className)}>
      <h1 className="text-3xl font-black leading-tight tracking-tight text-pub-text sm:text-4xl">{title}</h1>
      {lead && <p className="mt-3 max-w-sm text-body text-pub-text-2">{lead}</p>}
      <div className="mt-8">{children}</div>
    </section>
  );
}

export function AuthField({
  label, name, type = "text", value, onChange, autoComplete, required = true, hint, error, autoFocus, children,
}: {
  label: string; name: string; type?: "text" | "email" | "password"; value: string; onChange: (value: string) => void;
  autoComplete?: string; required?: boolean; hint?: ReactNode; error?: string | null; autoFocus?: boolean; children?: ReactNode;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const isPassword = type === "password";
  const [shown, setShown] = useState(false);
  const [capsOn, setCapsOn] = useState(false);

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-body-sm font-medium text-pub-text">{label}</label>
      <div className="auth-input-wrap relative">
        <input
          id={id}
          name={name}
          type={isPassword && shown ? "text" : type}
          value={value}
          required={required}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={cn(hint && hintId, error && errorId) || undefined}
          onChange={(e) => onChange(e.target.value)}
          onKeyUp={isPassword ? (e) => setCapsOn(e.getModifierState("CapsLock")) : undefined}
          onBlur={isPassword ? () => setCapsOn(false) : undefined}
          className={cn(
            "auth-input h-12 w-full rounded-xl border bg-pub-surface/70 px-4 text-body text-pub-text placeholder:text-pub-text-3",
            "border-pub-border-strong transition-[border-color,background-color,box-shadow] duration-200 hover:border-pub-text-3",
            "focus:border-pub-accent focus:bg-pub-surface focus:outline-none",
            isPassword && "pr-12",
            error && "border-pub-error",
          )}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setShown((v) => !v)}
            aria-pressed={shown}
            aria-label={shown ? "Hide password" : "Show password"}
            className="absolute right-1.5 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-pub-text-2 transition-colors hover:text-pub-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-pub-accent"
          >
            {shown ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
          </button>
        )}
      </div>
      {capsOn && <p className="mt-1.5 text-caption text-pub-text-2" role="status">Caps Lock is on.</p>}
      {hint && <div id={hintId} className="mt-2 text-caption text-pub-text-3">{hint}</div>}
      {error && <p id={errorId} className="mt-1.5 text-caption text-pub-error">{error}</p>}
      {children}
    </div>
  );
}

/** The one password policy (see validation/auth.ts), shown as a checklist that ticks off as the person types. */
const RULES: { id: string; label: string; test: (v: string) => boolean }[] = [
  { id: "len", label: "At least 12 characters", test: (v) => v.length >= 12 },
  { id: "upper", label: "An uppercase letter", test: (v) => /[A-Z]/.test(v) },
  { id: "lower", label: "A lowercase letter", test: (v) => /[a-z]/.test(v) },
  { id: "digit", label: "A digit", test: (v) => /[0-9]/.test(v) },
];

export function passwordMeetsPolicy(value: string): boolean {
  return RULES.every((r) => r.test(value));
}

export function PasswordRules({ value }: { value: string }) {
  return (
    <ul className="mt-3 grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2" aria-label="Password requirements">
      {RULES.map((r) => {
        const ok = r.test(value);
        return (
          <li key={r.id} className={cn("flex items-center gap-2 text-caption transition-colors duration-200", ok ? "text-pub-text" : "text-pub-text-3")}>
            <span
              aria-hidden="true"
              className={cn(
                "grid h-4 w-4 shrink-0 place-items-center rounded-full border transition-colors duration-200",
                ok ? "auth-tick border-pub-success bg-pub-success text-pub-on-action" : "border-pub-border-strong",
              )}
            >
              {ok && <Check className="h-3 w-3" strokeWidth={3} />}
            </span>
            <span className="sr-only">{ok ? "Done: " : "Still needed: "}</span>
            {r.label}
          </li>
        );
      })}
    </ul>
  );
}

export function AuthButton({
  children, loading, loadingLabel = "Working", disabled, type = "submit", onClick, className, variant = "primary",
}: {
  children: ReactNode; loading?: boolean; loadingLabel?: string; disabled?: boolean; type?: "submit" | "button"; onClick?: () => void; className?: string; variant?: "primary" | "quiet";
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        "auth-btn relative inline-flex h-12 w-full cursor-pointer items-center justify-center rounded-full px-6 text-body font-semibold",
        "transition-[background-color,border-color,color,box-shadow] duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-pub-accent",
        "disabled:cursor-not-allowed disabled:opacity-55",
        variant === "primary" && "bg-pub-action text-pub-on-action hover:bg-pub-action-hover",
        variant === "quiet" && "border border-pub-border-strong text-pub-text hover:border-pub-accent/60",
        className,
      )}
    >
      {/* The label stays in place (hidden) while working, so the button never changes size. */}
      <span className={cn("transition-opacity duration-150", loading && "opacity-0")}>{children}</span>
      {loading && (
        <span className="absolute inset-0 grid place-items-center" role="status">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          <span className="sr-only">{loadingLabel}</span>
        </span>
      )}
    </button>
  );
}

/** Errors nudge once (re-keyed per attempt, so a repeat failure nudges again) and are announced to screen readers. */
export function AuthNotice({ message, attempt }: { message: string | null; attempt: number }) {
  if (!message) return null;
  return (
    <p key={attempt} role="alert" className="auth-shake rounded-xl border border-pub-error/40 bg-pub-error/10 px-4 py-3 text-body-sm text-pub-text">
      {message}
    </p>
  );
}

export function AuthLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <Link href={href} className={cn("cursor-pointer font-semibold text-pub-accent-text underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pub-accent", className)}>
      {children}
    </Link>
  );
}
