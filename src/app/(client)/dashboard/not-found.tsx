import Link from "next/link";
import { FileQuestion } from "lucide-react";
import { EmptyState } from "@/components/foundations/EmptyState";

// 09_DASHBOARD_UI_SPEC.md §2 (Project detail row) + 12_TESTING_ACCEPTANCE_
// SPEC.md §2.6 / Invariant 3: a cross-org project ID and a genuinely
// nonexistent one must look identical — "friendly not found," never a
// technical 404 or anything that confirms/denies existence. This is the
// boundary every `notFound()` call in this route group now actually
// reaches (previously: Next's unstyled default 404, since no not-found.tsx
// existed anywhere in the app).
export default function DashboardNotFound() {
  return (
    <div className="flex flex-col gap-8">
      <EmptyState
        icon={<FileQuestion className="h-6 w-6" />}
        title="Not found"
        description="This page doesn't exist, or isn't available to your account."
        action={
          <Link
            href="/dashboard"
            className="inline-flex h-9 items-center rounded-md bg-action px-4 text-body-sm font-medium text-background hover:bg-action-hover dark:bg-action-dark dark:text-action-active dark:hover:bg-action-dark-hover"
          >
            Back to dashboard
          </Link>
        }
      />
    </div>
  );
}
