-- Phelps family adventures scrapbook and trip planner.
-- Additive only. Safe to run more than once.
--
-- Does not UPDATE, DELETE, TRUNCATE, or reseed coach, train, nutrition,
-- weigh-in, scan, cardio, or F3 tables. New objects use the adventures_
-- prefix so they can share this project without colliding.
--
-- Project: accountability (hmdfosdafnrrygsctoaj). Run this in the Supabase
-- SQL editor. Do not apply it from the app deploy. Reload the API schema
-- if PostgREST does not see the new tables.
--
-- Passwords are never stored in this file. Members are seeded with a null
-- password_hash. Sean sets passwords with Vercel env vars or the admin
-- screen after the first bootstrap login. See supabase/ADVENTURES_SETUP.md.
--
-- Storage: this migration creates a private bucket named adventures-photos.
-- Photos are served only through /api/adventures-photo after a family login.

create table if not exists public.adventures_members (
  id bigint generated always as identity primary key,
  slug text not null unique,
  display_name text not null,
  role text not null check (role in ('admin', 'member')),
  password_hash text,
  password_set_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint adventures_members_slug_check check (slug in ('sean', 'tiffany', 'noah', 'luca', 'ezra'))
);

comment on table public.adventures_members is
  'The five Phelps family logins. password_hash is scrypt. Null means the password has not been set yet.';

