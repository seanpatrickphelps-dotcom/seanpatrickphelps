-- Additive Who values for /adventures trip filters.
-- Safe to run more than once. Does not UPDATE, DELETE, reclassify, or insert trips.
--
-- Current stored trip_type values stay as they are:
--   all_family, couple, weekend_holiday
-- New values this file allows, without assigning them to any trip:
--   dad_son, mom_son, sean_only
--
-- sean_only is visible only to Sean. The API hides those trips from every other
-- family login. Do not seed Sean-only trips in this migration.
-- Do not apply this file from the app deploy. Run it in the Supabase SQL editor
-- for accountability (hmdfosdafnrrygsctoaj) only after review. Reload the API
-- schema if PostgREST does not see the new constraint.

alter table public.adventures_trips drop constraint if exists adventures_trips_trip_type_check;
alter table public.adventures_trips
  add constraint adventures_trips_trip_type_check
  check (trip_type in ('all_family', 'couple', 'weekend_holiday', 'dad_son', 'mom_son', 'sean_only'));

comment on table public.adventures_trips is
  'One family adventure. status is past, upcoming, or idea. trip_type is all_family, couple, weekend_holiday, dad_son, mom_son, or sean_only. sean_only is visible only to Sean. values holds P.H.E.L.P.S. keys.';
