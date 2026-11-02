/** Pure rules the UI uses to decide what to show. The server (route + definer function + CHECK) is the authority; this only hides buttons. */
export interface TestimonialView {
  quote: string;
  original_quote: string;
  visibility: "public" | "private";
  client_consent_given: boolean;
}

export const canPublish = (t: Pick<TestimonialView, "client_consent_given" | "visibility">) => t.client_consent_given && t.visibility !== "public";
export const canUnpublish = (t: Pick<TestimonialView, "visibility">) => t.visibility === "public";
export const wasEdited = (t: Pick<TestimonialView, "quote" | "original_quote">) => t.quote !== t.original_quote;
export const canWithdraw = (t: Pick<TestimonialView, "client_consent_given">) => t.client_consent_given;
/** A project accepts feedback once it is completed (and closed, which is reachable only from completed). */
export const canShareFeedback = (status: string) => status === "completed" || status === "closed";
