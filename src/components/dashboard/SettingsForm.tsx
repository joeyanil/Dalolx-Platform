"use client";
import { useEffect, useState } from "react";
import { Card } from "@/components/foundations/Card";

const EVENT_TYPES: { value: string; label: string }[] = [
  { value: "message.new", label: "New messages" },
  { value: "project.submitted", label: "New project requests" },
  { value: "project.consultation_scheduled", label: "Projects moved to consultation" },
  { value: "project.member_assigned", label: "Project assignments" },
  { value: "project.on_hold", label: "My project put on hold" },
  { value: "milestone.review_reminder", label: "Milestone review reminders" },
  { value: "milestone.review_overdue", label: "Milestone reviews overdue (team)" },
  { value: "milestone.review_lapsed_client", label: "Milestone review period ended" },
  { value: "account.password_changed", label: "Password changed (security)" },
  { value: "dispute.resolved", label: "Dispute resolved" },
  { value: "project.hold_reminder", label: "Project on-hold reminders" },
  { value: "project.hold_escalated", label: "Project on-hold escalations" },
  { value: "project.hold_needs_review", label: "Projects on hold needing a decision" },
  { value: "change_request.submitted", label: "New change requests" },
  { value: "change_request.decided", label: "Change request decisions" },
  { value: "quote.sent", label: "Quotes sent" },
  { value: "quote.responded", label: "Quote responses" },
  { value: "contract.sent", label: "Contracts sent" },
  { value: "contract.accepted", label: "Contracts accepted" },
  { value: "payment.submitted", label: "Payments submitted" },
  { value: "payment.verified", label: "Payments verified" },
  { value: "payment.rejected", label: "Payments rejected" },
  { value: "refund.issued", label: "Refunds issued" },
  { value: "milestone.delivered", label: "Milestones delivered" },
  { value: "milestone.approved", label: "Milestones approved" },
  { value: "milestone.revision_requested", label: "Milestone revisions requested" },
  { value: "dispute.opened", label: "Disputes opened" },
  { value: "system.ownership_transferred", label: "Ownership transfers" },
  { value: "testimonial.submitted", label: "New client feedback" },
  { value: "testimonial.edited", label: "Changes to your published feedback" },
  { value: "testimonial.reconsented", label: "Clients allowing feedback to be published again" },
  { value: "task.assigned", label: "Tasks assigned to you" },
  { value: "support.submitted", label: "New support requests" },
  { value: "support.updated", label: "Replies to your support requests" },
];

interface PreferenceRow { channel: string; event_type: string; enabled: boolean }

export function SettingsForm() {
  const [preferences, setPreferences] = useState<PreferenceRow[] | null>(null);
  const [prefError, setPrefError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/notification-preferences")
      .then((res) => res.json())
      .then((data) => setPreferences(data.preferences ?? []))
      .catch(() => setPrefError("unable to load notification preferences"));
  }, []);

  function isEmailEnabled(eventType: string): boolean {
    const row = preferences?.find((p) => p.channel === "email" && p.event_type === eventType);
    return row ? row.enabled : true; // absence of a row means enabled — matches the DB's own default
  }

  async function toggleEmailPreference(eventType: string) {
    const nextEnabled = !isEmailEnabled(eventType);
    setPreferences((prev) => {
      const existing = prev ?? [];
      const withoutThis = existing.filter((p) => !(p.channel === "email" && p.event_type === eventType));
      return [...withoutThis, { channel: "email", event_type: eventType, enabled: nextEnabled }];
    });
    try {
      await fetch("/api/notification-preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel: "email", eventType, enabled: nextEnabled }),
      });
    } catch {
      setPrefError("a preference didn't save — try again");
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <Card>
        <h2 className="mb-1 text-h4 font-medium text-text-primary dark:text-text-primary-dark">Email notifications</h2>
        <p className="mb-4 text-body-sm text-text-secondary dark:text-text-secondary-dark">
          In-app notifications always appear in your notification bell. Choose which ones also send an email.
        </p>
        {prefError && <p role="alert" className="mb-3 text-body-sm text-error">{prefError}</p>}
        <div className="divide-y divide-border-subtle dark:divide-border-subtle-dark">
          {EVENT_TYPES.map((et) => (
            <label key={et.value} className="flex items-center justify-between py-3">
              <span className="text-body text-text-primary dark:text-text-primary-dark">{et.label}</span>
              <input
                type="checkbox"
                checked={preferences ? isEmailEnabled(et.value) : true}
                disabled={!preferences}
                onChange={() => toggleEmailPreference(et.value)}
                className="h-5 w-5 rounded border-border-strong accent-action dark:border-border-strong-dark"
              />
            </label>
          ))}
        </div>
      </Card>
    </div>
  );
}
