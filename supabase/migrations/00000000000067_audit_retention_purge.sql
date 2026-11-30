-- 0067: keep the audit trail from growing forever.
--
-- audit_logs is append-only on purpose (Invariant 11): no role may UPDATE or DELETE, ever. That is the right default for a record of who
-- did what, but it also means the table can only grow. This adds ONE narrow, deliberate exception: expired rows can be removed through a
-- single function that only the server's service role can run. Everything else stays locked.
--
-- Retention (by the row's retention_class, already recorded on every entry):
--   operational, security : 90 days
--   financial             : 365 days
--   critical              : kept forever (ownership changes and the like: rare, tiny, and the one record you never want to lose)
-- security_events (sign-in and moderation signals) is also trimmed to 90 days.

-- 1. The append-only trigger now permits DELETE only inside the purge function. UPDATE is still never allowed.
create or replace function public.trg_fn_audit_log_readonly()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if tg_op = 'DELETE' and current_setting('dalolx.audit_purge', true) = 'on' then
    return old;
  end if;
  raise exception 'audit_logs is append-only: no UPDATE or DELETE, ever, for any role except the retention purge (Invariant 11)'
    using errcode = '23514';
end;
$$;

-- 2. The purge itself. SECURITY DEFINER so it runs with the table owner's rights (nobody else has DELETE); the flag is transaction-local.
create or replace function public.fn_purge_expired_audit_logs(p_short_days int default 90, p_financial_days int default 365)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_audit bigint;
  v_security bigint;
begin
  if p_short_days < 7 or p_financial_days < p_short_days then
    raise exception 'retention windows look wrong (short=%, financial=%)', p_short_days, p_financial_days using errcode = '22023';
  end if;

  perform set_config('dalolx.audit_purge', 'on', true);

  delete from audit_logs
  where (retention_class in ('operational', 'security') and created_at < now() - make_interval(days => p_short_days))
     or (retention_class = 'financial' and created_at < now() - make_interval(days => p_financial_days));
  get diagnostics v_audit = row_count;

  perform set_config('dalolx.audit_purge', 'off', true);

  delete from security_events where created_at < now() - make_interval(days => p_short_days);
  get diagnostics v_security = row_count;

  return jsonb_build_object('audit_logs_deleted', v_audit, 'security_events_deleted', v_security);
end;
$$;

revoke execute on function public.fn_purge_expired_audit_logs(int, int) from public, anon, authenticated;
grant execute on function public.fn_purge_expired_audit_logs(int, int) to service_role;
