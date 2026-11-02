"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/foundations/Button";
import { Input } from "@/components/foundations/Input";
import { Dialog } from "@/components/foundations/Dialog";

interface Item {
  description: string;
  amount: string;
}

// POST /api/quotes creates a draft quote_version; POST /api/quotes/:id/send
// moves it to 'sent'. This form chains both in one submit — a lingering,
// never-sent draft has no UI surface to resume from yet, so exposing that
// two-step split here would just be a way to lose a quote silently.
export function QuoteBuilderForm({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Item[]>([{ description: "", amount: "" }]);
  const [depositPercent, setDepositPercent] = useState("50");
  const [currency, setCurrency] = useState("USD");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const total = items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

  function updateItem(index: number, field: keyof Item, value: string) {
    setItems((prev) => prev.map((item, i) => (i === index ? { ...item, [field]: value } : item)));
  }

  async function submit() {
    const validItems = items.filter((i) => i.description.trim() && Number(i.amount) > 0);
    if (validItems.length === 0) return setError("add at least one line item");
    setLoading(true);
    setError(null);
    try {
      const createRes = await fetch("/api/quotes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          depositPercent: Number(depositPercent),
          currency,
          items: validItems.map((i) => ({ description: i.description.trim(), amount: Number(i.amount) })),
        }),
      });
      const createData = await createRes.json().catch(() => ({}));
      if (!createRes.ok) throw new Error(createData.error ?? "could not create quote");

      const sendRes = await fetch(`/api/quotes/${createData.quoteVersionId}/send`, { method: "POST" });
      if (!sendRes.ok) {
        const sendData = await sendRes.json().catch(() => ({}));
        throw new Error(sendData.error ?? "quote was created but could not be sent — check the project page and retry");
      }

      setOpen(false);
      setItems([{ description: "", amount: "" }]);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "could not create quote");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>New quote</Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Build a quote"
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button loading={loading} onClick={submit}>Create & send to client</Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            {items.map((item, i) => (
              <div key={i} className="flex items-end gap-2">
                <div className="flex-1">
                  <Input
                    label={i === 0 ? "Line item" : undefined}
                    value={item.description}
                    onChange={(e) => updateItem(i, "description", e.target.value)}
                    placeholder="e.g. Design & prototyping"
                  />
                </div>
                <div className="w-28">
                  <Input
                    label={i === 0 ? "Amount" : undefined}
                    type="number"
                    min="0"
                    step="0.01"
                    value={item.amount}
                    onChange={(e) => updateItem(i, "amount", e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  aria-label="Remove line item"
                  onClick={() => setItems((prev) => prev.filter((_, idx) => idx !== i))}
                  disabled={items.length === 1}
                  className="mb-2 text-text-tertiary hover:text-error disabled:opacity-30"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => setItems((prev) => [...prev, { description: "", amount: "" }])}
              className="inline-flex w-fit items-center gap-1 text-body-sm font-medium text-accent-text hover:underline dark:text-accent-text-dark"
            >
              <Plus className="h-3.5 w-3.5" /> Add line item
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Input label="Deposit %" type="number" min="0" max="100" value={depositPercent} onChange={(e) => setDepositPercent(e.target.value)} />
            <Input label="Currency" value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} maxLength={3} />
          </div>

          <p className="text-body-sm text-text-secondary dark:text-text-secondary-dark">
            Total: {total.toLocaleString(undefined, { style: "currency", currency: currency || "USD" })}
          </p>

          {error && <p role="alert" className="text-caption text-error">{error}</p>}
        </div>
      </Dialog>
    </>
  );
}
