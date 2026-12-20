// Data access for /adventures. Production uses the Supabase service role.
// Tests and the local preview server can set ADVENTURES_MEMORY=1.

import { PHOTO_BUCKET, isMissingColumnError, isMissingRelationError, stripOptionalPlaceFields } from "./adventures.js";

const memory = createMemoryState();

export function useMemoryStore() {
  return process.env.ADVENTURES_MEMORY === "1";
}

export function resetMemoryStore() {
  const next = createMemoryState();
  memory.members = next.members;
  memory.sessions = next.sessions;
  memory.trips = next.trips;
  memory.places = next.places;
  memory.memories = next.memories;
  memory.days = next.days;
  memory.photos = next.photos;
  memory.links = next.links;
  memory.placeMedia = next.placeMedia;
  memory.votes = next.votes;
  memory.comments = next.comments;
  memory.files = next.files;
  memory.ids = next.ids;
}

export function seedMemoryDemo() {
  resetMemoryStore();
  const sean = memory.members.find((m) => m.slug === "sean");
  const tiffany = memory.members.find((m) => m.slug === "tiffany");
  const noah = memory.members.find((m) => m.slug === "noah");
  const luca = memory.members.find((m) => m.slug === "luca");
  const ezra = memory.members.find((m) => m.slug === "ezra");
  const trips = [
    {
      title: "Yellowstone together",
      place_name: "Yellowstone National Park",
      lat: 44.428, lng: -110.5885,
      status: "past", trip_type: "all_family", start_date: "2024-07-12", end_date: "2024-07-18",
      target_year: 2024, summary: "Geysers at sunrise, bison on the road, and the boys naming every hot spring.",
      highlights: "Old Faithful at dawn. A picnic at Hayden Valley.",
      values: ["positive", "healthy", "encouragement", "sharing"],
      created_by: sean.id,
    },
    {
      title: "Puerto Rico week",
      place_name: "San Juan, Puerto Rico",
      lat: 18.4655, lng: -66.1057,
      status: "past", trip_type: "all_family", start_date: "2023-03-18", end_date: "2023-03-25",
      target_year: 2023, summary: "Old San Juan streets, El Yunque rain, and a lot of laughter.",
      highlights: "The fort at sunset. Noah's first snorkel.",
      values: ["love", "sharing", "positive"],
      created_by: tiffany.id,
    },
    {
      title: "Japan in cherry blossom season",
      place_name: "Kyoto, Japan",
      lat: 35.0116, lng: 135.7681,
      status: "upcoming", trip_type: "all_family", start_date: "2027-03-28", end_date: "2027-04-08",
      target_season: "Spring", target_year: 2027,
      summary: "Temples, trains, and a family rule: try every snack that looks interesting.",
      values: ["encouragement", "passionate", "sharing"],
      created_by: sean.id,
    },
    {
      title: "Iceland ring road",
      place_name: "Reykjavik, Iceland",
      lat: 64.1466, lng: -21.9426,
      status: "idea", trip_type: "all_family", target_season: "Summer", target_year: 2028,
      summary: "Waterfalls, black sand, and a camper van if the boys still think that's funny.",
      values: ["healthy", "positive", "love"],
      created_by: luca.id,
    },
    {
      title: "New Zealand South Island",
      place_name: "Queenstown, New Zealand",
      lat: -45.0312, lng: 168.6626,
      status: "idea", trip_type: "all_family", target_season: "Winter", target_year: 2028,
      summary: "Lakes, hikes, and a long way from home on purpose.",
      values: ["encouragement", "healthy"],
      created_by: ezra.id,
    },
    {
      title: "Honeymoon by Lake Geneva",
      place_name: "Montreux, Switzerland",
      lat: 46.4312, lng: 6.9107,
      status: "past", trip_type: "couple", start_date: "2014-06-12", end_date: "2014-06-22",
      target_year: 2014, summary: "Sean and Tiffany, a lake, and the start of the family story.",
      highlights: "Chillon at dusk. A slow boat across the lake.",
      values: ["love", "passionate"],
      created_by: sean.id,
    },
    {
      title: "Switzerland again",
      place_name: "Lake Geneva, Switzerland",
      lat: 46.2044, lng: 6.1432,
      status: "idea", trip_type: "couple", target_season: "Fall", target_year: 2027,
      summary: "A couple getaway back to the lake, just the two of them.",
      values: ["love", "healthy"],
      created_by: tiffany.id,
    },
    {
      title: "Holiday weekend with cousins",
      place_name: "Chicago, Illinois",
      lat: 41.8781, lng: -87.6298,
      status: "upcoming", trip_type: "weekend_holiday", start_date: "2026-12-26", end_date: "2026-12-28",
      target_year: 2026, summary: "A short holiday visit: sports, cousins, and too many cookies.",
      values: ["sharing", "positive"],
      created_by: tiffany.id,
    },
  ];
  const saved = trips.map((t) => insertSync("trips", t));
  insertSync("memories", { trip_id: saved[0].id, member_id: noah.id, body: "The bison walked right past our car and Ezra whispered the whole time." });
  insertSync("memories", { trip_id: saved[0].id, member_id: tiffany.id, body: "Sunrise coffee while the sky turned pink over the lake." });
  insertSync("memories", { trip_id: saved[1].id, member_id: sean.id, body: "Luca learned to say buenas dias to every shopkeeper." });
  insertSync("memories", { trip_id: saved[5].id, member_id: tiffany.id, body: "The lake was still, and we promised we would keep going on adventures." });
  insertSync("days", { trip_id: saved[0].id, day_number: 1, title: "Arrive and settle in", notes: "Drive in, picnic, first look at the lake." });
  insertSync("days", { trip_id: saved[0].id, day_number: 2, title: "Geyser morning", notes: "Old Faithful at dawn, then Hayden Valley." });
  insertSync("days", { trip_id: saved[2].id, day_number: 1, title: "Arrive in Tokyo", notes: "Train to the hotel. Easy dinner. Early night." });
  insertSync("days", { trip_id: saved[2].id, day_number: 2, title: "Kyoto temples", notes: "Fushimi Inari in the morning, then a slow walk through Gion." });
  memory.votes.push({ trip_id: saved[3].id, member_id: sean.id, created_at: new Date().toISOString() });
  memory.votes.push({ trip_id: saved[3].id, member_id: noah.id, created_at: new Date().toISOString() });
  memory.votes.push({ trip_id: saved[3].id, member_id: luca.id, created_at: new Date().toISOString() });
  memory.votes.push({ trip_id: saved[4].id, member_id: tiffany.id, created_at: new Date().toISOString() });
  insertSync("comments", { trip_id: saved[3].id, member_id: ezra.id, body: "Can we see puffins?" });
  insertSync("links", { trip_id: saved[0].id, member_id: sean.id, kind: "photos", url: "https://photos.google.com/", title: "Yellowstone album" });
  const oldFaithful = insertSync("places", { trip_id: saved[0].id, name: "Old Faithful", lat: 44.4605, lng: -110.8281, note: "Geyser at dawn.", source: "trip", visit_status: "favorite", sort_order: 1, created_by: sean.id });
  const prismatic = insertSync("places", { trip_id: saved[0].id, name: "Grand Prismatic Spring", lat: 44.525, lng: -110.838, note: "The rainbow spring.", source: "trip", visit_status: "visited", pin_color: "#e53935", sort_order: 2, created_by: sean.id });
  insertSync("places", { trip_id: saved[0].id, name: "Hayden Valley", lat: 44.650, lng: -110.455, note: "Bison on the road.", source: "trip", visit_status: "visited", sort_order: 3, created_by: sean.id });
  insertSync("placeMedia", { trip_id: saved[0].id, place_id: oldFaithful.id, member_id: sean.id, album_url: "https://photos.google.com/share/preview-sample", album_item: 1, is_video: false, caption: "Sample geyser photo", sort_order: 1, preview_label: "Sample geyser" });
  insertSync("placeMedia", { trip_id: saved[0].id, place_id: oldFaithful.id, member_id: sean.id, album_url: "https://photos.google.com/share/preview-sample", album_item: 2, is_video: false, caption: "Sample boardwalk photo", sort_order: 2, preview_label: "Sample boardwalk" });
  insertSync("placeMedia", { trip_id: saved[0].id, place_id: oldFaithful.id, member_id: sean.id, album_url: "https://photos.google.com/share/preview-sample", album_item: 3, is_video: true, caption: "Sample geyser video", sort_order: 3, preview_label: "Sample video" });
  insertSync("placeMedia", { trip_id: saved[0].id, place_id: prismatic.id, member_id: tiffany.id, album_url: "https://photos.google.com/share/preview-sample", album_item: 4, is_video: false, caption: "Sample spring photo", sort_order: 1, preview_label: "Sample spring" });
  insertSync("places", { trip_id: saved[2].id, name: "Tokyo", lat: 35.6762, lng: 139.6503, note: "Arrive and ride the train.", source: "trip", visit_status: "planned", sort_order: 1, created_by: sean.id });
  insertSync("places", { trip_id: saved[2].id, name: "Kyoto temples", lat: 35.0116, lng: 135.7681, note: "Fushimi Inari in the morning.", source: "trip", visit_status: "planned", sort_order: 2, created_by: sean.id });
  insertSync("places", { trip_id: saved[5].id, name: "Montreux", lat: 46.4312, lng: 6.9107, note: "Lake Geneva.", source: "trip", visit_status: "favorite", sort_order: 1, created_by: sean.id });
  return saved;
}

