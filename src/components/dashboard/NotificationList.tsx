"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell } from "lucide-react";
import { EmptyState } from "@/components/foundations/EmptyState";
import { Skeleton } from "@/components/foundations/Skeleton";
import { ErrorState } from "@/components/foundations/ErrorState";
import { cn } from "@/lib/cn";

interface NotificationItem {
  id: string;
  title: string;
  body: string | null;
  link: string | null;
  read_at: string | null;
  created_at: string;
}

export function NotificationList() {
  const router = useRouter();
  const [notifications, setNotifications] = useState<NotificationItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setError(null);
    try {
      const res = await fetch("/api/notifications?limit=100");
      if (!res.ok) throw new Error("unable to load notifications");
      const data = await res.json();
      setNotifications(data.notifications ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "unable to load notifications");
    }
  }

  useEffect(() => { load(); }, []);

  async function handleClick(notification: NotificationItem) {
    if (!notification.read_at) {
      setNotifications((prev) => prev?.map((n) => (n.id === notification.id ? { ...n, read_at: new Date().toISOString() } : n)) ?? null);
      fetch(`/api/notifications/${notification.id}/read`, { method: "POST" }).catch(() => {});
    }
    if (notification.link) router.push(notification.link);
  }

  if (error) return <ErrorState message={error} onRetry={load} />;
  if (notifications === null) {
    return (
      <div className="flex flex-col gap-2">
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full" />)}
      </div>
    );
  }
  if (notifications.length === 0) {
    return <EmptyState icon={<Bell className="h-6 w-6" />} title="No notifications yet" description="Updates on your projects, payments, and messages will show up here." />;
  }

  return (
    <div className="divide-y divide-border-subtle border-t border-border-subtle dark:divide-border-subtle-dark dark:border-border-subtle-dark">
      {notifications.map((n) => (
        <button
          key={n.id}
          onClick={() => handleClick(n)}
          className={cn(
            "flex w-full flex-col gap-1 px-1 py-4 text-left hover:bg-background dark:hover:bg-surface-dark-raised",
            !n.read_at && "bg-accent/5"
          )}
        >
          <div className="flex items-center justify-between">
            <span className="text-body font-medium text-text-primary dark:text-text-primary-dark">{n.title}</span>
            <span className="text-caption text-text-tertiary">{new Date(n.created_at).toLocaleString()}</span>
          </div>
          {n.body && <span className="text-body-sm text-text-secondary dark:text-text-secondary-dark">{n.body}</span>}
        </button>
      ))}
    </div>
  );
}
