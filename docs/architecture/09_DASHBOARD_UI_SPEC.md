# 09 — Dashboard UI Specification

Expands Master Spec §8. Every page below follows: **Route → Access → Layout/components → Data → Actions → Loading/empty/error states → Mobile behavior → Realtime updates.** Full permission grants per page are in Master Spec §8; this document adds the states an implementation-ready UI spec needs that a business spec doesn't cover.

## 1. Cross-cutting UI rules

- **Founder equality (Master Spec §3.1):** no page renders a visible difference between Joey, Adonis, and the third founder in any normal team-facing surface. Owner-only controls (system settings, role transfer) appear only to Joey and are simply *absent* for the other founders — never shown-but-disabled with a "you don't have permission" tooltip that reveals the hierarchy exists.
- **Loading states:** skeleton loaders for data-bearing views, never a blank white screen or an unstyled spinner as the only affordance.
- **Empty states:** every list view has a designed empty state with a clear next action (e.g., Projects: "No active projects yet — submit your first request").
- **Error states:** distinguish network/transient errors (retry affordance) from authorization errors (clear explanation, no technical stack trace) from validation errors (inline, field-level).
- **Realtime updates:** message counts, notification badges, and project-status changes update live via the Realtime channel (`06_MESSAGING_NOTIFICATION_SPEC.md`) without requiring a manual refresh.

## 2. Client dashboard — page detail

| Page | Route | Loading state | Empty state | Error state | Realtime |
|---|---|---|---|---|---|
| Dashboard (home) | `/dashboard` | Skeleton cards | "Nothing needs your attention right now" | Retry banner | Pending-action cards update live |
| Projects | `/dashboard/projects` | Skeleton list | "No projects yet" + Submit CTA | Retry banner | Status badges update live |
| Project detail | `/dashboard/projects/:id` | Skeleton sections | n/a (always has content once loaded) | 403 → friendly "not found" (never leaks existence of other orgs' projects — Invariant 3) | Status/milestone changes update live |
| Milestones | `/dashboard/projects/:id/milestones` | Skeleton rows | "No milestones defined yet" | Retry banner | Delivery/approval updates live |
| Payments | `/dashboard/payments` | Skeleton rows | "No payments yet" | Field-level validation on proof submission | Verification status updates live |
| Messages | `/dashboard/messages` | Skeleton conversation list | "No conversations yet" | Reconnect banner on realtime drop (`06_MESSAGING...`) | Full realtime |
| Files | `/dashboard/files` | Skeleton grid | "No files yet" | Upload failure → inline retry | Upload completion updates live |
| Notifications | `/dashboard/notifications` | Skeleton list | "You're all caught up" | Retry banner | Full realtime |
| Profile / Settings | `/dashboard/settings` | Skeleton form | n/a | Field-level validation | — |
| Support | `/dashboard/support` | — | — | Field-level validation | — |

## 3. Team & owner dashboard — page detail

Same state-pattern discipline applies to every page in Master Spec §8.2/§8.3. Two additions:

- **Payments queue** (`/team/payments`): the verification action is a two-step confirm (view proof detail → confirm verify) to prevent an accidental tap from verifying real money — this is a UX safeguard layered on top of, not instead of, the server-side idempotency guard in `03_API_CONTRACTS.md` §5.
- **Audit logs** (`/owner/audit-logs`): every page load itself writes an `AUDIT_LOG_ACCESSED` event (Invariant 12) — the UI should not hide that this is happening; a small persistent note ("Access to this page is logged") is appropriate.

## 4. Mobile-specific behavior

- Bottom tab/nav for primary sections (Dashboard, Projects, Messages, Notifications, Profile) on phone widths.
- Messaging composer is bottom-anchored, thumb-reachable, with attachment picker using the native file chooser.
- Payment proof submission supports direct camera capture for the screenshot, not just gallery upload.
- Tables (e.g., payment history) collapse to card layouts below a defined breakpoint rather than horizontally scrolling a dense table.

## 5. PWA specifics — **[new in v1.1]**

- Service worker caches the app shell and static assets for fast repeat loads and basic offline resilience.
- **Hard rule:** no sensitive project, financial, or message content is indiscriminately cached into persistent browser storage merely to fake an offline experience — offline mode shows a clear "you're offline" state for data views rather than silently serving stale cached financial data.
- Install prompt follows platform-standard patterns (deferred prompt, user-initiated).
- Update strategy: new service-worker versions activate on next load with a "new version available, refresh" affordance rather than silently swapping content under an active session.
- Push notification permission is requested contextually (e.g., after the first unread message), not immediately on first visit.

## 6. Accessibility — **[new in v1.1]**

**[RECOMMENDATION]** Target WCAG 2.2 AA across public and authenticated UI where practical: full keyboard navigation, visible focus states, semantic HTML controls (real `<button>`/`<label>` elements, not div soup), sufficient color contrast (notably against the dark/gold brand palette — verify contrast ratios explicitly rather than assuming a dark theme is automatically compliant), labeled form fields with associated error announcements, and respect for reduced-motion preferences.

## 7. Performance budgets — **[new in v1.1]**

**[RECOMMENDATION, adjustable]** Core Web Vitals targets on public pages (LCP/INP/CLS in the "Good" range per current Core Web Vitals thresholds — verify current thresholds at implementation time) · dashboard initial load under a defined budget · message send-to-render acknowledgment near-instant (optimistic UI render, reconciled against the server-confirmed message per `06_MESSAGING_NOTIFICATION_SPEC.md` §3) · image assets served optimized/responsive, not full-resolution uploads rendered at thumbnail size.
