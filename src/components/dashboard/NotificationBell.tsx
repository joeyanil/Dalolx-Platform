"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { Bell } from "lucide-react";
import { cn } from "@/lib/cn";

interface NotificationItem {
  id: string;
  title: string;
  body: string | null;
  link: string | null;
  read_at: string | null;
  created_at: string;
}

const POLL_INTERVAL_MS = 30000;

export function NotificationBell() {
  const router = useRouter();
  const pathname = usePathname();
  // Owner has no dedicated notifications page of its own — founders/owners
  // already reach /team/notifications (the original gate protocol's
  // note), so "See all" follows that same reuse rather than 404ing.
  const seeAllHref = pathname.startsWith("/dashboard") ? "/dashboard/notifications" : "/team/notifications";
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  async function load() {
    try {
      const res = await fetch("/api/notifications?limit=15");
      if (!res.ok) return;
      const data = await res.json();
      setNotifications(data.notifications ?? []);
      setUnreadCount(data.unreadCount ?? 0);
    } catch {
      // best-effort — a failed poll just tries again next interval
    }
  }

  useEffect(() => {
    load();
    const interval = setInterval(load, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  async function handleClick(notification: NotificationItem) {
    setOpen(false);
    if (!notification.read_at) {
      setNotifications((prev) => prev.map((n) => (n.id === notification.id ? { ...n, read_at: new Date().toISOString() } : n)));
      setUnreadCount((prev) => Math.max(0, prev - 1));
      fetch(`/api/notifications/${notification.id}/read`, { method: "POST" }).catch(() => {});
    }
    if (notification.link) router.push(notification.link);
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ""}`}
        className="relative flex h-9 w-9 items-center justify-center rounded-md text-text-secondary hover:bg-background hover:text-text-primary dark:text-text-secondary-dark dark:hover:bg-surface-dark-raised dark:hover:text-text-primary-dark"
      >
        <Bell className="h-5 w-5" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-error px-1 text-[10px] font-medium leading-none text-background">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-11 z-20 w-80 max-w-[90vw] rounded-lg border border-border-subtle bg-surface shadow-lg dark:border-border-subtle-dark dark:bg-surface-dark">
          <div className="max-h-96 overflow-y-auto">
            {notifications.length === 0 ? (
              <p className="p-4 text-body-sm text-text-tertiary">No notifications yet.</p>
            ) : (
              notifications.map((n) => (
                <button
                  key={n.id}
                  onClick={() => handleClick(n)}
                  className={cn(
                    "flex w-full flex-col gap-0.5 border-b border-border-subtle px-4 py-3 text-left last:border-0 hover:bg-background dark:border-border-subtle-dark dark:hover:bg-surface-dark-raised",
                    !n.read_at && "bg-accent/5"
                  )}
                >
                  <span className="text-body-sm font-medium text-text-primary dark:text-text-primary-dark">{n.title}</span>
                  {n.body && <span className="text-caption text-text-secondary dark:text-text-secondary-dark line-clamp-2">{n.body}</span>}
                </button>
              ))
            )}
          </div>
          <Link
            href={seeAllHref}
            onClick={() => setOpen(false)}
            className="block border-t border-border-subtle px-4 py-3 text-center text-body-sm font-medium text-accent-text hover:bg-background dark:border-border-subtle-dark dark:text-accent-text-dark dark:hover:bg-surface-dark-raised"
          >
            See all notifications
          </Link>
        </div>
      )}
    </div>
  );
}
