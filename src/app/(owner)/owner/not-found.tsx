import Link from "next/link";
import { FileQuestion } from "lucide-react";
import { EmptyState } from "@/components/foundations/EmptyState";

export default function OwnerNotFound() {
  return (
    <div className="flex flex-col gap-8">
      <EmptyState
        icon={<FileQuestion className="h-6 w-6" />}
        title="Not found"
        description="This page doesn't exist, or isn't available to your account."
        action={
          <Link
            href="/owner"
            className="inline-flex h-9 items-center rounded-md bg-action px-4 text-body-sm font-medium text-background hover:bg-action-hover dark:bg-action-dark dark:text-action-active dark:hover:bg-action-dark-hover"
          >
            Back to overview
          </Link>
        }
      />
    </div>
  );
}