function createMemoryState() {
  const members = [
    { id: 1, slug: "sean", display_name: "Sean", role: "admin", password_hash: null },
    { id: 2, slug: "tiffany", display_name: "Tiffany", role: "admin", password_hash: null },
    { id: 3, slug: "noah", display_name: "Noah", role: "member", password_hash: null },
    { id: 4, slug: "luca", display_name: "Luca", role: "member", password_hash: null },
    { id: 5, slug: "ezra", display_name: "Ezra", role: "member", password_hash: null },
  ];
  return {
    members, sessions: [], trips: [], places: [], memories: [], days: [],
    photos: [], links: [], placeMedia: [], votes: [], comments: [], files: new Map(),
    ids: { members: 5, sessions: 0, trips: 0, places: 0, memories: 0, days: 0, photos: 0, links: 0, placeMedia: 0, comments: 0 },
  };
}

function insertSync(kind, row) {
  memory.ids[kind] += 1;
  const saved = { id: memory.ids[kind], created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...row };
  memory[kind === "days" ? "days" : kind].push(saved);
  return saved;
}

function supabaseConfig() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) {
    const err = new Error("SUPABASE_URL and SUPABASE_SERVICE_KEY must be set.");
    err.status = 500;
    throw err;
  }
  return { url, key };
}

