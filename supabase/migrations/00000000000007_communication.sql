-- 02_DATABASE_SPEC.md §8. 06_MESSAGING_NOTIFICATION_SPEC.md for Invariants 7/15/16.
create table conversations (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('project', 'direct')),
  project_id uuid references projects(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint project_conversation_has_project check (
    (type = 'project' and project_id is not null) or (type = 'direct' and project_id is null)
  )
);
-- Blueprint §13 finding #8 [NEEDS DECISION]: no document states whether a 'direct'
-- conversation may cross an organization boundary. Schema permits it (no
-- organization_id column here at all — membership is entirely via
-- conversation_members below); confirm the intended policy before Phase 6 ships DMs.

create table conversation_members (
  conversation_id uuid not null references conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_read_at timestamptz,
  primary key (conversation_id, user_id)
);

create table messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id),
  client_message_id uuid not null,
  body text,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  -- Invariant 15: idempotent send. A retried POST with the same client_message_id
  -- from the same sender in the same conversation must resolve to this same row.
  unique (conversation_id, sender_id, client_message_id)
);
-- Invariant 16: created_at (server-assigned, default now()) is the sole ordering
-- authority — client-supplied send-order is never trusted for display order.

create table message_edits (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references messages(id) on delete cascade,
  previous_body text,
  edited_at timestamptz not null default now()
);
-- Append-only — an edit never overwrites message_edits, only messages.body,
-- with the prior value preserved here.

create table message_attachments (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references messages(id) on delete cascade,
  file_id uuid,  -- FK added once `files` exists (0008)
  created_at timestamptz not null default now()
);
