-- pgTAP test: reauthentication step-up tokens (04_AUTH_SECURITY_SPEC.md §6)
begin;
select plan(6);

insert into auth.users (id, email) values ('80000000-0000-0000-0000-000000000001','owner@test');

select isnt(
  (select fn_issue_reauth_token('80000000-0000-0000-0000-000000000001')),
  null,
  'issuing a step-up token succeeds and returns a real token'
);

-- Verify with the WRONG token fails
select is(
  (select fn_verify_reauth_token('80000000-0000-0000-0000-000000000001', gen_random_uuid())),
  false,
  'verifying a random/wrong token fails'
);

-- Verify with the RIGHT token succeeds
select fn_issue_reauth_token('80000000-0000-0000-0000-000000000001') as tok \gset
select is(
  (select fn_verify_reauth_token('80000000-0000-0000-0000-000000000001', :'tok'::uuid)),
  true,
  'verifying the real, unexpired, unused token succeeds'
);

-- Single-use: verifying the same token again fails
select is(
  (select fn_verify_reauth_token('80000000-0000-0000-0000-000000000001', :'tok'::uuid)),
  false,
  'a step-up token cannot be reused once verified'
);

-- Wrong user: a token issued for user A cannot be verified by user B
select fn_issue_reauth_token('80000000-0000-0000-0000-000000000001') as tok2 \gset
insert into auth.users (id, email) values ('80000000-0000-0000-0000-000000000002','other@test');
select is(
  (select fn_verify_reauth_token('80000000-0000-0000-0000-000000000002', :'tok2'::uuid)),
  false,
  'a token issued for one user cannot be verified for a different user'
);

-- Expiry
select fn_issue_reauth_token('80000000-0000-0000-0000-000000000001') as tok3 \gset
update reauthentication_tokens set expires_at = now() - interval '1 minute'
  where token_hash = encode(digest(:'tok3', 'sha256'), 'hex');
select is(
  (select fn_verify_reauth_token('80000000-0000-0000-0000-000000000001', :'tok3'::uuid)),
  false,
  'an expired step-up token fails verification'
);

select * from finish();
rollback;
