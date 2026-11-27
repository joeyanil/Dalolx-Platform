import { PageHeader } from "@/components/dashboard/PageHeader";
import { NotificationList } from "@/components/dashboard/NotificationList";

export default function TeamNotificationsPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Notifications" description="What moved on your projects and payments, newest first. Tap one to go straight to it." />
      <NotificationList />
    </div>
  );
}
