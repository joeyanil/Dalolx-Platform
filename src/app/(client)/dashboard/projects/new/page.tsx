import { redirect } from "next/navigation";
import { getUserContext } from "@/server/auth/user-context";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { Card } from "@/components/foundations/Card";
import { ProjectIntakeForm } from "@/components/dashboard/ProjectIntakeForm";
import { CreateOrganizationForm } from "@/components/dashboard/CreateOrganizationForm";

export default async function NewProjectPage() {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login?next=/dashboard/projects/new");

  if (!ctx.organizationId) {
    // A self-registered client has no organization yet: one quick step creates it, then the real request form appears.
    return (
      <div className="flex flex-col gap-8">
        <PageHeader title="New project" description="One quick step first, then you can tell us what you want to build." />
        <div className="clay p-5 sm:p-8">
          <h2 className="text-h4 font-semibold text-dash-text">Set up your account</h2>
          <p className="mb-5 mt-1 max-w-xl text-body-sm text-dash-text-2">Your projects, quotes, files and payments will live under one name. Use your company, or just your own name.</p>
          <CreateOrganizationForm defaultName={ctx.displayName} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <PageHeader back={{ href: "/dashboard/projects", label: "All projects" }} title="New project" description="Tell us what you want to build. Rough is fine, we'll shape it together." />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="clay p-5 sm:p-8">
          <ProjectIntakeForm organizationId={ctx.organizationId} />
        </div>
        <aside aria-label="What happens next" className="clay clay-soft p-5 sm:p-6 lg:sticky lg:top-24">
          <h2 className="text-h4 font-semibold text-dash-text">After you send it</h2>
          <ol className="mt-4 flex flex-col gap-4 text-body-sm text-dash-text-2">
            <li><span className="font-semibold text-dash-text">We read it.</span> A real person looks at every request.</li>
            <li><span className="font-semibold text-dash-text">We talk it through.</span> If something is unclear, we ask here, in your messages.</li>
            <li><span className="font-semibold text-dash-text">You get a quote.</span> Price, scope and deliverables, before any work starts.</li>
            <li><span className="font-semibold text-dash-text">You decide.</span> Accept it, ask for changes, or walk away at no cost.</li>
          </ol>
          <p className="mt-5 rounded-2xl bg-dash-well/60 p-3 text-caption text-dash-text-3">Your draft saves on this device as you type, so you can close the tab and come back.</p>
        </aside>
      </div>
    </div>
  );
}

