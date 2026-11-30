-- Auth reference prerequisite for SQL migration tests only.
-- The CI database is disposable; this does not create or replace Auth in either project.
CREATE SCHEMA IF NOT EXISTS auth;
CREATE TABLE IF NOT EXISTS auth.users(
  id uuid PRIMARY KEY,
  email text UNIQUE,
  email_confirmed_at timestamptz,
  deleted_at timestamptz,
  is_anonymous boolean NOT NULL DEFAULT false,
  banned_until timestamptz
);

-- Local PostgreSQL 17 CI has no Supabase Auth extension installed.
-- Reproduce only auth.uid() reading the existing JWT claim for the disposable
-- permissions test. Never create this function in production Supabase.
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT nullif(pg_catalog.current_setting('request.jwt.claim.sub',true),'')::uuid;
$$;

-- Exact recovered hosted Phase 4 prerequisites, absent from the active migration set.
-- Disposable only; retain original checks and private grants for ordered migration replay.
CREATE SCHEMA IF NOT EXISTS payment_sync;
create table if not exists payment_sync.control_outbox (
  message_id uuid primary key,
  request_id uuid not null,
  payload jsonb not null check (pg_catalog.jsonb_typeof(payload)='object'),
  target_origin text not null check (target_origin in ('TAXPAY_SQL','OFFICE_SQL')),
  delivery_state text not null default 'PENDING'
    check (delivery_state in ('PENDING','IN_FLIGHT','ACKNOWLEDGED','FAILED')),
  attempts integer not null default 0 check (attempts>=0),
  next_attempt_at timestamptz not null default now(),
  acknowledged_at timestamptz,
  claim_token uuid,
  last_error text,
  created_at timestamptz not null default now()
);
create index if not exists control_outbox_pending_idx
  on payment_sync.control_outbox(next_attempt_at,created_at)
  where delivery_state<>'ACKNOWLEDGED';

create table if not exists payment_sync.officer_decisions (
  decision_id uuid primary key default gen_random_uuid(),
  request_id uuid not null,
  officer_uid uuid not null references auth.users(id),
  officer_role text not null check (officer_role in ('MAKER','REVIEWER','APPROVER')),
  action_code text not null check (action_code in
    ('MAKER_ACKNOWLEDGE','REVIEWER_VERIFY','APPROVER_CLOSE','REJECT')),
  reason text,
  idempotency_key uuid not null,
  message_id uuid not null unique references payment_sync.control_outbox(message_id),
  created_at timestamptz not null default now(),
  unique (request_id,officer_uid,idempotency_key)
);
create index if not exists officer_decisions_request_action_idx
  on payment_sync.officer_decisions(request_id,action_code,created_at);

ALTER TABLE payment_sync.control_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_sync.officer_decisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON payment_sync.control_outbox,payment_sync.officer_decisions FROM PUBLIC,anon,authenticated;
