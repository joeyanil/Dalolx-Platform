"use client";
import { forwardRef, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

interface FieldProps { error?: string; label?: string; hint?: string }

/** The shared look of every text-like control: a sunk clay well that glows in the accent colour when focused. */
const CONTROL =
  "clay-well w-full rounded-[16px] px-4 text-body text-dash-text placeholder:text-dash-text-3 transition-[box-shadow,background-color] duration-200 " +
  "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-dash-accent/25 disabled:cursor-not-allowed disabled:opacity-60";

function Field({ id, label, hint, error, children }: FieldProps & { id: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      {label && <label htmlFor={id} className="text-body-sm font-semibold text-dash-text">{label}</label>}
      {children}
      {hint && !error && <p id={`${id}-hint`} className="text-caption text-dash-text-3">{hint}</p>}
      {error && <p id={`${id}-error`} role="alert" className="text-caption font-medium text-dash-crit">{error}</p>}
    </div>
  );
}

const describedBy = (id: string, error?: string, hint?: string) => cn(error && `${id}-error`, hint && !error && `${id}-hint`) || undefined;

interface InputProps extends InputHTMLAttributes<HTMLInputElement>, FieldProps {}
export const Input = forwardRef<HTMLInputElement, InputProps>(({ error, label, hint, id, className, ...props }, ref) => {
  const inputId = id ?? props.name ?? "field";
  return (
    <Field id={inputId} label={label} hint={hint} error={error}>
      <input ref={ref} id={inputId} aria-invalid={Boolean(error) || undefined} aria-describedby={describedBy(inputId, error, hint)} className={cn(CONTROL, "h-12", error && "ring-2 ring-dash-crit/60", className)} {...props} />
    </Field>
  );
});
Input.displayName = "Input";

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement>, FieldProps {}
export const Select = forwardRef<HTMLSelectElement, SelectProps>(({ error, label, hint, id, className, children, ...props }, ref) => {
  const selectId = id ?? props.name ?? "field";
  return (
    <Field id={selectId} label={label} hint={hint} error={error}>
      <select ref={ref} id={selectId} aria-invalid={Boolean(error) || undefined} aria-describedby={describedBy(selectId, error, hint)} className={cn(CONTROL, "h-12 cursor-pointer", error && "ring-2 ring-dash-crit/60", className)} {...props}>
        {children}
      </select>
    </Field>
  );
});
Select.displayName = "Select";

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement>, FieldProps {}
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(({ error, label, hint, id, className, ...props }, ref) => {
  const areaId = id ?? props.name ?? "field";
  return (
    <Field id={areaId} label={label} hint={hint} error={error}>
      <textarea ref={ref} id={areaId} aria-invalid={Boolean(error) || undefined} aria-describedby={describedBy(areaId, error, hint)} className={cn(CONTROL, "min-h-[120px] py-3 leading-relaxed", error && "ring-2 ring-dash-crit/60", className)} {...props} />
    </Field>
  );
});
Textarea.displayName = "Textarea";
