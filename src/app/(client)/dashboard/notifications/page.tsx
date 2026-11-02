import { PageHeader } from "@/components/dashboard/PageHeader";
import { NotificationList } from "@/components/dashboard/NotificationList";

export default function ClientNotificationsPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Notifications" />
      <NotificationList />
    </div>
  );
}
