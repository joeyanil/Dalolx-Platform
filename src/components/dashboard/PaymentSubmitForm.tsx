"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/foundations/Button";
import { Input } from "@/components/foundations/Input";
import { FileField } from "@/components/forms/FileField";
import { useFileUpload } from "@/hooks/useFileUpload";

// Master Spec §11.1: local (CBE, Telebirr) vs international (USDT TRC20,
// Payoneer). Migration 0033 brought payments.method's CHECK constraint in
// line with 02_DATABASE_SPEC.md §7's real enum — this form previously sent
// the old generic bank_transfer/mobile_money/other placeholders (a comment
// here used to explain that as a deliberate, separate decision), which no
// longer exist as valid values at all: every submission through this form
// was failing at the DB layer regardless of what a person picked.
const METHODS = [
  { value: "cbe", label: "Bank transfer (CBE)" },
  { value: "telebirr", label: "Mobile money (Telebirr)" },
  { value: "usdt_trc20", label: "USDT (TRC20)" },
  { value: "payoneer", label: "Payoneer" },
] as const;

export function PaymentSubmitForm({ organizationId }: { organizationId: string }) {
  const router = useRouter();
  const { upload, uploading, error: uploadError, setError: setUploadError } = useFileUpload();
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [method, setMethod] = useState<(typeof METHODS)[number]["value"]>("cbe");
  const [reference, setReference] = useState("");
  const [transactionDatetime, setTransactionDatetime] = useState("");
  const [screenshot, setScreenshot] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!screenshot) return setError("attach a screenshot of the transaction");
    setSubmitting(true);
    try {
      const uploaded = await upload(screenshot, "payment_evidence", { organizationId });
      if (!uploaded) return; // useFileUpload already set its own error message

      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationId,
          amount,
          currency,
          method,
          screenshotFileId: uploaded.fileId,
          transactionReference: reference,
          transactionDatetime: new Date(transactionDatetime).toISOString(),
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "could not submit payment");
      }
      setSuccess(true);
      setAmount("");
      setReference("");
      setTransactionDatetime("");
      setScreenshot(null);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "could not submit payment");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label="Amount"
          name="amount"
          type="number"
          min="0.01"
          step="0.01"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          required
        />
        <Input
          label="Currency"
          name="currency"
          value={currency}
          onChange={(e) => setCurrency(e.target.value.toUpperCase())}
          maxLength={3}
          required
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="method" className="text-label font-medium text-text-primary dark:text-text-primary-dark">
          Payment method
        </label>
        <select
          id="method"
          value={method}
          onChange={(e) => setMethod(e.target.value as typeof method)}
          className="h-10 rounded-md border border-border-subtle bg-surface px-3 text-body text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-border-subtle-dark dark:bg-surface-dark dark:text-text-primary-dark"
        >
          {METHODS.map((m) => (
            <option key={m.value} value={m.value}>{m.label}</option>
          ))}
        </select>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label="Transaction / reference ID"
          name="reference"
          value={reference}
          onChange={(e) => setReference(e.target.value)}
          hint="From your bank or mobile money receipt"
          required
        />
        <Input
          label="Date & time of transaction"
          name="transactionDatetime"
          type="datetime-local"
          value={transactionDatetime}
          onChange={(e) => setTransactionDatetime(e.target.value)}
          required
        />
      </div>

      <FileField
        label="Screenshot of the transaction"
        hint="PNG, JPEG, or PDF, up to 10MB"
        accept="image/png,image/jpeg,image/webp,application/pdf"
        selectedFileName={screenshot?.name ?? null}
        uploading={uploading}
        error={uploadError ?? undefined}
        onSelect={(file) => { setScreenshot(file); setUploadError(null); }}
        onClear={() => setScreenshot(null)}
        required
        allowCamera
      />

      {error && <p role="alert" className="text-body-sm text-error">{error}</p>}
      {success && <p className="text-body-sm text-success">Payment submitted — we&apos;ll verify it shortly.</p>}

      <div>
        <Button type="submit" loading={submitting || uploading}>Submit payment</Button>
      </div>
    </form>
  );
}
