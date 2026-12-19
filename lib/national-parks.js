// The 63 US National Parks shown on the Phelps family wall map.
// Chiricahua became the 64th park in 2026; this tracker stays aligned with
// the framed "National Park Adventures" map and the requested 63-park count.

export const NATIONAL_PARKS = [
  { id: "acadia", name: "Acadia", full_name: "Acadia National Park", state: "Maine", lat: 44.35, lng: -68.21, radius_km: 35, aliases: ["acadia"] },
  { id: "american-samoa", name: "American Samoa", full_name: "National Park of American Samoa", state: "American Samoa", lat: -14.25, lng: -170.68, radius_km: 50, aliases: ["american samoa", "national park of american samoa"] },
  { id: "arches", name: "Arches", full_name: "Arches National Park", state: "Utah", lat: 38.68, lng: -109.57, radius_km: 30, aliases: ["arches"] },
  { id: "badlands", name: "Badlands", full_name: "Badlands National Park", state: "South Dakota", lat: 43.75, lng: -102.50, radius_km: 45, aliases: ["badlands"] },
  { id: "big-bend", name: "Big Bend", full_name: "Big Bend National Park", state: "Texas", lat: 29.25, lng: -103.25, radius_km: 70, aliases: ["big bend"] },
  { id: "biscayne", name: "Biscayne", full_name: "Biscayne National Park", state: "Florida", lat: 25.65, lng: -80.08, radius_km: 40, aliases: ["biscayne"] },
  { id: "black-canyon", name: "Black Canyon of the Gunnison", full_name: "Black Canyon of the Gunnison National Park", state: "Colorado", lat: 38.57, lng: -107.72, radius_km: 25, aliases: ["black canyon of the gunnison", "black canyon"] },
  { id: "bryce-canyon", name: "Bryce Canyon", full_name: "Bryce Canyon National Park", state: "Utah", lat: 37.57, lng: -112.18, radius_km: 30, aliases: ["bryce canyon", "bryce"] },
  { id: "canyonlands", name: "Canyonlands", full_name: "Canyonlands National Park", state: "Utah", lat: 38.20, lng: -109.93, radius_km: 55, aliases: ["canyonlands"] },
  { id: "capitol-reef", name: "Capitol Reef", full_name: "Capitol Reef National Park", state: "Utah", lat: 38.20, lng: -111.17, radius_km: 50, aliases: ["capitol reef"] },
  { id: "carlsbad-caverns", name: "Carlsbad Caverns", full_name: "Carlsbad Caverns National Park", state: "New Mexico", lat: 32.17, lng: -104.44, radius_km: 30, aliases: ["carlsbad caverns", "carlsbad"] },
  { id: "channel-islands", name: "Channel Islands", full_name: "Channel Islands National Park", state: "California", lat: 34.01, lng: -119.42, radius_km: 55, aliases: ["channel islands"] },
  { id: "congaree", name: "Congaree", full_name: "Congaree National Park", state: "South Carolina", lat: 33.78, lng: -80.78, radius_km: 25, aliases: ["congaree"] },
  { id: "crater-lake", name: "Crater Lake", full_name: "Crater Lake National Park", state: "Oregon", lat: 42.94, lng: -122.10, radius_km: 30, aliases: ["crater lake"] },
  { id: "cuyahoga-valley", name: "Cuyahoga Valley", full_name: "Cuyahoga Valley National Park", state: "Ohio", lat: 41.24, lng: -81.55, radius_km: 30, aliases: ["cuyahoga valley", "cuyahoga"] },
  { id: "death-valley", name: "Death Valley", full_name: "Death Valley National Park", state: "California", lat: 36.24, lng: -116.82, radius_km: 110, aliases: ["death valley"] },
  { id: "denali", name: "Denali", full_name: "Denali National Park", state: "Alaska", lat: 63.33, lng: -150.50, radius_km: 120, aliases: ["denali", "mount mckinley", "mt mckinley"] },
  { id: "dry-tortugas", name: "Dry Tortugas", full_name: "Dry Tortugas National Park", state: "Florida", lat: 24.63, lng: -82.87, radius_km: 35, aliases: ["dry tortugas"] },
  { id: "everglades", name: "Everglades", full_name: "Everglades National Park", state: "Florida", lat: 25.32, lng: -80.93, radius_km: 80, aliases: ["everglades"] },
  { id: "gates-of-the-arctic", name: "Gates of the Arctic", full_name: "Gates of the Arctic National Park", state: "Alaska", lat: 67.78, lng: -153.30, radius_km: 160, aliases: ["gates of the arctic"] },
  { id: "gateway-arch", name: "Gateway Arch", full_name: "Gateway Arch National Park", state: "Missouri", lat: 38.63, lng: -90.19, radius_km: 8, aliases: ["gateway arch"] },
  { id: "glacier-bay", name: "Glacier Bay", full_name: "Glacier Bay National Park", state: "Alaska", lat: 58.50, lng: -137.00, radius_km: 90, aliases: ["glacier bay"] },
  { id: "glacier", name: "Glacier", full_name: "Glacier National Park", state: "Montana", lat: 48.80, lng: -114.00, radius_km: 70, aliases: ["glacier national park", "going to the sun"], strict: true },
  { id: "grand-canyon", name: "Grand Canyon", full_name: "Grand Canyon National Park", state: "Arizona", lat: 36.06, lng: -112.14, radius_km: 80, aliases: ["grand canyon"] },
  { id: "grand-teton", name: "Grand Teton", full_name: "Grand Teton National Park", state: "Wyoming", lat: 43.73, lng: -110.80, radius_km: 40, aliases: ["grand teton", "jenny lake"] },
  { id: "great-basin", name: "Great Basin", full_name: "Great Basin National Park", state: "Nevada", lat: 38.98, lng: -114.30, radius_km: 35, aliases: ["great basin"] },
  { id: "great-sand-dunes", name: "Great Sand Dunes", full_name: "Great Sand Dunes National Park", state: "Colorado", lat: 37.73, lng: -105.51, radius_km: 30, aliases: ["great sand dunes"] },
  { id: "great-smoky-mountains", name: "Great Smoky Mountains", full_name: "Great Smoky Mountains National Park", state: "Tennessee", lat: 35.68, lng: -83.53, radius_km: 55, aliases: ["great smoky mountains", "great smoky", "smoky mountains", "smokies"] },
  { id: "guadalupe-mountains", name: "Guadalupe Mountains", full_name: "Guadalupe Mountains National Park", state: "Texas", lat: 31.92, lng: -104.87, radius_km: 30, aliases: ["guadalupe mountains", "guadalupe peak"] },
  { id: "haleakala", name: "Haleakalā", full_name: "Haleakalā National Park", state: "Hawaii", lat: 20.72, lng: -156.17, radius_km: 30, aliases: ["haleakala", "haleakalā"] },
  { id: "hawaii-volcanoes", name: "Hawaiʻi Volcanoes", full_name: "Hawaiʻi Volcanoes National Park", state: "Hawaii", lat: 19.38, lng: -155.20, radius_km: 45, aliases: ["hawaii volcanoes", "hawaiʻi volcanoes", "hawaii volcanoes national park", "kilauea", "kīlauea"] },
  { id: "hot-springs", name: "Hot Springs", full_name: "Hot Springs National Park", state: "Arkansas", lat: 34.51, lng: -93.05, radius_km: 12, aliases: ["hot springs national park"], strict: true },
  { id: "indiana-dunes", name: "Indiana Dunes", full_name: "Indiana Dunes National Park", state: "Indiana", lat: 41.6533, lng: -87.0524, radius_km: 25, aliases: ["indiana dunes"] },
  { id: "isle-royale", name: "Isle Royale", full_name: "Isle Royale National Park", state: "Michigan", lat: 48.10, lng: -88.55, radius_km: 45, aliases: ["isle royale"] },
  { id: "joshua-tree", name: "Joshua Tree", full_name: "Joshua Tree National Park", state: "California", lat: 33.79, lng: -115.90, radius_km: 55, aliases: ["joshua tree"] },
  { id: "katmai", name: "Katmai", full_name: "Katmai National Park", state: "Alaska", lat: 58.50, lng: -155.00, radius_km: 110, aliases: ["katmai"] },
  { id: "kenai-fjords", name: "Kenai Fjords", full_name: "Kenai Fjords National Park", state: "Alaska", lat: 59.92, lng: -149.65, radius_km: 70, aliases: ["kenai fjords", "exit glacier"] },
  { id: "kings-canyon", name: "Kings Canyon", full_name: "Kings Canyon National Park", state: "California", lat: 36.80, lng: -118.55, radius_km: 45, aliases: ["kings canyon"] },
  { id: "kobuk-valley", name: "Kobuk Valley", full_name: "Kobuk Valley National Park", state: "Alaska", lat: 67.55, lng: -159.28, radius_km: 90, aliases: ["kobuk valley"] },
  { id: "lake-clark", name: "Lake Clark", full_name: "Lake Clark National Park", state: "Alaska", lat: 60.97, lng: -153.42, radius_km: 100, aliases: ["lake clark"] },
  { id: "lassen-volcanic", name: "Lassen Volcanic", full_name: "Lassen Volcanic National Park", state: "California", lat: 40.49, lng: -121.51, radius_km: 30, aliases: ["lassen volcanic", "lassen peak", "lassen"] },
  { id: "mammoth-cave", name: "Mammoth Cave", full_name: "Mammoth Cave National Park", state: "Kentucky", lat: 37.18, lng: -86.10, radius_km: 30, aliases: ["mammoth cave"] },
  { id: "mesa-verde", name: "Mesa Verde", full_name: "Mesa Verde National Park", state: "Colorado", lat: 37.18, lng: -108.49, radius_km: 25, aliases: ["mesa verde"] },
  { id: "mount-rainier", name: "Mount Rainier", full_name: "Mount Rainier National Park", state: "Washington", lat: 46.85, lng: -121.75, radius_km: 35, aliases: ["mount rainier", "mt rainier", "mt. rainier"] },
  { id: "new-river-gorge", name: "New River Gorge", full_name: "New River Gorge National Park and Preserve", state: "West Virginia", lat: 38.07, lng: -81.08, radius_km: 30, aliases: ["new river gorge"] },
  { id: "north-cascades", name: "North Cascades", full_name: "North Cascades National Park", state: "Washington", lat: 48.70, lng: -121.20, radius_km: 50, aliases: ["north cascades"] },
  { id: "olympic", name: "Olympic", full_name: "Olympic National Park", state: "Washington", lat: 47.97, lng: -123.50, radius_km: 70, aliases: ["olympic national park", "hoh rainforest"], strict: true },
  { id: "petrified-forest", name: "Petrified Forest", full_name: "Petrified Forest National Park", state: "Arizona", lat: 35.07, lng: -109.78, radius_km: 35, aliases: ["petrified forest"] },
  { id: "pinnacles", name: "Pinnacles", full_name: "Pinnacles National Park", state: "California", lat: 36.48, lng: -121.16, radius_km: 20, aliases: ["pinnacles"] },
  { id: "redwood", name: "Redwood", full_name: "Redwood National Park", state: "California", lat: 41.30, lng: -124.00, radius_km: 50, aliases: ["redwood national park", "redwood national"], strict: true },
  { id: "rocky-mountain", name: "Rocky Mountain", full_name: "Rocky Mountain National Park", state: "Colorado", lat: 40.40, lng: -105.58, radius_km: 40, aliases: ["rocky mountain national park", "trail ridge"] },
  { id: "saguaro", name: "Saguaro", full_name: "Saguaro National Park", state: "Arizona", lat: 32.25, lng: -110.50, radius_km: 35, aliases: ["saguaro"] },
  { id: "sequoia", name: "Sequoia", full_name: "Sequoia National Park", state: "California", lat: 36.43, lng: -118.68, radius_km: 45, aliases: ["sequoia national park", "general sherman"] },
  { id: "shenandoah", name: "Shenandoah", full_name: "Shenandoah National Park", state: "Virginia", lat: 38.53, lng: -78.35, radius_km: 55, aliases: ["shenandoah", "skyline drive"] },
  { id: "theodore-roosevelt", name: "Theodore Roosevelt", full_name: "Theodore Roosevelt National Park", state: "North Dakota", lat: 46.97, lng: -103.45, radius_km: 40, aliases: ["theodore roosevelt"] },
  { id: "virgin-islands", name: "Virgin Islands", full_name: "Virgin Islands National Park", state: "U.S. Virgin Islands", lat: 18.33, lng: -64.73, radius_km: 20, aliases: ["virgin islands national park", "trunk bay"] },
  { id: "voyageurs", name: "Voyageurs", full_name: "Voyageurs National Park", state: "Minnesota", lat: 48.50, lng: -92.88, radius_km: 40, aliases: ["voyageurs"] },
  { id: "white-sands", name: "White Sands", full_name: "White Sands National Park", state: "New Mexico", lat: 32.78, lng: -106.17, radius_km: 30, aliases: ["white sands"] },
  { id: "wind-cave", name: "Wind Cave", full_name: "Wind Cave National Park", state: "South Dakota", lat: 43.57, lng: -103.48, radius_km: 20, aliases: ["wind cave"] },
  { id: "wrangell-st-elias", name: "Wrangell–St. Elias", full_name: "Wrangell-St. Elias National Park", state: "Alaska", lat: 61.00, lng: -142.00, radius_km: 160, aliases: ["wrangell st elias", "wrangell-st elias", "wrangell"] },
  { id: "yellowstone", name: "Yellowstone", full_name: "Yellowstone National Park", state: "Wyoming", lat: 44.60, lng: -110.50, radius_km: 90, aliases: ["yellowstone", "old faithful", "grand prismatic"] },
  { id: "yosemite", name: "Yosemite", full_name: "Yosemite National Park", state: "California", lat: 37.83, lng: -119.50, radius_km: 50, aliases: ["yosemite", "half dome", "el capitan"] },
  { id: "zion", name: "Zion", full_name: "Zion National Park", state: "Utah", lat: 37.30, lng: -113.05, radius_km: 35, aliases: ["zion"] },
];

