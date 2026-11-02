import { redirect } from "next/navigation";
import { getUserContext } from "@/server/auth/user-context";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { Card } from "@/components/foundations/Card";
import { ProjectIntakeForm } from "@/components/dashboard/ProjectIntakeForm";

export default async function NewProjectPage() {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login?next=/dashboard/projects/new");

  if (!ctx.organizationId) {
    return (
      <div className="flex flex-col gap-8">
        <PageHeader title="New project" />
        <Card>
          <p className="text-body text-text-secondary dark:text-text-secondary-dark">
            We couldn&apos;t find an organization for your account. Please contact support.
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="New project" description="Tell us what you're looking to build — we'll follow up with a quote." />
      <Card>
        <ProjectIntakeForm organizationId={ctx.organizationId} />
      </Card>
    </div>
  );
}

