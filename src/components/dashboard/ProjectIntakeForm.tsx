"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/foundations/Button";
import { Input } from "@/components/foundations/Input";

const COMMERCIAL_MODELS = [
  { value: "fixed_project", label: "Fixed-price project" },
  { value: "custom_quote", label: "Custom quote" },
  { value: "hourly_consulting", label: "Hourly consulting" },
  { value: "retainer", label: "Retainer" },
] as const;

const DELIVERY_MODELS = [
  { value: "build_and_handoff", label: "Build & handoff" },
  { value: "build_and_manage", label: "Build & manage" },
  { value: "hybrid", label: "Hybrid" },
] as const;

export function ProjectIntakeForm({ organizationId }: { organizationId: string }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [commercialModel, setCommercialModel] = useState<(typeof COMMERCIAL_MODELS)[number]["value"]>("fixed_project");
  const [deliveryModel, setDeliveryModel] = useState<(typeof DELIVERY_MODELS)[number]["value"]>("build_and_handoff");
  const [businessGoal, setBusinessGoal] = useState("");
  const [expectedTimeline, setExpectedTimeline] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setError("give the project a name");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/organizations/${organizationId}/projects`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim() || undefined,
          commercialModel,
          deliveryModel,
          businessGoal: businessGoal.trim() || undefined,
          expectedTimeline: expectedTimeline.trim() || undefined,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "could not submit your project request");
      }
      const data = await res.json();
      router.push(`/dashboard/projects/${data.projectId}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "could not submit your project request");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6">
      <Input
        label="Project name"
        name="title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="e.g. Marketing site redesign"
        required
      />

      <div className="flex flex-col gap-1.5">
        <label htmlFor="description" className="text-label font-medium text-text-primary dark:text-text-primary-dark">
          Description
        </label>
        <textarea
          id="description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={4}
          placeholder="What are you looking to build?"
          className="rounded-md border border-border-subtle bg-surface px-3 py-2 text-body text-text-primary placeholder:text-text-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-border-subtle-dark dark:bg-surface-dark dark:text-text-primary-dark"
        />
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="commercialModel" className="text-label font-medium text-text-primary dark:text-text-primary-dark">
            Engagement type
          </label>
          <select
            id="commercialModel"
            value={commercialModel}
            onChange={(e) => setCommercialModel(e.target.value as typeof commercialModel)}
            className="h-10 rounded-md border border-border-subtle bg-surface px-3 text-body text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-border-subtle-dark dark:bg-surface-dark dark:text-text-primary-dark"
          >
            {COMMERCIAL_MODELS.map((m) => (
              <option key={m.value} value={m.value}>{m.label}</option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="deliveryModel" className="text-label font-medium text-text-primary dark:text-text-primary-dark">
            Delivery model
          </label>
          <select
            id="deliveryModel"
            value={deliveryModel}
            onChange={(e) => setDeliveryModel(e.target.value as typeof deliveryModel)}
            className="h-10 rounded-md border border-border-subtle bg-surface px-3 text-body text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-border-subtle-dark dark:bg-surface-dark dark:text-text-primary-dark"
          >
            {DELIVERY_MODELS.map((m) => (
              <option key={m.value} value={m.value}>{m.label}</option>
            ))}
          </select>
        </div>
      </div>

      <Input
        label="Business goal (optional)"
        name="businessGoal"
        value={businessGoal}
        onChange={(e) => setBusinessGoal(e.target.value)}
        placeholder="What outcome are you hoping for?"
      />

      <Input
        label="Expected timeline (optional)"
        name="expectedTimeline"
        value={expectedTimeline}
        onChange={(e) => setExpectedTimeline(e.target.value)}
        placeholder="e.g. Launch by Q2"
      />

      {error && (
        <p role="alert" className="text-body-sm text-error">{error}</p>
      )}

      <div>
        <Button type="submit" loading={submitting}>Submit project request</Button>
      </div>
    </form>
  );
}
