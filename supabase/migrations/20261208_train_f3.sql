-- F3 is an extra outdoor bootcamp session. Additive only.
--
-- Does not UPDATE, DELETE, TRUNCATE, or reseed sessions, sets, exercises,
-- cardio logs, food, or scans. A new table holds the optional notes.
-- Existing rows are unchanged.

create table if not exists public.f3_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  session_id integer,
  log_date date not null,
  duration_min integer,
  ao text,
  q text,
  rpe numeric,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint f3_logs_duration_check check (duration_min is null or (duration_min >= 0 and duration_min <= 300)),
  constraint f3_logs_rpe_check check (rpe is null or (rpe >= 1 and rpe <= 10))
);

comment on table public.f3_logs is
  'One F3 beatdown. Extra session. It does not replace a lift or a swim, bike, or run.';
comment on column public.f3_logs.ao is 'The workout location, called an AO.';
comment on column public.f3_logs.q is 'The leader for that morning, called the Q.';

create index if not exists f3_logs_user_date on public.f3_logs (user_id, log_date desc);
create index if not exists f3_logs_session on public.f3_logs (session_id);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'f3_logs_session_id_fkey') then
    alter table public.f3_logs
      add constraint f3_logs_session_id_fkey
      foreign key (session_id) references public.sessions (id) on delete set null;
  end if;
exception when others then
  raise notice 'f3_logs session foreign key was skipped: %', sqlerrm;
end $$;

alter table public.f3_logs enable row level security;

drop policy if exists f3_logs_own on public.f3_logs;
create policy f3_logs_own on public.f3_logs
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on table public.f3_logs from anon, authenticated;
grant select, insert, update, delete on table public.f3_logs to authenticated;
grant select, insert, update, delete on table public.f3_logs to service_role;

grant usage, select on sequence public.f3_logs_id_seq to authenticated, service_role;