// PostgREST on this project returns at most 1,000 rows per request.
const REST_PAGE_SIZE = 1000;

async function sbPages(path) {
  const rows = [];
  for (let from = 0; ; from += REST_PAGE_SIZE) {
    const to = from + REST_PAGE_SIZE - 1;
    let page;
    try {
      page = await sb(path, {
        headers: {
          Range: `${from}-${to}`,
          "Range-Unit": "items",
        },
      });
    } catch (err) {
      if (err.status === 416) break;
      throw err;
    }
    const batch = Array.isArray(page) ? page : [];
    rows.push(...batch);
    if (batch.length < REST_PAGE_SIZE) break;
  }
  return rows;
}

async function sbOptionalPages(path, fallback) {
  try {
    return await sbPages(path);
  } catch (err) {
    if (isMissingRelationError(err)) return fallback;
    throw err;
  }
}

async function sb(path, { method = "GET", body, prefer, headers: extra } = {}) {
  const { url, key } = supabaseConfig();
  const headers = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
    Prefer: prefer || (method === "GET" ? "" : "return=representation"),
    ...extra,
  };
  const r = await fetch(`${url}/rest/v1/${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  if (!r.ok) {
    const err = new Error(`Supabase ${method} ${path}: ${r.status} ${text}`);
    err.status = r.status;
    throw err;
  }
  return text ? JSON.parse(text) : null;
}

async function storageUpload(path, bytes, contentType) {
  const { url, key } = supabaseConfig();
  const r = await fetch(`${url}/storage/v1/object/${PHOTO_BUCKET}/${path}`, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": contentType || "application/octet-stream",
      "x-upsert": "true",
    },
    body: bytes,
  });
  if (!r.ok) {
    const text = await r.text();
    throw Object.assign(new Error(`Photo upload failed: ${r.status} ${text}`), { status: 500 });
  }
}

async function storageDownload(path) {
  const { url, key } = supabaseConfig();
  const r = await fetch(`${url}/storage/v1/object/${PHOTO_BUCKET}/${path}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  if (!r.ok) throw Object.assign(new Error("Photo not found."), { status: 404 });
  const buf = Buffer.from(await r.arrayBuffer());
  return { bytes: buf, contentType: r.headers.get("content-type") || "image/jpeg" };
}