export const NATIONAL_PARK_COUNT = NATIONAL_PARKS.length;

export function normalizeParkText(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (n) => (Number(n) * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function parkNeedles(park) {
  const names = [park.full_name, ...(park.aliases || [])];
  if (!park.strict) names.push(park.name);
  return names.map(normalizeParkText).filter(Boolean).sort((a, b) => b.length - a.length);
}

function parksMentioned(text) {
  const hay = ` ${normalizeParkText(text)} `;
  if (!hay.trim()) return [];
  const found = [];
  for (const park of NATIONAL_PARKS) {
    const hit = parkNeedles(park).find((name) => hay.includes(` ${name} `));
    if (hit) found.push({ park, len: hit.length, needle: hit });
  }
  found.sort((a, b) => b.len - a.len);
  const kept = [];
  for (const item of found) {
    if (kept.some((other) => other.needle.includes(item.needle) && other.park.id !== item.park.id)) continue;
    kept.push(item);
  }
  return kept.map((item) => item.park);
}

function nearestPark(lat, lng) {
  if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) return null;
  let best = null;
  for (const park of NATIONAL_PARKS) {
    const km = haversineKm(lat, lng, park.lat, park.lng);
    if (km <= park.radius_km && (!best || km < best.km)) best = { park, km };
  }
  return best;
}

function tripIsVisited(trip, place) {
  const visit = place?.visit_status;
  if (visit === "planned") return false;
  if (visit === "visited" || visit === "favorite") return true;
  return trip?.status === "past";
}

export function matchNationalParks(trips = []) {
  const hits = new Map(NATIONAL_PARKS.map((park) => [park.id, {
    ...park,
    visited: false,
    favorite: false,
    planned: false,
    trip_ids: [],
    matched_by: [],
  }]));

  const remember = (parkId, trip, reason, { visited, favorite, planned }) => {
    const row = hits.get(parkId);
    if (!row) return;
    if (!row.trip_ids.includes(trip.id)) row.trip_ids.push(trip.id);
    if (!row.matched_by.includes(reason)) row.matched_by.push(reason);
    if (visited) row.visited = true;
    if (favorite) row.favorite = true;
    if (planned && !row.visited) row.planned = true;
  };

  for (const trip of trips) {
    const texts = [trip.title, trip.place_name, trip.summary, trip.highlights];
    const places = trip.places || [];
    for (const place of places) texts.push(place.name, place.note);

    const mentioned = new Set();
    for (const text of texts) {
      for (const park of parksMentioned(text)) mentioned.add(park.id);
    }
    for (const parkId of mentioned) {
      const favorite = places.some((p) => p.visit_status === "favorite");
      remember(parkId, trip, "name", {
        visited: trip.status === "past" || places.some((p) => tripIsVisited(trip, p)),
        favorite,
        planned: trip.status !== "past",
      });
    }

    const pins = [
      { lat: trip.lat, lng: trip.lng, visit_status: trip.status === "past" ? "visited" : "planned" },
      ...places,
    ];
    for (const pin of pins) {
      const near = nearestPark(pin.lat, pin.lng);
      if (!near) continue;
      remember(near.park.id, trip, "location", {
        visited: tripIsVisited(trip, pin),
        favorite: pin.visit_status === "favorite",
        planned: !tripIsVisited(trip, pin),
      });
    }
  }

  const parks = NATIONAL_PARKS.map((park) => hits.get(park.id));
  return {
    total: NATIONAL_PARK_COUNT,
    visited_count: parks.filter((p) => p.visited).length,
    parks,
  };
}
