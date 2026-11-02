"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/foundations/Button";
import { Dialog } from "@/components/foundations/Dialog";
import type { DirectMessageTarget } from "@/server/messaging/direct-targets";

const TEXT = "text-body-sm text-text-secondary dark:text-text-secondary-dark";

/**
 * "New message" picker. `targets` is computed on the server from the same rule the API enforces, so this is never a user directory;
 * the API checks eligibility again when a person is picked. Starting a conversation that already exists opens the existing one.
 */
export function NewMessageDialog({ targets, basePath }: { targets: DirectMessageTarget[]; basePath: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shown = targets.filter((t) => t.name.toLowerCase().includes(query.trim().toLowerCase()));

  async function start(userId: string) {
    if (pending) return;
    setPending(userId);
    setError(null);
    try {
      const res = await fetch("/api/conversations/direct", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ otherUserId: userId }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || typeof data.conversationId !== "string") {
        setError(typeof data.error === "string" ? data.error : "Could not start the conversation. Please try again.");
        return;
      }
      setOpen(false);
      router.push(`${basePath}/${data.conversationId}`);
    } catch {
      setError("Could not start the conversation. Please try again.");
    } finally {
      setPending(null);
    }
  }

  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>New message</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="New message" footer={<Button variant="ghost" onClick={() => setOpen(false)}>Close</Button>}>
        {targets.length === 0 ? (
          <p className={TEXT}>You can message people who work with you on a project. Once someone is assigned to one of your projects, they will appear here.</p>
        ) : (
          <div className="flex flex-col gap-3">
            <label htmlFor="new-message-search" className="text-body-sm font-medium text-text-primary dark:text-text-primary-dark">Find a person</label>
            <input
              id="new-message-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="rounded-md border border-border-subtle bg-surface px-3 py-2 text-body-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-border-subtle-dark dark:bg-surface-dark dark:text-text-primary-dark"
            />
            {shown.length === 0 ? (
              <p className={TEXT}>No one matches that name.</p>
            ) : (
              <ul className="flex max-h-72 flex-col divide-y divide-border-subtle overflow-y-auto dark:divide-border-subtle-dark" aria-label="People you can message">
                {shown.map((t) => (
                  <li key={t.userId}>
                    <button
                      type="button"
                      disabled={pending !== null}
                      onClick={() => start(t.userId)}
                      className="flex w-full flex-col items-start gap-0.5 px-1 py-3 text-left hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60 dark:hover:bg-surface-muted-dark"
                    >
                      <span className="text-body-sm font-medium text-text-primary dark:text-text-primary-dark">{t.name}</span>
                      <span className="text-caption text-text-tertiary">{[t.roleLabel, t.projects.join(", ")].filter(Boolean).join(" · ")}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {error && <p role="alert" className="mt-3 text-caption text-error">{error}</p>}
      </Dialog>
    </>
  );
}
