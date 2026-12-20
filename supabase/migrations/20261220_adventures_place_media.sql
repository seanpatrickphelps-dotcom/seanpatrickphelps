-- Pin-level Google Photos items for /adventures.
-- Additive and idempotent. Safe to run more than once.
--
-- Does not UPDATE, DELETE, TRUNCATE, or reseed coach, train, nutrition,
-- weigh-in, scan, cardio, F3, or existing adventures rows.
-- Does not insert photo mappings, album contents, or media files.
--
-- Original photos and videos stay in Google Photos. This table stores only
-- which shared-album item belongs to which stop pin. The app resolves a
-- temporary display URL after a family login. Do not copy originals into
-- the adventures-photos bucket.
--
-- Project: accountability (hmdfosdafnrrygsctoaj). Run this in the Supabase
-- SQL editor after the earlier adventures migrations. Do not apply it from
-- the app deploy. The adventures API stays compatible if this file has not
-- been applied yet: pin media is treated as empty.
--
-- Do not put family album item IDs, thumbnails, or Sean Only trip data in
-- this public repository.

create table if not exists public.adventures_place_media (
  id bigint generated always as identity primary key,
  trip_id bigint not null references public.adventures_trips (id) on delete cascade,
  place_id bigint not null references public.adventures_places (id) on delete cascade,
  member_id bigint references public.adventures_members (id) on delete set null,
  album_url text not null,
  gphotos_id text,
  album_item integer,
  is_video boolean not null default false,
  caption text,
  sort_order integer,
  created_at timestamptz not null default now(),
  constraint adventures_place_media_album_url_check
    check (char_length(album_url) >= 12 and char_length(album_url) <= 2000),
  constraint adventures_place_media_identity_check
    check (gphotos_id is not null or album_item is not null),
  constraint adventures_place_media_item_check
    check (album_item is null or (album_item >= 1 and album_item <= 20000)),
  constraint adventures_place_media_sort_check
    check (sort_order is null or (sort_order >= 0 and sort_order <= 20000))
);

comment on table public.adventures_place_media is
  'A Google Photos shared-album photo or video assigned to one stop pin. Originals stay in Google Photos.';

comment on column public.adventures_place_media.album_url is
  'Shared album link used to resolve a temporary display URL. Not a stored photo file.';

comment on column public.adventures_place_media.gphotos_id is
  'Google Photos media item id when known. Prefer this over album_item.';

comment on column public.adventures_place_media.album_item is
  '1-based position in the shared album when a media item id is not stored.';

create index if not exists adventures_place_media_trip
  on public.adventures_place_media (trip_id, place_id, sort_order, id);

create index if not exists adventures_place_media_place
  on public.adventures_place_media (place_id, sort_order, id);

create index if not exists adventures_place_media_member
  on public.adventures_place_media (member_id);

create unique index if not exists adventures_place_media_place_gphotos
  on public.adventures_place_media (place_id, gphotos_id)
  where gphotos_id is not null;

create unique index if not exists adventures_place_media_place_album_item
  on public.adventures_place_media (place_id, album_url, album_item)
  where album_item is not null and gphotos_id is null;

alter table public.adventures_place_media enable row level security;

revoke all on table public.adventures_place_media from anon, authenticated;
grant select, insert, update, delete on table public.adventures_place_media to service_role;
grant usage, select on all sequences in schema public to service_role;
