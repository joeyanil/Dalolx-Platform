# 12 — Testing & Acceptance Specification

**This document is mandatory, not optional** — without it, an implementation can look like Dalolx while quietly violating the invariants in `00_SYSTEM_INVARIANTS.md`. Every acceptance test below is written so "is this actually finished" has a verifiable answer, not a subjective one.

## 1. Testing categories required

Unit testing (business-rule functions, e.g. `fn_transition_project_status` transition validation) · integration testing (API endpoint ↔ database) · database/RLS testing (a query executed *as* a given role must return exactly the rows that role should see, no more) · authentication testing · authorization testing · payment security testing · file security testing · realtime messaging testing (ordering, idempotency, reconnect) · notification testing (event → delivery fan-out) · mobile/PWA testing · SEO testing (indexability boundaries) · accessibility testing · performance testing (against `09_DASHBOARD_UI_SPEC.md` §7 budgets) · security testing (IDOR, injection, CSRF, rate-limit enforcement) · end-to-end testing (full commercial chain, §`08`).

## 2. Given/When/Then acceptance criteria — critical workflows

### 2.1 Payment verification (Invariant 4/5)

```
Given an authenticated founder with `payments.verify` permission,
  and a payment in `submitted` status with a valid payment_proofs record
When the founder verifies the payment
Then payment.status = verified
  and verified_by and verified_at are recorded
  and an audit event (ADMIN_APPROVED_PAYMENT) is created
  and the client receives an Important notification
  and the linked invoice status updates appropriately
  and, if this was the project's deposit, the project transitions
    DEPOSIT_PENDING → IN_PROGRESS automatically
  and a second verification attempt on the same payment is rejected as an
    idempotent no-op — the payment is not double-counted
  and a client attempting to call the verify endpoint receives 403
  and a client attempting to directly alter payment.status via any other
    path is blocked (no such path exists)
```

### 2.2 Quote acceptance (Invariant 9)

```
Given a project in QUOTE_SENT with a corresponding quote_versions row (accepted_at = null),
  and the client viewing that specific version
When the client accepts the quote
Then quote_versions.accepted_at and accepted_by are set
  and the row becomes immutable — any subsequent UPDATE attempt on that row fails
  and the project transitions QUOTE_SENT → AWAITING_APPROVAL → APPROVED
  and a deposit invoice is created
  and re-accepting an already-accepted quote is an idempotent no-op, not an error
```

### 2.3 Milestone approval (§05, Invariant 9)

```
Given a milestone in milestone_review, delivered_at set, first_review_deadline not yet passed,
  and the requesting user is the project's client (org member)
When the client approves the milestone
Then milestones.client_response = approved
  and the project transitions to MILESTONE_APPROVED
  and the next milestone's invoice unlocks (if one exists)
  and the approved milestone's allocated payment becomes non-refundable per the
    Master Spec §2.9 disposition matrix
  and a user who is not a member of the owning organization receives 403
    (verifies Invariant 3 at this specific endpoint)
```

### 2.4 Founder/owner authority (Invariant 1, 2)

```
Given Adonis's authenticated session (founder-tier, not owner)
When Adonis attempts to call the endpoint that changes system_owners
Then the request is rejected with 403
  and no row in system_owners changes
  and the attempt itself is captured in security_events

Given Adonis's authenticated session
When Adonis invites a new team member with a founder-tier role
Then the invitation is created but user_roles.approved_by is required to be
  the owner before the founder-tier grant takes effect
  and the invitation cannot silently grant founder-tier access without that approval
```

### 2.5 Disputes never auto-refund (Invariant 14)

```
Given a project with a delivered, unapproved milestone
When the client opens a dispute on that milestone
Then a disputes row is created, status = open
  and the project transitions to DISPUTED with resume_state preserved
  and no refunds row is created as a side effect of opening the dispute
  and founders receive a Critical notification
  and only a subsequent, separate, founder-authorized action can create a refunds row
```

### 2.6 Client/tenant isolation (Invariant 3)

```
Given two client organizations, Org A and Org B, each with their own projects/messages/files
  and a user who is a member of Org A only
When that user requests Org B's project detail, messages, invoices, or files by ID
Then every such request is rejected with 403 (or a non-revealing 404, chosen consistently)
  and no data from Org B is present in any response
```

### 2.7 File access authorization (Invariant 8)

```
Given a private file with no file_access grant for User X
When User X requests a download URL for that file, even knowing its ID
Then the request is rejected with 403
  and no presigned URL is issued
  and a user WITH an explicit grant successfully receives a short-lived,
    scoped presigned URL that expires after its configured window
```

### 2.8 Messaging authorization & idempotency (Invariant 7, 15)

```
Given a conversation with authorized members [A, B] and non-member C
When C attempts to subscribe to the conversation's realtime channel or POST a message
Then both are rejected (403 for the REST path; channel subscription denied for realtime)

Given member A sends a message, the client experiences a network timeout after sending,
  and the client retries the identical send with the same client_message_id
When both requests reach the server
Then exactly one messages row exists for that client_message_id
  and the client receives a successful response on the retry (existing message returned,
  not a duplicate created, not an error)
```

### 2.9 Account verification & suspension

```
Given an unverified client account
When that account attempts to submit a project request, send a message,
  upload a file, or submit payment proof
Then every one of those actions is rejected with 403 unverified_account

Given a suspended team account with an active session
When that account attempts any authenticated action after suspension takes effect
Then the action is rejected — the existing session's refresh token is treated as
  revoked, not merely blocked at next login
```

### 2.10 Account deletion request

```
Given a client requests account deletion
When the request is processed
Then personal profile data is anonymized/deleted where possible
  and financial, contractual, dispute, and audit records tied to that account's
    organization are retained per the retention classes in `11_AUDIT_BACKUP_RECOVERY_SPEC.md`
  and the account cannot log in again
  and the deletion request itself is captured in the audit trail
```

## 3. Non-functional acceptance checks

- **RLS testing:** for every table, a test suite executes representative queries *as* each role (client A, client B, engineer, founder, owner, unauthenticated) and asserts the exact row set returned — this is the concrete test for Invariant 3/7/8, not just a manual review.
- **Rate-limit testing:** confirms configured limits (§`04_AUTH_SECURITY_SPEC.md` §7) actually trigger `429` at the configured threshold, not just that a limit "exists in the code."
- **Idempotency testing:** payment verification, message sending, and quote acceptance are each tested for safe double-submission (§2.1/2.2/2.8 above).
- **Backup restoration testing:** at least one full restoration drill from the independent backup destination (`11_AUDIT_BACKUP_RECOVERY_SPEC.md` §6) before the RPO/RTO targets are considered validated rather than aspirational.
