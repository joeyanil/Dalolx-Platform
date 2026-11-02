import { beforeEach, describe, expect, it, vi } from "vitest";
const emit = vi.fn(async (..._a: unknown[]) => {});
vi.mock("@/server/notifications/events", () => ({ emitNotificationEvent: (...a: unknown[]) => emit(...a) }));
import { notifyTestimonialReconsented } from "@/server/notifications/domain-events";

const fake = (tables: Record<string, unknown>) => ({
  from: (name: string) => {
    const eqs: Array<[string, unknown]> = [];
    const resolve = () => { const t = tables[name]; return typeof t === "function" ? (t as (e: Array<[string, unknown]>) => unknown)(eqs) : t; };
    const b: Record<string, unknown> = {};
    b.select = () => b; b.in = () => b; b.eq = (c: string, v: unknown) => { eqs.push([c, v]); return b; };
    b.maybeSingle = async () => ({ data: resolve() ?? null });
    b.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: resolve() ?? [] }).then(res);
    return b;
  },
}) as never;
beforeEach(() => emit.mockClear());

describe("notifyTestimonialReconsented", () => {
  it("tells founders and the owner (not the client, not other staff) that publishing is allowed again, and that it is still private", async () => {
    await notifyTestimonialReconsented(fake({
      testimonials: { author_name: "Ann", projects: { title: "Website" } },
      system_owners: [{ user_id: "owner" }],
      user_roles: [{ user_id: "founder" }],
    }), "t1");
    const e = emit.mock.calls[0]![1] as { recipientUserIds: string[]; eventType: string; priority: string; link: string; title: string; body: string };
    expect(new Set(e.recipientUserIds)).toEqual(new Set(["owner", "founder"]));
    expect(e).toMatchObject({ eventType: "testimonial.reconsented", priority: "normal", link: "/team/portfolio", title: 'A client allowed publishing again: "Website"' });
    expect(e.body).toMatch(/still private/);
  });
  it("does nothing for an unknown testimonial", async () => {
    await notifyTestimonialReconsented(fake({}), "missing");
    expect(emit).not.toHaveBeenCalled();
  });
});
