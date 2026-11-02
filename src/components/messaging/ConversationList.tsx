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
    <div className="divide-y divide-border-subtle dark:divide-border-subtle-dark">
      {conversations.map((c) => (
        <Link
          key={c.id}
          href={`${basePath}/${c.id}`}
          className="flex items-center gap-3 px-2 py-3 transition-colors hover:bg-background dark:hover:bg-surface-dark-raised"
        >
          <div
            className={cn(
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-body-sm font-medium",
              "bg-border-subtle text-text-secondary dark:bg-border-subtle-dark dark:text-text-secondary-dark"
            )}
            aria-hidden="true"
          >
            {c.title.slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <p className={cn("truncate text-body-sm", c.unreadCount > 0 ? "font-semibold text-text-primary dark:text-text-primary-dark" : "font-medium text-text-primary dark:text-text-primary-dark")}>
                {c.title}
              </p>
              {c.lastMessage && (
                <span className="shrink-0 text-caption text-text-tertiary">
                  {new Date(c.lastMessage.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                </span>
              )}
            </div>
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-caption text-text-tertiary">
                {c.subtitle ? `${c.subtitle} · ` : ""}{c.lastMessage?.body ?? "No messages yet"}
              </p>
              <div className="flex shrink-0 items-center gap-1.5">
                {c.archivedAt && (
                  <span className="rounded-full border border-border-subtle px-1.5 py-0.5 text-[10px] font-medium text-text-tertiary dark:border-border-subtle-dark">
                    Archived
                  </span>
                )}
                {!c.archivedAt && c.leftAt && (
                  <span className="rounded-full border border-border-subtle px-1.5 py-0.5 text-[10px] font-medium text-text-tertiary dark:border-border-subtle-dark">
                    Left
                  </span>
                )}
                {c.unreadCount > 0 && (
                  <span className="flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold text-background">
                    {c.unreadCount > 9 ? "9+" : c.unreadCount}
                  </span>
                )}
              </div>
            </div>
          </div>
        </Link>
      ))}
    </div>
  );
}
