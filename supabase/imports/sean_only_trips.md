# Sean Only trip import (review only)

Do **not** insert these trips into production until the Sean Only privacy change is approved and live.

- Stored trip type: `sean_only`
- Filter label: Solo under Who, visible only on Sean's account
- Do not apply `supabase/migrations/20261220_adventures_trip_who.sql` from this PR
- Do not import section 3 uncertain trips or section 5 excluded trips
- Cancún, Mexico, Oct 3–7, 2012 is **not** included. Sean said that trip was Sean and Tiff. This file does not add it as a couple trip either.

Machine-readable list: `supabase/imports/sean_only_trips.json`

## Counts

| Group | Count | Dates |
| --- | ---: | --- |
| Ready to import, exact dates | 73 | Present |
| Pending exact dates | 88 | Missing; not invented |
| Listed total | 161 | |

Ready trips: sections 1, 2, and 4 with exact dates, plus Northwest Arkansas / Crawford County, AR, Nov 13–15, 2026.

Pending trips: Phoenix visits without exact days, plus Wichita (30), Lincoln (24), Omaha (8), and Manhattan, KS (6). Timeline files `travel_windows.json` and `unmatched_dest_clusters.json` were not available on this machine.

## Additional confirmation

- Include: Northwest Arkansas / Crawford County, AR, Nov 13–15, 2026, Sean solo
- Exclude: Cancún, Mexico, Oct 3–7, 2012, Sean and Tiff

## Phoenix note

Sean described Phoenix as 20 trips. The listed breakdown is Jul 2015; 7 in 2017; 9 in 2018; 3 in 2019; and Jan 4–6, 2021. That is 21 entries. The Jan 4–6, 2021 trip has exact dates and is in the ready list. The other 20 Phoenix visits are pending exact days. No extra Phoenix trip was invented or dropped.

## Regional drives with missing dates

- Wichita, KS: 30 trips, 2013–2026
- Lincoln, NE: 24 trips, 2013–2025
- Omaha, NE: 8 trips, 2014–2025
- Manhattan, KS: 6 trips, 2013–2022
