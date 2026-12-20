# Phelps Adventures setup

`/adventures` is a private family scrapbook. It shares the existing **accountability** Supabase project (`hmdfosdafnrrygsctoaj`) and the same Vercel project as the rest of seanpatrickphelps.com.

Do not add `/adventures` to the public navigation or `sitemap.xml`.

## 1. Run the SQL migration

In the Supabase SQL editor for **accountability**, run:

`supabase/migrations/20261219_adventures.sql`

Then run the additive stop-status migration:

`supabase/migrations/20261219_adventures_place_status.sql`

Then, when you are ready to store Dad & Son, Mom & Son, or Sean-only Solo trips, run:

`supabase/migrations/20261220_adventures_trip_who.sql`

When you are ready for stop pins to show Google Photos items, run:

`supabase/migrations/20261220_adventures_place_media.sql`

That file only creates `adventures_place_media`. It stores album item references, not photo or video files. Originals stay in Google Photos. Do not put family album mappings in this public repository. The app still works if that file has not been run yet: pins simply show no album items.

That file only widens the `trip_type` check. It does not reclassify or delete existing trips. The Trips filter menu works before that file is run; Dad & Son, Mom & Son, and Solo simply match no current records.

That file:

- Creates `adventures_*` tables
- Seeds Sean, Tiffany, Noah, Luca, and Ezra with **no passwords**
- Adds `trip_type` on each adventure: `all_family` (default), `couple` (Sean & Tiff), or `weekend_holiday`
- The later Who migration can also allow `dad_son`, `mom_son`, and `sean_only`. Sean Only trips are returned only to Sean. Do not apply `supabase/migrations/20261220_adventures_trip_who.sql` until that privacy change is reviewed. Do not commit Sean Only trip lists to this public repository.
- The second file adds optional `visit_status`, `pin_color`, and `sort_order` on `adventures_places`. The app still works if that file has not been run yet.
- Creates the private Storage bucket `adventures-photos`
- Enables RLS and revokes `anon` / `authenticated` table access

Reload the API schema if PostgREST does not see the new tables.

If the Storage insert is blocked, create the bucket by hand:

1. Storage → New bucket
2. Name: `adventures-photos`
3. Public: **off**
4. File size limit: 5 MB
5. Allowed MIME types: `image/jpeg`, `image/png`, `image/webp`, `image/gif`

Leave the bucket private. The app never uses a public URL.

## 2. Vercel environment variables

The training log already uses `SUPABASE_URL` and `SUPABASE_SERVICE_KEY`. Adventures uses those same two variables.

Optional password bootstrap (never commit these values):

| Variable | Purpose |
| --- | --- |
| `ADVENTURES_PASSWORD_SEAN` | Sean's login password |
| `ADVENTURES_PASSWORD_TIFFANY` | Tiffany's login password |
| `ADVENTURES_PASSWORD_NOAH` | Noah's login password |
| `ADVENTURES_PASSWORD_LUCA` | Luca's login password |
| `ADVENTURES_PASSWORD_EZRA` | Ezra's login password |
| `ADVENTURES_BOOTSTRAP_SECRET` | One-time secret so Sean can set passwords from the login screen if env passwords are not used |

On the first successful login, if a member still has no password hash and the matching env var is set, the API hashes that env password and stores it. After that, changing the env var does **not** change the stored password. Use the Family admin screen, or clear `password_hash` in SQL and sign in again.

If no env passwords are set, open `/adventures`, choose **Set up family passwords**, enter `ADVENTURES_BOOTSTRAP_SECRET`, and set each person's password. Bootstrap works only while at least one member still has a null hash, or when Sean is signed in as admin.

## 3. Sign in

Visit `https://seanpatrickphelps.com/adventures`.

- Name: `Sean`, `Tiffany`, `Noah`, `Luca`, or `Ezra`
- Password: the password you set
- No email address is required

Sean and Tiffany can edit or delete any entry and manage passwords. All five can add adventures, memories, photos, links, votes, and comments.

Local preview without touching production data:

```
node scripts/adventures-preview.mjs
```

The preview can show practice postcard photos if these files exist on the machine, and it never reads photos from the git repo:

- `/tmp/adventures-private/miami-2026-postcard.jpg`
- `/tmp/adventures-private/washington-2026-postcard.jpg`

Or set `ADVENTURES_PREVIEW_MIAMI_PHOTO` and `ADVENTURES_PREVIEW_WASHINGTON_PHOTO`. Production photos still go in the private `adventures-photos` bucket and are served only through `/api/adventures-photo` after a family login.

Pin photos and videos from a Google Photos shared album are served through `/api/adventures-place-media` after a family login. The preview uses sample drawings, not family album files.

Then open `http://127.0.0.1:4173/adventures`. Every family name uses the preview password `preview-pass`.

On a phone, `/adventures` is an installable PWA (`Phelps Adventures`). Add it to the home screen from Safari or Chrome. The service worker caches only the static app shell and never caches `/api/adventures*` responses.

## 4. Google Saved Maps import

In Google Maps / Takeout, export a saved list as KML, KMZ, GeoJSON, or CSV. In Adventures, open **Import**, drop the file, preview the pins, then import them as Past, Upcoming, or Dream trips — or attach them to an existing adventure.

Google My Maps exports keep pin colors and layer names. The preview groups those pins so each color or folder can be imported as Visited, Favorite, Planned, or Skip. Sean can keep one color for places the family might go, then switch a pin's color after they visit.
