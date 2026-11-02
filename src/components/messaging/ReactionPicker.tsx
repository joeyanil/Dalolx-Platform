"use client";
import { useEffect, useRef, useState } from "react";
import { SmilePlus } from "lucide-react";
import { cn } from "@/lib/cn";

// No fixed emoji enum at the DB layer (fn_toggle_reaction just checks
// char_length(emoji) between 1 and 8 — migration 0026) — this palette is a
// product/UX choice, not a schema constraint, picked as a small, common set
// rather than a full picker library (motion addendum §53's "don't add a
// dependency the stack can't cleanly do without").
const EMOJI_PALETTE = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

interface ReactionPickerProps {
  onPick: (emoji: string) => void;
  align?: "left" | "right";
}

export function ReactionPicker({ onPick, align = "left" }: ReactionPickerProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Add reaction"
        className="flex h-6 w-6 items-center justify-center rounded-full text-text-tertiary hover:bg-background hover:text-text-primary dark:hover:bg-surface-dark-raised dark:hover:text-text-primary-dark"
      >
        <SmilePlus className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      {open && (
        <div
          className={cn(
            "absolute top-7 z-20 flex gap-0.5 rounded-full border border-border-subtle bg-surface p-1 shadow-md dark:border-border-subtle-dark dark:bg-surface-dark",
            align === "right" ? "right-0" : "left-0"
          )}
        >
          {EMOJI_PALETTE.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => { onPick(emoji); setOpen(false); }}
              className="flex h-7 w-7 items-center justify-center rounded-full text-body hover:bg-background dark:hover:bg-surface-dark-raised"
              aria-label={`React with ${emoji}`}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface ReactionsBarProps {
  reactions: { user_id: string; emoji: string }[];
  currentUserId: string;
  onToggle: (emoji: string) => void;
}

export function ReactionsBar({ reactions, currentUserId, onToggle }: ReactionsBarProps) {
  if (reactions.length === 0) return null;

  const grouped = new Map<string, string[]>();
  for (const r of reactions) {
    grouped.set(r.emoji, [...(grouped.get(r.emoji) ?? []), r.user_id]);
  }

  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {[...grouped.entries()].map(([emoji, userIds]) => {
        const reactedByMe = userIds.includes(currentUserId);
        return (
          <button
            key={emoji}
            type="button"
            onClick={() => onToggle(emoji)}
            className={cn(
              "flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-caption",
              reactedByMe
                ? "border-accent/40 bg-accent/10 text-accent-text dark:border-accent-dark/40 dark:bg-accent-dark/10 dark:text-accent-text-dark"
                : "border-border-subtle bg-surface text-text-secondary dark:border-border-subtle-dark dark:bg-surface-dark dark:text-text-secondary-dark"
            )}
            aria-label={`${emoji} reaction, ${userIds.length} ${userIds.length === 1 ? "person" : "people"}${reactedByMe ? ", including you" : ""}`}
          >
            <span>{emoji}</span>
            <span>{userIds.length}</span>
          </button>
        );
      })}
    </div>
  );
}
