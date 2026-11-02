# 17 — UX Architecture

Expands `15_DESIGN_STRATEGY.md`/`16_DESIGN_SYSTEM.md` into *how people move through Dalolx*, not just what it looks like. Governed by Direction C and the density-mode split in `16` §3.5.

## 1. Governing UX principles

- **Recognition over recall.** Never make a client remember a project ID, a milestone number, or a payment reference — the UI always shows it in context (Master Spec's own currency/reference discipline extends to the UI, not just the database).
- **Error prevention over error correction.** Two-step confirmation on financially/legally irreversible actions (payment verification, refund issuance, milestone approval, founder-permission changes) — not because users are careless, but because the cost of an accidental tap here is real money, per `00_SYSTEM_INVARIANTS.md`.
- **Feedback within reach.** Every action gets an immediate, visible response — optimistic UI where safe (message send), an explicit pending/loading state where not (payment verification, file upload) — never a silent void where the user doesn't know if their tap registered.
- **Progressive disclosure.** Show what's needed for the current task; put detail one tap away rather than on-screen by default — especially in the founder/owner dashboard, where a queue of 20 pending payments needs scanability (§`16` §3.5 Compact mode), not a wall of every field at once.
- **Consistency over novelty.** The same interaction pattern (e.g., how a confirmation dialog behaves) is identical everywhere it appears — a coding AI implementing screen 12 should never have to guess a new pattern that screens 1–11 didn't establish.
- **Accessible by default, not by afterthought.** Every principle above is implemented in a way that also satisfies `16` §6 — accessibility is not a separate pass at the end.

## 2. Landing page UX flow

**[RECOMMENDATION]** Structure, with the reasoning behind the order (not an arbitrary template):

```
Hero → What Dalolx does (one sentence + service icons) → Services (the real catalog,
  visibility states from Master Spec §2.3 respected) → How the process works
  (Request → Quote → Build → Deliver, sets expectations before asking for trust)
  → Selected work (honest portfolio, small-and-real per no-fabrication rule)
  → Why Dalolx / trust signals (founders, process discipline — not fake stats)
  → CTA (start a project) → Footer (legal, contact, social)
```

**Reasoning:** a first-time visitor (per `15` §1) needs to understand *what* before *why* — leading with "why trust us" before explaining what's on offer reads as defensive. Process explanation sits before portfolio deliberately: a client who understands *how* an engagement works is better prepared to evaluate 1–2 real case studies than one who's shown work first with no context for how it happened.

## 3. Client dashboard — navigation model

**Task-oriented, not object-oriented.** The home view answers "what needs my attention" before it answers "here is a list of everything you have":

```
Login → Dashboard home (pending-action cards: "Milestone 2 awaiting your review",
  "Payment verified — project starting") → drill into the specific project/payment/
  message from there, OR use primary nav for a full list view
```

Primary nav (persistent, per `09_DASHBOARD_UI_SPEC.md` mobile bottom-tab pattern): Dashboard · Projects · Messages · Payments · Notifications · Profile. Comfortable density (`16` §3.5) throughout — a client should never feel like they're staring at an ops console.

## 4. Team dashboard — navigation model

**Queue-first.** Founders open the dashboard to work through what's pending, not to browse:

```
Login → Overview (pending requests, pending payments, open disputes, recent activity
  — each a queue, each item one tap from full detail and the relevant action)
```

Compact density (`16` §3.5). Primary nav: Overview · Requests · Projects · Messages · Payments · Clients · Team · Reports · Settings. **[RECOMMENDATION — ROADMAP, not MVP]** a command-palette (`⌘K`/`Ctrl+K`) quick-jump for founders would fit this queue-first, keyboard-friendly workflow well once the team grows past three people managing everything from memory — not built now, noted so the navigation structure doesn't accidentally preclude it later.

## 5. Owner dashboard — navigation model

Everything in §4, plus a clearly separated "System" section (System settings · Roles & permissions · Audit logs · Security) that is **only present in Joey's nav** — not shown-and-disabled to Adonis/the third founder (Master Spec §3.1: absence, not a visible-but-locked control, per the founder-equality principle already established).

## 6. Cross-cutting interaction patterns

| Pattern | Rule |
|---|---|
| **Toasts vs. banners** | Transient confirmations (message sent, settings saved) → toast, auto-dismiss. Critical/Important-priority items (per `06_MESSAGING_NOTIFICATION_SPEC.md` §10 priority tiers) → persistent banner or notification-center entry, never a toast that can be missed |
| **Modal vs. inline panel** | Modal: focused, single-decision actions (confirm payment verification, accept a quote). Inline panel/drawer: browsing or multi-field review (milestone detail, file browser) — never trap a multi-step review flow inside a small modal |
| **Destructive/financial confirmation** | Two-step: view detail → explicit confirm action with the consequence stated in plain language ("This will mark $X as verified and unlock development") — established for payment verification in `09_DASHBOARD_UI_SPEC.md` §3, generalized here to refunds, founder-permission changes, and account suspension |
| **Form validation timing** | Inline, on blur — never on every keystroke (distracting), never only on submit (too late to be useful) |
| **Search/filter (project lists, payment queues, audit logs)** | Persistent filter bar, not a separate "advanced search" page; filters reflected in the URL so a founder can bookmark/share "pending payments" |
| **Undo** | Offered where financially/legally safe (e.g., "hide message" — Invariant-safe, reversible) — never offered as a substitute for the two-step confirmation pattern on genuinely irreversible actions like payment verification |

## 7. Mobile-specific UX adaptations

Bottom tab nav (primary sections) · bottom-anchored action bars for in-context actions (approve/request revision on a milestone) · bottom sheets for secondary actions instead of centered modals (more natural thumb reach) · swipe gestures reserved for non-destructive actions only (e.g., swipe to archive a read notification — never swipe-to-delete on anything financial).

## 8. Onboarding flows

- **Client first-time experience:** register → verify email → guided first project request (the intake form itself *is* the onboarding — no separate tutorial screens) → dashboard home shows a clear "your request is under review" state rather than an empty dashboard.
- **Team invite acceptance:** click invite link → set password → land directly in the team dashboard with role already applied — no separate "welcome tour," since the compact/queue-first dashboard is self-explanatory to someone already familiar with the business.

## 9. Empty-state philosophy

Ties directly to `15` §4/§7's no-fabrication rule: an empty state is designed to look **intentional and honest**, never like a broken placeholder or bait for fake content. "No projects yet — submit your first request" with a clear CTA, not a grayed-out illustration implying something's missing that should be filled in artificially.

## 10. Error-handling UX

Three distinct categories, never conflated:

- **Network/transient** (lost connection, timeout) → retry affordance, no data loss (form state preserved locally *unless* the data is sensitive per `16` §7, in which case the user is told plainly that resubmission is needed).
- **Authorization** (403 — Invariant 3/7/8 enforcement surfacing in the UI) → calm, non-technical explanation, never a raw error code, never implying the resource doesn't exist when it's actually a cross-tenant access attempt (avoid confirming *what* exists to an unauthorized user).
- **Validation** (400 — bad input) → inline, field-level, specific ("Transaction reference is required" not "Invalid input").

## 11. Modern patterns — adopted vs. explicitly deferred

**Adopted now (fit MVP without violating scope):** skeleton loading (`09_DASHBOARD_UI_SPEC.md` §1), optimistic UI for message sends with server reconciliation (`06_MESSAGING_NOTIFICATION_SPEC.md` §3), toast/banner separation by priority (§6 above), inline validation, smart/honest empty states, dark mode as a genuine secondary mode (`16` §1), density modes (`16` §3.5).

**Explicitly deferred — do not build now, listed so nothing here silently contradicts the ROADMAP tags already set elsewhere:** command palette (§4), presence/typing indicators/read receipts/reactions (`06_MESSAGING_NOTIFICATION_SPEC.md` §5 — still deferred, unchanged by this document), animated onboarding tours (§8 explains why one isn't needed, not just that it's postponed).
