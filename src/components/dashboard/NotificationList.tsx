"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck } from "lucide-react";
import { EmptyState } from "@/components/foundations/EmptyState";
import { Skeleton } from "@/components/foundations/Skeleton";
import { ErrorState } from "@/components/foundations/ErrorState";
import { cn } from "@/lib/cn";
import { Tick } from "@/components/dashboard/ui/Tick";
import { relativeDays } from "@/lib/project-status";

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
      if (!res.ok) throw new Error("We couldn't load your notifications. Check your connection and try again.");
      const data = await res.json();
      setNotifications(data.notifications ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't load your notifications. Please try again.");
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
    return <EmptyState icon={<Bell className="h-6 w-6" />} title="Nothing new yet" description="When a quote is ready, a milestone is delivered, a payment is verified or someone replies, you'll see it here first." />;
  }

  const unread = notifications.filter((n) => !n.read_at);
  async function markAllRead() {
    const now = new Date().toISOString();
    setNotifications((prev) => prev?.map((n) => (n.read_at ? n : { ...n, read_at: now })) ?? null);
    await Promise.all(unread.map((n) => fetch(`/api/notifications/${n.id}/read`, { method: "POST" }).catch(() => undefined)));
  }
  const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);
  const groups = [
    { label: "Today", items: notifications.filter((n) => new Date(n.created_at) >= startOfToday) },
    { label: "Earlier", items: notifications.filter((n) => new Date(n.created_at) < startOfToday) },
  ].filter((g) => g.items.length > 0);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-body-sm font-semibold text-dash-text-2">{unread.length === 0 ? <><Tick className="h-5 w-5 text-dash-good" />You&rsquo;re all caught up.</> : `${unread.length} unread`}</p>
        {unread.length > 0 && (
          <button type="button" onClick={markAllRead} className="clay clay-press inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full px-5 text-body-sm font-semibold text-dash-text">
            <CheckCheck className="h-4 w-4" aria-hidden="true" /> Mark all as read
          </button>
        )}
      </div>
      {groups.map((g) => (
        <section key={g.label} aria-label={g.label}>
          <h2 className="mb-2 text-caption font-semibold text-dash-text-3">{g.label}</h2>
          <ul className="clay clay-stagger divide-y divide-dash-line/60 p-2">
            {g.items.map((n) => (
              <li key={n.id}>
                <button type="button" onClick={() => handleClick(n)} className="flex w-full cursor-pointer items-start gap-3 rounded-2xl p-3 text-left transition-colors hover:bg-dash-soft/60 sm:p-4">
                  <span aria-hidden="true" className={cn("relative mt-2 h-2.5 w-2.5 shrink-0 rounded-full transition-colors duration-500", n.read_at ? "border border-dash-text-3" : "dash-ping bg-dash-accent")} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <span className={cn("text-body-sm text-dash-text", n.read_at ? "font-medium" : "font-bold")}><span className="sr-only">{n.read_at ? "Read: " : "Unread: "}</span>{n.title}</span>
                      <span className="text-caption text-dash-text-3">{g.label === "Today" ? new Date(n.created_at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }) : relativeDays(n.created_at)}</span>
                    </span>
                    {n.body && <span className="mt-0.5 block text-body-sm text-dash-text-2">{n.body}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
