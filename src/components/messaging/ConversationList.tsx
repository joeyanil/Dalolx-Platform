import Link from "next/link";
import { cn } from "@/lib/cn";

export interface ConversationSummary {
  id: string;
  type: "project" | "direct";
  title: string;
  subtitle: string | null;
  lastMessage: { body: string; createdAt: string; senderId: string } | null;
  unreadCount: number;
  archivedAt: string | null;
  leftAt: string | null;
}

export function ConversationList({ conversations, basePath }: { conversations: ConversationSummary[]; basePath: string }) {
  return (
    <ul className="clay divide-y divide-dash-line/60 p-2" aria-label="Conversations">
      {conversations.map((c) => (
        <li key={c.id}>
          <Link
            href={`${basePath}/${c.id}`}
            className="flex min-h-[64px] items-center gap-3.5 rounded-2xl p-3 transition-colors hover:bg-dash-soft/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-dash-accent sm:p-4"
          >
            <span aria-hidden="true" className="clay-well grid h-11 w-11 shrink-0 place-items-center rounded-full text-body-sm font-bold text-dash-accent">
              {c.title.slice(0, 1).toUpperCase()}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2">
                <span className={cn("truncate text-body-sm text-dash-text", c.unreadCount > 0 ? "font-bold" : "font-medium")}>
                  {c.unreadCount > 0 && <span className="sr-only">{c.unreadCount} unread. </span>}{c.title}
                </span>
                {c.lastMessage && (
                  <span className="shrink-0 text-caption text-dash-text-3">
                    {new Date(c.lastMessage.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                  </span>
                )}
              </span>
              <span className="mt-0.5 flex items-center justify-between gap-2">
                <span className={cn("truncate text-caption", c.unreadCount > 0 ? "text-dash-text-2" : "text-dash-text-3")}>
                  {c.subtitle ? `${c.subtitle} · ` : ""}{c.lastMessage?.body ?? "No messages yet"}
                </span>
                <span className="flex shrink-0 items-center gap-1.5">
                  {c.archivedAt && <span className="rounded-full border border-dash-line px-2 py-0.5 text-caption font-medium text-dash-text-3">Archived</span>}
                  {!c.archivedAt && c.leftAt && <span className="rounded-full border border-dash-line px-2 py-0.5 text-caption font-medium text-dash-text-3">Left</span>}
                  {c.unreadCount > 0 && (
                    <span aria-hidden="true" className="grid h-5 min-w-5 place-items-center rounded-full bg-dash-accent px-1.5 text-[11px] font-bold text-dash-accent-ink">
                      {c.unreadCount > 9 ? "9+" : c.unreadCount}
                    </span>
                  )}
                </span>
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
