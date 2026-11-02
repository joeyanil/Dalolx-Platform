# 08 — Payment & Commercial Specification

Expands Master Spec §2/§11. Governed by Invariants 4, 5, 6, 9, 10, 14.

## 1. The full commercial chain

```
Project Request → Requirement Review → Quote (draft) → Quote Sent → Client Acceptance
  (freezes quote_versions, Invariant 9)
  → Contract Generated → Contract Accepted (freezes contract_versions + document_hash, Invariant 10)
  → Deposit Invoice Issued → Client Pays Externally → Payment Proof Submitted
  → Manual Verification (fn_verify_payment — the ONLY path to verified, Invariant 4)
  → Verified Payment → Work Unlocks (IN_PROGRESS, Invariant 5)
  → Milestone Delivered → Client Review → Approval (or Revision/Dispute)
  → Next Milestone Invoice → ... repeat ...
  → Final Payment Verified → Final Delivery / Ownership Transfer (Invariant 6)
  → Completion → Review/Testimonial
```

**Every arrow that changes money, state, or ownership has a server-side rule behind it** — no arrow in this diagram is ever implementable as a raw frontend state update. This is the concrete answer to "what stops a future coding AI from just doing `payment.status = 'verified'` on the frontend": there is no code path where that assignment is reachable outside `fn_verify_payment`.

## 2. Pricing & delivery models (cross-reference, restated for completeness)

- Commercial model (`fixed_project`/`custom_quote`/`hourly_consulting`/`retainer`) and delivery model (`build_and_handoff`/`build_and_manage`/`hybrid`) are independent fields — never conflated (Master Spec §2.4).
- `build_and_manage` and `hybrid` require an `infrastructure_ownership_model` value (`client_owned`|`dalolx_managed`) on the `service_agreements` record — **[new in v1.1]** because "we built it" and "we operate it for you" carry different liability, access, and termination implications that must be explicit, not inferred.

## 3. Deposit & milestone structure

- Default deposit: 50% (`system_settings.default_deposit_percent`), overridable per quote.
- `quote_versions.line_items` (frozen JSON snapshot) plus `milestones` must reconcile: `sum(milestones.amount) + deposit_amount = quote_versions.total_amount`, validated at quote-acceptance time by a dedicated check, not merely trusted from UI input.

## 4. Payment allocation model — **[new in v1.1, closes the biggest gap in v1.0]**

The earlier schema could represent "a payment happened" but not "what it paid for" once partial/split payments entered the picture. The corrected model:

- `payments` — one row per payment **event** (one proof submission, one verification decision). Immutable once verified (Invariant 4/9).
- `invoices`/`invoice_line_items` — what is owed, and for what.
- `payment_allocations` — explicitly links a verified payment (or portion of it) to a specific invoice/milestone. A single payment can be split across allocations (e.g., a client accidentally overpays a milestone and the excess is allocated to the next one); a single invoice can be satisfied by multiple payments (e.g., two partial transfers).
- **Invariant:** `sum(payment_allocations.amount_allocated) for a given payment_id` can never exceed `payments.amount` — enforced by a database check, not application-level trust.
- Financial correction principle: if a verified payment's recorded amount turns out to be wrong (e.g., a data-entry mistake in initial proof review), the fix is a **new**, linked payment/adjustment record — never an `UPDATE` on the original verified row. This preserves a truthful history of what was actually verified and when.

## 5. Currency & exchange rate

- ETB and USD supported. Currency chosen per client location/payment method/project agreement.
- Exchange rate recorded manually per `quote_versions` (rate + source/reference + timestamp) — never pulled from a live FX API in v1.
- Once a quote version is accepted, its currency/rate/total are immutable (Invariant 9); a rate change requires a new quote version, never an edit.

## 6. Payment methods

Local: CBE, Telebirr. International: USDT (TRC20 — lower fees), Payoneer. Company-controlled wallet/account in v1 (not unique per client); `payments.method` is enum-extensible for future networks/methods without a schema rework.

## 7. Payment proof & verification

Required proof fields: screenshot, transaction/reference ID, claimed amount, method, transaction date/time (`payment_proofs`). Verification is manual, performed by a founder/admin with `payments.verify` permission, executed exclusively through `fn_verify_payment` (Invariant 4). Duplicate verification attempts are rejected as an idempotent no-op (`03_API_CONTRACTS.md` §5), never a silent double-count.

## 8. Refunds & cancellation — financial disposition matrix

Restates Master Spec §2.9 with the DB-level guarantee: `refunds.approved_by` is `NOT NULL` and must reference a founder/owner session — there is no automated or dispute-triggered refund path (Invariant 14). The disposition per situation (work not started / in progress / milestone approved / client-caused delay / team failure / dispute) is a **manual founder decision** informed by the matrix, never a computed automatic outcome.

## 9. IP & ownership transfer

Deliverables/IP transfer to the client only after full verified payment (Invariant 6, re-checked server-side at the `COMPLETED` transition, not assumed from an earlier state). Until then, Dalolx retains control of unpaid deliverables to the extent legally permitted; the contract (`contract_versions`, hashed and versioned per Invariant 10) explicitly enumerates client-owned materials, Dalolx pre-existing IP, third-party/open-source components, newly created deliverables, and the exact ownership-transfer trigger. **[PENDING — LEGAL]** exact clause language per jurisdiction.

## 10. Quote & contract versioning (cross-reference)

Full schema in `02_DATABASE_SPEC.md` §6.1/§6.2. Key behavioral point: a client requesting changes to a sent quote never edits the sent quote — it produces a new `quote_versions` row, and the prior version remains in the historical record exactly as it was presented. Same principle for contracts, additionally hashed so "what exactly did the client agree to" is provable.

## 11. Cybersecurity service — commercial guardrails

**[new in v1.1]** Because Dalolx offers authorized penetration testing as a service, a cybersecurity-category project additionally requires, before work begins: explicit written client authorization naming the target(s), a defined testing window, allowed/disallowed techniques, an emergency-stop procedure, and defined evidence-handling/report-handling/data-destruction terms. This is represented as required fields on that project's contract, not left to informal chat agreement — it is both a legal safeguard and a service-quality requirement.
