-- Additive Who values for /adventures trip filters.
-- Safe to run more than once. Does not UPDATE, DELETE, or reclassify existing trips.
--
-- Current stored trip_type values stay as they are:
--   all_family, couple, weekend_holiday
-- New values this file allows, without assigning them to any trip:
--   dad_son, mom_son, solo
--
-- solo is Sean-only. The API hides solo trips from every other family login
-- even if a row is added later. Do not seed solo trips in this migration.
--
-- Project: accountability (hmdfosdafnrrygsctoaj). Run this in the Supabase
-- SQL editor. Do not apply it from the app deploy. Reload the API schema
-- if PostgREST does not see the new constraint.

alter table public.adventures_trips drop constraint if exists adventures_trips_trip_type_check;
alter table public.adventures_trips
  add constraint adventures_trips_trip_type_check
  check (trip_type in ('all_family', 'couple', 'weekend_holiday', 'dad_son', 'mom_son', 'solo'));

comment on table public.adventures_trips is
  'One family adventure. status is past, upcoming, or idea. trip_type is all_family, couple, weekend_holiday, dad_son, mom_son, or solo. solo is visible only to Sean. values holds P.H.E.L.P.S. keys.';
