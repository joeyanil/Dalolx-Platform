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
        aria-label={unreadCount > 0 ? `${unreadCount > 9 ? "9+" : unreadCount} unread notifications` : "Notifications"}
        className="clay clay-press relative inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-dash-text-2 hover:text-dash-text"
      >
        <Bell className="h-5 w-5" aria-hidden="true" />
        {unreadCount > 0 && (
          <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-dash-crit px-1 text-[11px] font-bold leading-none text-white dark:text-[#2b0b07]">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="clay clay-rise absolute right-0 top-14 z-40 w-80 max-w-[90vw] overflow-hidden">
          <div className="max-h-96 overflow-y-auto">
            {notifications.length === 0 ? (
              <p className="p-4 text-body-sm text-dash-text-3">No notifications yet.</p>
            ) : (
              notifications.map((n) => (
                <button
                  key={n.id}
                  onClick={() => handleClick(n)}
                  className={cn(
                    "flex w-full flex-col gap-0.5 border-b border-dash-line px-4 py-3 text-left last:border-0 hover:bg-dash-soft",
                    !n.read_at && "bg-dash-accent/5"
                  )}
                >
                  <span className="text-body-sm font-medium text-dash-text">{n.title}</span>
                  {n.body && <span className="text-caption text-dash-text-2 line-clamp-2">{n.body}</span>}
                </button>
              ))
            )}
          </div>
          <Link
            href={seeAllHref}
            onClick={() => setOpen(false)}
            className="block border-t border-dash-line px-4 py-3 text-center text-body-sm font-medium text-dash-accent hover:bg-dash-soft"
          >
            See all notifications
          </Link>
        </div>
      )}
    </div>
  );
}
