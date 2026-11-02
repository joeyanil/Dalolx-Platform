import { describe, expect, it } from "vitest";
import { editTestimonialSchema, submitTestimonialSchema, testimonialIdSchema } from "@/validation/testimonials";
import { canPublish, canShareFeedback, canUnpublish, canWithdraw, wasEdited } from "@/domain/testimonials/state";

const P = "11111111-1111-1111-1111-111111111111";
const ok = { projectId: P, quote: "They delivered on time and communicated well.", authorName: "Sam Client", consent: true };

describe("submitTestimonialSchema", () => {
  it("accepts a normal submission, trims, and turns a blank title into 'no title'", () => {
    const r = submitTestimonialSchema.parse({ ...ok, quote: "   They delivered on time.   ", authorTitle: "   " });
    expect(r.quote).toBe("They delivered on time.");
    expect(r.authorTitle).toBeUndefined();
  });
  it("quote bounds: 9 refused, 10 accepted, 600 accepted, 601 refused (measured after trimming)", () => {
    expect(submitTestimonialSchema.safeParse({ ...ok, quote: "123456789" }).success).toBe(false);
    expect(submitTestimonialSchema.safeParse({ ...ok, quote: "1234567890" }).success).toBe(true);
    expect(submitTestimonialSchema.safeParse({ ...ok, quote: "x".repeat(600) }).success).toBe(true);
    expect(submitTestimonialSchema.safeParse({ ...ok, quote: "x".repeat(601) }).success).toBe(false);
    expect(submitTestimonialSchema.safeParse({ ...ok, quote: "   short   " }).success).toBe(false);
  });
  it("author name 2–80, title ≤ 80", () => {
    expect(submitTestimonialSchema.safeParse({ ...ok, authorName: "S" }).success).toBe(false);
    expect(submitTestimonialSchema.safeParse({ ...ok, authorName: "x".repeat(81) }).success).toBe(false);
    expect(submitTestimonialSchema.safeParse({ ...ok, authorTitle: "x".repeat(81) }).success).toBe(false);
    expect(submitTestimonialSchema.safeParse({ ...ok, authorTitle: "x".repeat(80) }).success).toBe(true);
  });
  it("consent must be a real boolean (a string 'true' is not consent)", () => {
    expect(submitTestimonialSchema.safeParse({ ...ok, consent: "true" }).success).toBe(false);
    expect(submitTestimonialSchema.safeParse({ ...ok, consent: 1 }).success).toBe(false);
    const { consent: _c, ...without } = ok;
    expect(submitTestimonialSchema.safeParse(without).success).toBe(false);
    expect(submitTestimonialSchema.safeParse({ ...ok, consent: false }).success).toBe(true);
  });
  it("the project must be a uuid, and an organization id from the request is dropped", () => {
    expect(submitTestimonialSchema.safeParse({ ...ok, projectId: "nope" }).success).toBe(false);
    const r = submitTestimonialSchema.parse({ ...ok, organizationId: "22222222-2222-2222-2222-222222222222" });
    expect("organizationId" in r).toBe(false);
  });
  it("HTML stays plain text — it is neither stripped nor interpreted", () => {
    const r = submitTestimonialSchema.parse({ ...ok, quote: "<script>alert(1)</script> great", authorName: "<b>Sam</b>" });
    expect(r.quote).toBe("<script>alert(1)</script> great");
    expect(r.authorName).toBe("<b>Sam</b>");
  });
});

describe("editTestimonialSchema / id", () => {
  it("edited wording keeps the same 10–600 limits", () => {
    expect(editTestimonialSchema.safeParse({ quote: "short" }).success).toBe(false);
    expect(editTestimonialSchema.safeParse({ quote: "x".repeat(601) }).success).toBe(false);
    expect(editTestimonialSchema.safeParse({ quote: "A great team." }).success).toBe(true);
    expect(editTestimonialSchema.safeParse({}).success).toBe(false);
  });
  it("ids must be uuids", () => {
    expect(testimonialIdSchema.safeParse({ id: "x" }).success).toBe(false);
    expect(testimonialIdSchema.safeParse({ id: P }).success).toBe(true);
  });
});

describe("UI rules", () => {
  const t = { quote: "a", original_quote: "a", visibility: "private" as const, client_consent_given: true };
  it("publish is offered only with consent and only while private", () => {
    expect(canPublish(t)).toBe(true);
    expect(canPublish({ ...t, client_consent_given: false })).toBe(false);
    expect(canPublish({ ...t, visibility: "public" })).toBe(false);
    expect(canUnpublish({ visibility: "public" })).toBe(true);
    expect(canUnpublish({ visibility: "private" })).toBe(false);
  });
  it("edited / withdraw / feedback-window rules", () => {
    expect(wasEdited(t)).toBe(false);
    expect(wasEdited({ ...t, quote: "b" })).toBe(true);
    expect(canWithdraw(t)).toBe(true);
    expect(canWithdraw({ client_consent_given: false })).toBe(false);
    expect(["completed", "closed"].every(canShareFeedback)).toBe(true);
    expect(["in_progress", "milestone_approved", "cancelled", "disputed"].some(canShareFeedback)).toBe(false);
  });
});