create table if not exists public.adventures_sessions (
  id bigint generated always as identity primary key,
  member_id bigint not null references public.adventures_members (id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

comment on table public.adventures_sessions is
  'Hashed session tokens for /adventures. The raw token lives only in an httpOnly cookie.';

create index if not exists adventures_sessions_member on public.adventures_sessions (member_id);
create index if not exists adventures_sessions_expires on public.adventures_sessions (expires_at);

create table if not exists public.adventures_trips (
  id bigint generated always as identity primary key,
  title text not null,
  place_name text,
  lat double precision,
  lng double precision,
  status text not null default 'idea' check (status in ('past', 'upcoming', 'idea')),
  trip_type text not null default 'all_family' check (trip_type in ('all_family', 'couple', 'weekend_holiday')),
  start_date date,
  end_date date,
  target_season text,
  target_year integer,
  summary text,
  highlights text,
  itinerary_doc_url text,
  values text[] not null default '{}',
  created_by bigint references public.adventures_members (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint adventures_trips_lat_check check (lat is null or (lat >= -90 and lat <= 90)),
  constraint adventures_trips_lng_check check (lng is null or (lng >= -180 and lng <= 180)),
  constraint adventures_trips_year_check check (target_year is null or (target_year >= 1990 and target_year <= 2100))
);

comment on table public.adventures_trips is
  'One family adventure. status is past, upcoming, or idea. trip_type is all_family, couple, or weekend_holiday. values holds P.H.E.L.P.S. keys.';

alter table public.adventures_trips add column if not exists trip_type text not null default 'all_family';
alter table public.adventures_trips drop constraint if exists adventures_trips_trip_type_check;
alter table public.adventures_trips
  add constraint adventures_trips_trip_type_check
  check (trip_type in ('all_family', 'couple', 'weekend_holiday'));

create index if not exists adventures_trips_status on public.adventures_trips (status, updated_at desc);
create index if not exists adventures_trips_type on public.adventures_trips (trip_type);
create index if not exists adventures_trips_year on public.adventures_trips (target_year);

create table if not exists public.adventures_places (
  id bigint generated always as identity primary key,
  trip_id bigint not null references public.adventures_trips (id) on delete cascade,
  name text not null,
  lat double precision not null,
  lng double precision not null,
  note text,
  source text,
  created_by bigint references public.adventures_members (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint adventures_places_lat_check check (lat >= -90 and lat <= 90),
  constraint adventures_places_lng_check check (lng >= -180 and lng <= 180)
);

comment on table public.adventures_places is
  'Extra map pins attached to an adventure, including Google Saved Maps imports.';

create index if not exists adventures_places_trip on public.adventures_places (trip_id);

create table if not exists public.adventures_memories (
  id bigint generated always as identity primary key,
  trip_id bigint not null references public.adventures_trips (id) on delete cascade,
  member_id bigint not null references public.adventures_members (id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.adventures_memories is
  'A favorite moment or reflection, attributed to the family member who wrote it.';

create index if not exists adventures_memories_trip on public.adventures_memories (trip_id, created_at);

create table if not exists public.adventures_itinerary_days (
  id bigint generated always as identity primary key,
  trip_id bigint not null references public.adventures_trips (id) on delete cascade,
  day_number integer not null,
  day_date date,
  title text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (trip_id, day_number),
  constraint adventures_itinerary_day_check check (day_number >= 1 and day_number <= 60)
);

comment on table public.adventures_itinerary_days is
  'One day of a structured trip itinerary.';

create table if not exists public.adventures_photos (
  id bigint generated always as identity primary key,
  trip_id bigint not null references public.adventures_trips (id) on delete cascade,
  member_id bigint not null references public.adventures_members (id) on delete cascade,
  storage_path text not null unique,
  caption text,
  content_type text,
  created_at timestamptz not null default now()
);

comment on table public.adventures_photos is
  'A private trip photo in the adventures-photos bucket. Served only through the authenticated API.';

create index if not exists adventures_photos_trip on public.adventures_photos (trip_id, created_at);

create table if not exists public.adventures_links (
  id bigint generated always as identity primary key,
  trip_id bigint not null references public.adventures_trips (id) on delete cascade,
  member_id bigint references public.adventures_members (id) on delete set null,
  kind text not null check (kind in ('photos', 'drive', 'youtube', 'doc', 'other')),
  url text not null,
  title text,
  created_at timestamptz not null default now()
);

comment on table public.adventures_links is
  'Google Photos, Drive, YouTube, or other album and video links for a trip.';

create index if not exists adventures_links_trip on public.adventures_links (trip_id);

create table if not exists public.adventures_votes (
  trip_id bigint not null references public.adventures_trips (id) on delete cascade,
  member_id bigint not null references public.adventures_members (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (trip_id, member_id)
);

comment on table public.adventures_votes is
  'A heart from one family member for a future or dream trip.';

create table if not exists public.adventures_comments (
  id bigint generated always as identity primary key,
  trip_id bigint not null references public.adventures_trips (id) on delete cascade,
  member_id bigint not null references public.adventures_members (id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

comment on table public.adventures_comments is
  'A planning comment on an upcoming or dream adventure.';

create index if not exists adventures_comments_trip on public.adventures_comments (trip_id, created_at);

insert into public.adventures_members (slug, display_name, role)
values
  ('sean', 'Sean', 'admin'),
  ('tiffany', 'Tiffany', 'admin'),
  ('noah', 'Noah', 'member'),
  ('luca', 'Luca', 'member'),
  ('ezra', 'Ezra', 'member')
on conflict (slug) do update
  set display_name = excluded.display_name,
      role = excluded.role,
      updated_at = now();

-- Private photo bucket. public = false keeps objects off the public CDN.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'adventures-photos',
  'adventures-photos',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- No storage policies for anon or authenticated. The API uses the service role.

alter table public.adventures_members enable row level security;
alter table public.adventures_sessions enable row level security;
alter table public.adventures_trips enable row level security;
alter table public.adventures_places enable row level security;
alter table public.adventures_memories enable row level security;
alter table public.adventures_itinerary_days enable row level security;
alter table public.adventures_photos enable row level security;
alter table public.adventures_links enable row level security;
alter table public.adventures_votes enable row level security;
alter table public.adventures_comments enable row level security;

-- Default privileges on this project grant anon and authenticated ALL on new
-- tables, including TRUNCATE. RLS does not apply to TRUNCATE. The adventures
-- API uses the service role only, so anon and authenticated get nothing.
revoke all on table public.adventures_members from anon, authenticated;
revoke all on table public.adventures_sessions from anon, authenticated;
revoke all on table public.adventures_trips from anon, authenticated;
revoke all on table public.adventures_places from anon, authenticated;
revoke all on table public.adventures_memories from anon, authenticated;
revoke all on table public.adventures_itinerary_days from anon, authenticated;
revoke all on table public.adventures_photos from anon, authenticated;
revoke all on table public.adventures_links from anon, authenticated;
revoke all on table public.adventures_votes from anon, authenticated;
revoke all on table public.adventures_comments from anon, authenticated;

grant select, insert, update, delete on table public.adventures_members to service_role;
grant select, insert, update, delete on table public.adventures_sessions to service_role;
grant select, insert, update, delete on table public.adventures_trips to service_role;
grant select, insert, update, delete on table public.adventures_places to service_role;
grant select, insert, update, delete on table public.adventures_memories to service_role;
grant select, insert, update, delete on table public.adventures_itinerary_days to service_role;
grant select, insert, update, delete on table public.adventures_photos to service_role;
grant select, insert, update, delete on table public.adventures_links to service_role;
grant select, insert, update, delete on table public.adventures_votes to service_role;
grant select, insert, update, delete on table public.adventures_comments to service_role;

grant usage, select on all sequences in schema public to service_role;
