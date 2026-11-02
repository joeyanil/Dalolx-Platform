import { z } from "zod";

/** The wording of a testimonial: 10–600 characters after trimming. Always rendered as text, never as HTML. */
export const testimonialQuote = z.string().trim().min(10).max(600);

/** POST /api/testimonials — a client member shares feedback on a completed project. `organization_id` is never accepted: it comes from the project. */
export const submitTestimonialSchema = z.object({
  projectId: z.string().uuid(),
  quote: testimonialQuote,
  authorName: z.string().trim().min(2).max(80),
  authorTitle: z.string().trim().max(80).optional().transform((v) => (v ? v : undefined)),
  /** "Dalolx may publish this on its website with my name." Unticked is still accepted (private feedback). */
  consent: z.boolean(),
});

/** PATCH /api/testimonials/:id — founder/owner edits the published wording. */
export const editTestimonialSchema = z.object({ quote: testimonialQuote });

export const testimonialIdSchema = z.object({ id: z.string().uuid() });
