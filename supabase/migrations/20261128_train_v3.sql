-- Training Log 3.0: 70.3 prep, cardio logs, and a phase override.
-- Additive only. Safe to run more than once.
--
-- Does not UPDATE, DELETE, TRUNCATE, or reseed sessions, sets, exercises,
-- exercise_templates, profiles, nutrition, hydration, weigh-ins, body scans,
-- or session swaps. New columns are nullable, so current rows stay valid
-- and mean what they mean today. Null phase_override follows the bench:
-- the upper-body block stays on until a completed bench press set at 225 lb
-- or more, for at least one rep.
--
-- Project: accountability (hmdfosdafnrrygsctoaj). Run this in the Supabase
-- SQL editor. Do not apply it from the app deploy. Reload the API schema
-- if PostgREST does not see cardio_logs.

alter table public.profiles add column if not exists phase_override text;
alter table public.profiles add column if not exists phase_switched_on date;
alter table public.profiles add column if not exists goal_703_seconds integer;
alter table public.profiles add column if not exists ftp_watts numeric;

alter table public.profiles drop constraint if exists profiles_phase_override_check;
alter table public.profiles
  add constraint profiles_phase_override_check
  check (phase_override is null or phase_override in ('upper', 'ironman'));

alter table public.profiles drop constraint if exists profiles_goal_703_seconds_check;
alter table public.profiles
  add constraint profiles_goal_703_seconds_check
  check (goal_703_seconds is null or (goal_703_seconds >= 60 and goal_703_seconds <= 86400));

alter table public.profiles drop constraint if exists profiles_ftp_watts_check;
alter table public.profiles
  add constraint profiles_ftp_watts_check
  check (ftp_watts is null or (ftp_watts > 0 and ftp_watts <= 600));

comment on column public.profiles.phase_override is
  'Null follows the bench. upper keeps the current block. ironman starts 70.3 prep on phase_switched_on.';
comment on column public.profiles.phase_switched_on is
  'Manual 70.3 start date. A bench of 225 uses the set date instead, and does not write this column.';
comment on column public.profiles.goal_703_seconds is
  'Goal finish time for Ironman 70.3 Muncie, in seconds. Null until he sets one.';
comment on column public.profiles.ftp_watts is
  'Bike FTP in watts. Null means the estimate infers FTP from logged rides.';

alter table public.sessions add column if not exists modality text;
alter table public.sessions add column if not exists sport text;
alter table public.sessions add column if not exists split_key text;

comment on column public.sessions.modality is
  'Null on every existing row, which is a lifting session. cardio is a 3.0 ride, swim, run, or brick.';
comment on column public.sessions.split_key is
  'Null on the five-day block. push_a, push_b, pull_a, pull_b, legs_a, or legs_b on the 3.0 strength block.';
comment on column public.sessions.sport is
  'Null on lifting sessions. swim, bike, run, or brick when modality is cardio.';

create index if not exists sessions_user_split on public.sessions (user_id, split_key) where split_key is not null;

create table if not exists public.cardio_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  session_id integer,
  log_date date not null,
  sport text not null,
  distance_yd numeric,
  distance_mi numeric,
  duration_sec integer,
  avg_power numeric,
  avg_hr integer,
  rpe numeric,
  notes text,
  blocks jsonb,
  planned_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cardio_logs_sport_check check (sport in ('swim', 'bike', 'run', 'brick')),
  constraint cardio_logs_duration_check check (duration_sec is null or duration_sec >= 0),
  constraint cardio_logs_distance_yd_check check (distance_yd is null or distance_yd >= 0),
  constraint cardio_logs_distance_mi_check check (distance_mi is null or distance_mi >= 0),
  constraint cardio_logs_power_check check (avg_power is null or avg_power >= 0),
  constraint cardio_logs_hr_check check (avg_hr is null or (avg_hr >= 30 and avg_hr <= 230)),
  constraint cardio_logs_rpe_check check (rpe is null or (rpe >= 0 and rpe <= 10))
);

comment on table public.cardio_logs is
  'One logged swim, bike, run, or brick. A brick stores the two parts in blocks. Lifting stays in sets.';

create index if not exists cardio_logs_user_date on public.cardio_logs (user_id, log_date desc);
create index if not exists cardio_logs_session on public.cardio_logs (session_id);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'cardio_logs_session_id_fkey') then
    alter table public.cardio_logs
      add constraint cardio_logs_session_id_fkey
      foreign key (session_id) references public.sessions (id) on delete set null;
  end if;
exception when others then
  raise notice 'cardio_logs session foreign key was skipped: %', sqlerrm;
end $$;

alter table public.cardio_logs enable row level security;

drop policy if exists cardio_logs_own on public.cardio_logs;
create policy cardio_logs_own on public.cardio_logs
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Default privileges on this project grant anon and authenticated ALL on new
-- tables, including TRUNCATE. RLS does not apply to TRUNCATE, so those grants
-- have to be removed. authenticated keeps row DML only. service_role is not
-- revoked. anon gets nothing.
revoke all on table public.cardio_logs from anon, authenticated;
grant select, insert, update, delete on table public.cardio_logs to authenticated;
grant select, insert, update, delete on table public.cardio_logs to service_role;

grant usage, select on sequence public.cardio_logs_id_seq to authenticated, service_role;
