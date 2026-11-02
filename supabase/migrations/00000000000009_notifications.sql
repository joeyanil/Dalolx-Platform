-- 02_DATABASE_SPEC.md §10. Master Spec §12 for the priority model.
-- notification_events is append-only and system-write-only (no direct user insert
-- path exists anywhere in the API surface, per 03_API_CONTRACTS.md §10).
create table notification_events (
  id uuid primary key default gen_random_uuid(),
  event_type text not null,
  entity_type text not null,
  entity_id uuid not null,
  priority text not null check (priority in ('critical','important','normal')),
  payload jsonb,
  created_at timestamptz not null default now()
);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  notification_event_id uuid not null references notification_events(id) on delete cascade,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table notification_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  channel text not null check (channel in ('in_app','email')),
  event_type text not null,
  enabled boolean not null default true,
  unique (user_id, channel, event_type)
);
-- Critical-priority events always deliver in-app regardless of this table's
-- content — enforced in src/server/notifications/events.ts, not the DB, since
-- it's a delivery-time policy rather than a storable constraint.
