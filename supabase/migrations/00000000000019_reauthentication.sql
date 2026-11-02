-- 04_AUTH_SECURITY_SPEC.md §6: short-lived "step-up" reauthentication token,
-- required immediately before owner/security-setting changes, payment-method
-- config changes, refund issuance, founder-permission changes, credential
-- rotation, or ownership transfer.
--
-- Stored server-side (hash only, never the raw token) rather than as a
-- signed cookie, so it can be checked, revoked, and expired without needing
-- a JWT-signing dependency this project doesn't otherwise have — a small,
-- explicit table is simpler and more auditable than inventing a signing
-- scheme for one narrow use.
create table reauthentication_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

alter table reauthentication_tokens enable row level security;
alter table reauthentication_tokens force row level security;
-- No policy for any interactive role at all — issued and verified only
-- through the two functions below, both SECURITY DEFINER.
revoke select, insert, update, delete on reauthentication_tokens from authenticated, anon;

create extension if not exists pgcrypto; -- already present from migration 0001; safe to repeat

create or replace function fn_issue_reauth_token(p_user_id uuid) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_raw_token uuid := gen_random_uuid();
begin
  insert into reauthentication_tokens (user_id, token_hash, expires_at)
  values (p_user_id, encode(digest(v_raw_token::text, 'sha256'), 'hex'), now() + interval '10 minutes');
  return v_raw_token; -- returned to the caller ONCE; only the hash is stored
end;
$$;

-- Verifies AND consumes (single-use) a step-up token for a specific user.
-- Sensitive-action routes call this before proceeding; a false return means
-- "require reauthentication," never a silent pass-through.
create or replace function fn_verify_reauth_token(p_user_id uuid, p_raw_token uuid) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hash text := encode(digest(p_raw_token::text, 'sha256'), 'hex');
  v_row reauthentication_tokens%rowtype;
begin
  select * into v_row from reauthentication_tokens
    where user_id = p_user_id and token_hash = v_hash and used_at is null
    for update;

  if v_row.id is null then
    return false; -- unknown or already-used token
  end if;
  if v_row.expires_at < now() then
    return false; -- expired
  end if;

  update reauthentication_tokens set used_at = now() where id = v_row.id;
  return true;
end;
$$;
