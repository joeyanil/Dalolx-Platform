# 04 — Authentication & Security Specification

Expands Master Spec §4/§17. Governed by `00_SYSTEM_INVARIANTS.md`.

## 1. Account lifecycle (full detail)

| Stage | Behavior |
|---|---|
| Registration | Email+password (Supabase Auth) or **[RECOMMENDATION]** Google OAuth. Creates `auth.users` + `profiles`, unverified. |
| Email verification | Single-use, time-limited token. Unlocks: project submission, communication, uploads, payment submission. Unverified accounts can browse public pages and complete their profile only. |
| Login | Rate-limited per IP and per account (§4). Every attempt logged to `security_events`. |
| Logout | Server-side session invalidation (not merely deleting a client-side token). |
| Session/refresh | Short-lived access token + refresh token (Supabase default pattern). Refresh tokens are revocable server-side on suspension — a suspended account's existing sessions stop working immediately, not just future logins. |
| Password reset | Single-use, time-limited token; on success, **all other active sessions are revoked** (protects against a scenario where an attacker had a live session and the legitimate user is resetting because of that). |
| Account suspension (client) | Reversible; login blocked; data untouched. |
| Account deletion request (client) | Personal data anonymized/deleted where possible; financial, contractual, dispute, and audit records retained per `11_AUDIT_BACKUP_RECOVERY_SPEC.md`. Never a single "delete everything" operation. |
| Team member onboarding | Invite-only (§2 below), never self-registered. |
| Founder onboarding / role change | Requires owner approval for founder-tier grants (Invariant 2). |
| Future external-developer onboarding | **[ROADMAP]** — not built; schema reserves the role value only. |

## 2. Team invitations

Flow: authorized founder/owner sends invite with a **pre-selected role** → invitee cannot choose their own role → single-use, expiring (≈7 days) link → on acceptance, `user_roles` row created with `invited_by` recorded → founder-tier roles additionally require `approved_by = owner`, checked server-side, not merely a UI condition.

## 3. Owner authority — enforcement detail

Per Master Spec §3.2.1 and Invariant 1: `system_owners` is the sole authoritative record. Practical enforcement:

- Every server function guarding an owner-only action (`fn_grant_owner`, system configuration writes, founder-status changes, security-setting changes, emergency actions) checks `EXISTS (SELECT 1 FROM system_owners WHERE user_id = auth.uid())` — never a `profiles.is_owner` flag, never a raw email string comparison performed per-request.
- The UI presents Joey identically to Adonis/third founder in every normal surface (Master Spec §3.1) — the distinction is purely a backend authorization fact, never rendered as a badge, label, or different styling.
- Transferring ownership is a single, rare, heavily-audited operation (`POST /api/system-owners/transfer`), not a byproduct of any other action.

## 4. RBAC + RLS — two layers, not one

- **RBAC** (`roles`/`permissions`/`role_permissions`/`user_roles`) answers "what can this role do in general."
- **RLS** answers "can this specific user touch this specific row" — scoped via `organization_members`/`project_members`/`conversation_members` per Invariant 3/7.
- Every sensitive server function additionally re-checks authorization itself (Invariant 0, defense in depth) rather than trusting that RLS alone was sufficient — a bug in one layer should not be a total bypass.

## 5. 2FA policy

- **[CONFIRMED]** Not required for ordinary clients; available as an optional future toggle.
- **[RECOMMENDATION]** Mandatory for owner + founder accounts, with the owner account receiving the strongest available protection (e.g., TOTP required, no SMS-only fallback).

## 6. Reauthentication for sensitive actions — **[new in v1.1]**

Being logged in is not sufficient for the platform's highest-risk actions. A short-lived "step-up" reauthentication (current password or MFA challenge, `POST /api/auth/reauthenticate`) is required immediately before: changing owner/security settings, changing payment-method configuration, issuing a refund, changing founder-level permissions, rotating critical credentials, or transferring ownership.

## 7. Abuse controls

| Control | Applies to |
|---|---|
| Rate limiting | Registration, login, password-reset requests, project submission, message sending, file-upload requests — limits configurable via `system_settings`, not hard-coded |
| Brute-force protection | Progressive delay / temporary lockout after repeated failed logins, logged to `security_events` |
| Signup spam prevention | Rate limiting + **[RECOMMENDATION]** basic bot-mitigation (e.g., CAPTCHA) on public registration and the project-intake form |
| Suspicious login detection | New-device/new-location login triggers a notification to the account owner (**[RECOMMENDATION]**, not yet a hard MVP requirement) |
| Session revocation | Available to the account holder ("log out other sessions") and to admins (force logout on suspension) |

## 8. Application-layer protections

CSRF protection on state-changing requests · output encoding / XSS prevention across all user-generated content (messages, project descriptions, reviews) · parameterized queries only, no string-built SQL, anywhere · strict input validation on every endpoint per `03_API_CONTRACTS.md` · IDOR prevention via the RLS/organization-scoping pattern in `00_SYSTEM_INVARIANTS.md` Invariant 3 — an ID in a URL is never sufficient authorization on its own.

## 9. Secrets management

Service-role/secret keys never reach the frontend, in any build (including debug builds). Secrets live in Cloudflare/Supabase secret stores (`01_SYSTEM_ARCHITECTURE.md` §11), never committed to the repository, never logged (§`01` §10).

## 10. File authorization

Per Invariant 8: every file access checks authenticated user → project/organization membership → explicit `file_access` grant → category rules, before issuing a presigned URL. No file is ever reachable by guessing or sharing a URL alone (full detail in `07_FILE_STORAGE_SPEC.md`).

## 11. Support/impersonation access

**[ROADMAP — schema ready, feature ships after launch]** `support_actions` records who initiated a support session, whose account, why, and when it started/ended. No unrestricted "log in as client" button exists even in the eventual implementation — it is always a scoped, logged, time-boxed session.
