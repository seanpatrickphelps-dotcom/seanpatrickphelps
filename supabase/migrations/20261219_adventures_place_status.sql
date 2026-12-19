-- Optional stop-level pin status for the Phelps family adventures map.
-- Additive and idempotent. Safe to run more than once.
--
-- Does not UPDATE, DELETE, TRUNCATE, or reseed coach, train, nutrition,
-- weigh-in, scan, cardio, F3, or existing adventures trip rows.
--
-- Project: accountability (hmdfosdafnrrygsctoaj). Run this in the Supabase
-- SQL editor after 20261219_adventures.sql. The adventures API stays
-- compatible if this file has not been applied yet: missing columns are
-- treated as visit_status = visited.
--
-- visit_status matches the family wall-map legend:
--   visited  = red    = Places We Have Been
--   planned  = silver = Places We Want To Go
--   favorite = black  = Our Favorite Places

alter table public.adventures_places
  add column if not exists visit_status text not null default 'visited';

alter table public.adventures_places
  drop constraint if exists adventures_places_visit_status_check;

alter table public.adventures_places
  add constraint adventures_places_visit_status_check
  check (visit_status in ('visited', 'planned', 'favorite'));

alter table public.adventures_places
  add column if not exists pin_color text;

alter table public.adventures_places
  add column if not exists sort_order integer;

comment on column public.adventures_places.visit_status is
  'visited, planned, or favorite. Default visited keeps older pins on the wall map.';

comment on column public.adventures_places.pin_color is
  'Optional source color from a Google My Maps import, stored as #rrggbb.';

comment on column public.adventures_places.sort_order is
  'Optional stop order within a trip. Null falls back to id order.';

create index if not exists adventures_places_status
  on public.adventures_places (visit_status);

create index if not exists adventures_places_sort
  on public.adventures_places (trip_id, sort_order, id);
