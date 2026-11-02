import { z } from "zod";

// 8,000 characters — founder decision (2026-09-10), mirrored in
// system_settings.messaging.max_message_body_length for visibility. This
// constant remains the actual enforcement point (see 0024's §2 comment on
// why a live settings read isn't wired up yet); fn_send_message enforces
// the same 8000 ceiling at the DB layer independently.
const MESSAGE_BODY_MAX = 8000;

export const sendMessageSchema = z
  .object({
    clientMessageId: z.string().min(1).max(128),
    body: z.string().trim().max(MESSAGE_BODY_MAX).default(""),
    attachmentFileIds: z.array(z.string().uuid()).max(10).default([]),
    // Threads/replies (founder decision, 2026-09-12) — a flat reply
    // reference, validated server-side (same-conversation, exists) by
    // fn_send_message's trigger, not re-derived here.
    parentMessageId: z.string().uuid().optional(),
  })
  .refine((v) => v.body.length > 0 || v.attachmentFileIds.length > 0, {
    message: "a message needs a body or at least one attachment",
    path: ["body"],
  });

// Reactions (founder decision, 2026-09-12). Emoji length mirrors
// fn_toggle_reaction's own char_length(1..8) check — kept in sync
// deliberately, same "constant defined once, enforced at both layers"
// pattern as MESSAGE_BODY_MAX.
export const toggleReactionSchema = z.object({
  emoji: z.string().min(1).max(8),
});

// Search (founder decision, 2026-09-12). conversationId narrows to one
// thread; omitted, it searches every conversation the caller can already
// see (RLS-filtered, not an app-layer scope decision — see 0026 §3).
export const searchMessagesQuerySchema = z.object({
  q: z.string().trim().min(1).max(200),
  conversationId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const editMessageSchema = z.object({
  body: z.string().trim().min(1).max(MESSAGE_BODY_MAX),
});

export const startDirectConversationSchema = z.object({
  otherUserId: z.string().uuid(),
});

export const listMessagesQuerySchema = z.object({
  // Phase 10 (F-17): `{ offset: true }` is required. The cursor the server returns is Postgres's created_at,
  // which PostgREST serialises as `2026-10-03T03:02:37.875185+00:00`; plain .datetime() accepts only a `Z`
  // suffix, so every cursor the API handed out was rejected (400) when the client sent it back and
  // "load older messages" silently never worked past the first page.
  before: z.string().datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