async function storageDelete(path) {
  const { url, key } = supabaseConfig();
  await fetch(`${url}/storage/v1/object/${PHOTO_BUCKET}/${path}`, {
    method: "DELETE",
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
}

export const store = {
  async members() {
    if (useMemoryStore()) return memory.members.map(clone);
    return sb("adventures_members?select=*&order=id");
  },
  async memberBySlug(slug) {
    if (useMemoryStore()) return clone(memory.members.find((m) => m.slug === slug) || null);
    const rows = await sb(`adventures_members?slug=eq.${encodeURIComponent(slug)}&select=*`);
    return rows[0] || null;
  },
  async memberById(id) {
    if (useMemoryStore()) return clone(memory.members.find((m) => Number(m.id) === Number(id)) || null);
    const rows = await sb(`adventures_members?id=eq.${Number(id)}&select=*`);
    return rows[0] || null;
  },
  async setPassword(id, password_hash) {
    const patch = { password_hash, password_set_at: new Date().toISOString(), updated_at: new Date().toISOString() };
    if (useMemoryStore()) {
      const row = memory.members.find((m) => Number(m.id) === Number(id));
      if (!row) return null;
      Object.assign(row, patch);
      return clone(row);
    }
    const rows = await sb(`adventures_members?id=eq.${Number(id)}`, { method: "PATCH", body: patch });
    return rows[0] || null;
  },
  async createSession(member_id, token_hash, expires_at) {
    if (useMemoryStore()) return insertSync("sessions", { member_id, token_hash, expires_at });
    const rows = await sb("adventures_sessions", { method: "POST", body: { member_id, token_hash, expires_at } });
    return rows[0];
  },
  async sessionByHash(token_hash) {
    if (useMemoryStore()) {
      const row = memory.sessions.find((s) => s.token_hash === token_hash);
      if (!row) return null;
      if (new Date(row.expires_at) < new Date()) return null;
      return clone(row);
    }
    const rows = await sb(`adventures_sessions?token_hash=eq.${token_hash}&select=*`);
    const row = rows[0];
    if (!row) return null;
    if (new Date(row.expires_at) < new Date()) return null;
    return row;
  },
  async deleteSession(token_hash) {
    if (useMemoryStore()) {
      memory.sessions = memory.sessions.filter((s) => s.token_hash !== token_hash);
      return;
    }
    await sb(`adventures_sessions?token_hash=eq.${token_hash}`, { method: "DELETE", prefer: "return=minimal" });
  },
  async listTrips() {
    if (useMemoryStore()) return memory.trips.map(clone).sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
    return sb("adventures_trips?select=*&order=updated_at.desc");
  },
  async tripById(id) {
    if (useMemoryStore()) return clone(memory.trips.find((t) => Number(t.id) === Number(id)) || null);
    const rows = await sb(`adventures_trips?id=eq.${Number(id)}&select=*`);
    return rows[0] || null;
  },
  async insertTrip(row) {
    if (useMemoryStore()) return insertSync("trips", row);
    const rows = await sb("adventures_trips", { method: "POST", body: row });
    return rows[0];
  },
  async updateTrip(id, patch) {
    if (useMemoryStore()) {
      const row = memory.trips.find((t) => Number(t.id) === Number(id));
      if (!row) return null;
      Object.assign(row, patch);
      return clone(row);
    }
    const rows = await sb(`adventures_trips?id=eq.${Number(id)}`, { method: "PATCH", body: patch });
    return rows[0] || null;
  },
  async deleteTrip(id) {
    if (useMemoryStore()) {
      const tid = Number(id);
      memory.trips = memory.trips.filter((t) => Number(t.id) !== tid);
      memory.places = memory.places.filter((t) => Number(t.trip_id) !== tid);
      memory.memories = memory.memories.filter((t) => Number(t.trip_id) !== tid);
      memory.days = memory.days.filter((t) => Number(t.trip_id) !== tid);
      memory.photos = memory.photos.filter((t) => Number(t.trip_id) !== tid);
      memory.links = memory.links.filter((t) => Number(t.trip_id) !== tid);
      memory.placeMedia = memory.placeMedia.filter((t) => Number(t.trip_id) !== tid);
      memory.votes = memory.votes.filter((t) => Number(t.trip_id) !== tid);
      memory.comments = memory.comments.filter((t) => Number(t.trip_id) !== tid);
      return;
    }
    await sb(`adventures_trips?id=eq.${Number(id)}`, { method: "DELETE", prefer: "return=minimal" });
  },
  async related() {
    if (useMemoryStore()) {
      return {
        places: memory.places.map(clone),
        memories: memory.memories.map(clone),
        days: memory.days.map(clone),
        photos: memory.photos.map(clone),
        links: memory.links.map(clone),
        placeMedia: memory.placeMedia.map(clone),
        votes: memory.votes.map(clone),
        comments: memory.comments.map(clone),
      };
    }
    const [places, memories, days, photos, links, votes, comments, placeMedia] = await Promise.all([
      sbPages("adventures_places?select=*&order=id"),
      sbPages("adventures_memories?select=*&order=created_at"),
      sbPages("adventures_itinerary_days?select=*&order=day_number"),
      sbPages("adventures_photos?select=*&order=created_at"),
      sbPages("adventures_links?select=*&order=id"),
      sbPages("adventures_votes?select=*"),
      sbPages("adventures_comments?select=*&order=created_at"),
      sbOptionalPages("adventures_place_media?select=*&order=id", []),
    ]);
    return { places, memories, days, photos, links, votes, comments, placeMedia };
  },
  async insertPlace(row) {
    if (useMemoryStore()) return insertSync("places", { visit_status: "visited", ...row });
    try {
      const rows = await sb("adventures_places", { method: "POST", body: row });
      return rows[0];
    } catch (err) {
      if (!isMissingColumnError(err)) throw err;
      const rows = await sb("adventures_places", { method: "POST", body: stripOptionalPlaceFields(row) });
      return rows[0];
    }
  },
  async placeById(id) {
    if (useMemoryStore()) return clone(memory.places.find((p) => Number(p.id) === Number(id)) || null);
    const rows = await sb(`adventures_places?id=eq.${Number(id)}&select=*`);
    return rows[0] || null;
  },
  async updatePlace(id, patch) {
    if (useMemoryStore()) {
      const row = memory.places.find((p) => Number(p.id) === Number(id));
      if (!row) return null;
      Object.assign(row, patch);
      return clone(row);
    }
    try {
      const rows = await sb(`adventures_places?id=eq.${Number(id)}`, { method: "PATCH", body: patch });
      return rows[0] || null;
    } catch (err) {
      if (!isMissingColumnError(err)) throw err;
      const fallback = stripOptionalPlaceFields(patch);
      if (!Object.keys(fallback).length) return this.placeById(id);
      const rows = await sb(`adventures_places?id=eq.${Number(id)}`, { method: "PATCH", body: fallback });
      return rows[0] || null;
    }
  },
  async deletePlace(id) {
    if (useMemoryStore()) {
      memory.places = memory.places.filter((p) => Number(p.id) !== Number(id));
      memory.placeMedia = memory.placeMedia.filter((m) => Number(m.place_id) !== Number(id));
      return;
    }
    await sb(`adventures_places?id=eq.${Number(id)}`, { method: "DELETE", prefer: "return=minimal" });
  },
  async insertPlaceMedia(row) {
    if (useMemoryStore()) return insertSync("placeMedia", row);
    const rows = await sb("adventures_place_media", { method: "POST", body: row });
    return rows[0];
  },
  async placeMediaById(id) {
    if (useMemoryStore()) return clone(memory.placeMedia.find((m) => Number(m.id) === Number(id)) || null);
    try {
      const rows = await sb(`adventures_place_media?id=eq.${Number(id)}&select=*`);
      return rows[0] || null;
    } catch (err) {
      if (isMissingRelationError(err)) return null;
      throw err;
    }
  },
  async deletePlaceMedia(id) {
    if (useMemoryStore()) {
      memory.placeMedia = memory.placeMedia.filter((m) => Number(m.id) !== Number(id));
      return;
    }
    await sb(`adventures_place_media?id=eq.${Number(id)}`, { method: "DELETE", prefer: "return=minimal" });
  },
  async insertMemory(row) {
    if (useMemoryStore()) return insertSync("memories", row);
    const rows = await sb("adventures_memories", { method: "POST", body: row });
    return rows[0];
  },
  async memoryById(id) {
    if (useMemoryStore()) return clone(memory.memories.find((m) => Number(m.id) === Number(id)) || null);
    const rows = await sb(`adventures_memories?id=eq.${Number(id)}&select=*`);
    return rows[0] || null;
  },
  async updateMemory(id, patch) {
    if (useMemoryStore()) {
      const row = memory.memories.find((m) => Number(m.id) === Number(id));
      if (!row) return null;
      Object.assign(row, patch, { updated_at: new Date().toISOString() });
      return clone(row);
    }
    const rows = await sb(`adventures_memories?id=eq.${Number(id)}`, { method: "PATCH", body: { ...patch, updated_at: new Date().toISOString() } });
    return rows[0] || null;
  },
  async deleteMemory(id) {
    if (useMemoryStore()) {
      memory.memories = memory.memories.filter((m) => Number(m.id) !== Number(id));
      return;
    }
    await sb(`adventures_memories?id=eq.${Number(id)}`, { method: "DELETE", prefer: "return=minimal" });
  },
  async upsertDay(row) {
    if (useMemoryStore()) {
      const existing = memory.days.find((d) => Number(d.trip_id) === Number(row.trip_id) && Number(d.day_number) === Number(row.day_number));
      if (existing) {
        Object.assign(existing, row, { updated_at: new Date().toISOString() });
        return clone(existing);
      }
      return insertSync("days", row);
    }
    const rows = await sb("adventures_itinerary_days?on_conflict=trip_id,day_number", {
      method: "POST",
      body: row,
      prefer: "resolution=merge-duplicates,return=representation",
    });
    return rows[0];
  },
  async dayById(id) {
    if (useMemoryStore()) return clone(memory.days.find((d) => Number(d.id) === Number(id)) || null);
    const rows = await sb(`adventures_itinerary_days?id=eq.${Number(id)}&select=*`);
    return rows[0] || null;
  },
  async deleteDay(id) {
    if (useMemoryStore()) {
      memory.days = memory.days.filter((d) => Number(d.id) !== Number(id));
      return;
    }
    await sb(`adventures_itinerary_days?id=eq.${Number(id)}`, { method: "DELETE", prefer: "return=minimal" });
  },
  async insertLink(row) {
    if (useMemoryStore()) return insertSync("links", row);
    const rows = await sb("adventures_links", { method: "POST", body: row });
    return rows[0];
  },
  async linkById(id) {
    if (useMemoryStore()) return clone(memory.links.find((l) => Number(l.id) === Number(id)) || null);
    const rows = await sb(`adventures_links?id=eq.${Number(id)}&select=*`);
    return rows[0] || null;
  },
  async deleteLink(id) {
    if (useMemoryStore()) {
      memory.links = memory.links.filter((l) => Number(l.id) !== Number(id));
      return;
    }
    await sb(`adventures_links?id=eq.${Number(id)}`, { method: "DELETE", prefer: "return=minimal" });
  },
  async toggleVote(trip_id, member_id) {
    if (useMemoryStore()) {
      const i = memory.votes.findIndex((v) => Number(v.trip_id) === Number(trip_id) && Number(v.member_id) === Number(member_id));
      if (i >= 0) { memory.votes.splice(i, 1); return { voted: false }; }
      memory.votes.push({ trip_id: Number(trip_id), member_id: Number(member_id), created_at: new Date().toISOString() });
      return { voted: true };
    }
    const existing = await sb(`adventures_votes?trip_id=eq.${Number(trip_id)}&member_id=eq.${Number(member_id)}&select=*`);
    if (existing.length) {
      await sb(`adventures_votes?trip_id=eq.${Number(trip_id)}&member_id=eq.${Number(member_id)}`, { method: "DELETE", prefer: "return=minimal" });
      return { voted: false };
    }
    await sb("adventures_votes", { method: "POST", body: { trip_id: Number(trip_id), member_id: Number(member_id) } });
    return { voted: true };
  },
  async insertComment(row) {
    if (useMemoryStore()) return insertSync("comments", row);
    const rows = await sb("adventures_comments", { method: "POST", body: row });
    return rows[0];
  },
  async commentById(id) {
    if (useMemoryStore()) return clone(memory.comments.find((c) => Number(c.id) === Number(id)) || null);
    const rows = await sb(`adventures_comments?id=eq.${Number(id)}&select=*`);
    return rows[0] || null;
  },
  async deleteComment(id) {
    if (useMemoryStore()) {
      memory.comments = memory.comments.filter((c) => Number(c.id) !== Number(id));
      return;
    }
    await sb(`adventures_comments?id=eq.${Number(id)}`, { method: "DELETE", prefer: "return=minimal" });
  },
  async insertPhoto(row) {
    if (useMemoryStore()) return insertSync("photos", row);
    const rows = await sb("adventures_photos", { method: "POST", body: row });
    return rows[0];
  },
  async photoById(id) {
    if (useMemoryStore()) return clone(memory.photos.find((p) => Number(p.id) === Number(id)) || null);
    const rows = await sb(`adventures_photos?id=eq.${Number(id)}&select=*`);
    return rows[0] || null;
  },
  async deletePhoto(id) {
    const photo = await this.photoById(id);
    if (!photo) return null;
    if (useMemoryStore()) {
      memory.photos = memory.photos.filter((p) => Number(p.id) !== Number(id));
      memory.files.delete(photo.storage_path);
      return photo;
    }
    await storageDelete(photo.storage_path);
    await sb(`adventures_photos?id=eq.${Number(id)}`, { method: "DELETE", prefer: "return=minimal" });
    return photo;
  },
  async savePhotoBytes(path, bytes, contentType) {
    if (useMemoryStore()) {
      memory.files.set(path, { bytes: Buffer.from(bytes), contentType });
      return;
    }
    await storageUpload(path, bytes, contentType);
  },
  async readPhotoBytes(path) {
    if (useMemoryStore()) {
      const file = memory.files.get(path);
      if (!file) throw Object.assign(new Error("Photo not found."), { status: 404 });
      return file;
    }
    return storageDownload(path);
  },
};

function clone(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}
