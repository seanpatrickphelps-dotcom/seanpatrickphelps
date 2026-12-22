// Shared helpers for the private Phelps family adventures scrapbook.
// Auth is name + password for five family members. No email addresses.
// Passwords are scrypt hashes. Session tokens are stored hashed.

import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCb);

export const FAMILY = [
  { slug: "sean", display_name: "Sean", role: "admin" },
  { slug: "tiffany", display_name: "Tiffany", role: "admin" },
  { slug: "noah", display_name: "Noah", role: "member" },
  { slug: "luca", display_name: "Luca", role: "member" },
  { slug: "ezra", display_name: "Ezra", role: "member" },
];

export const VALUES = [
  { key: "positive", letter: "P", label: "Positive & Playful" },
  { key: "healthy", letter: "H", label: "Healthy & Happy" },
  { key: "encouragement", letter: "E", label: "Encouragement & Experiences" },
  { key: "love", letter: "L", label: "Love & Leadership" },
  { key: "passionate", letter: "P", label: "Passionate & Philanthropic" },
  { key: "sharing", letter: "S", label: "Sharing & Silly" },
];

export const VALUE_KEYS = VALUES.map((v) => v.key);
export const STATUSES = ["past", "upcoming", "idea"];
export const TRIP_TYPES = ["all_family", "couple", "weekend_holiday", "dad_son", "mom_son", "sean_only"];
export const SEAN_ONLY_TRIP_TYPE = "sean_only";
export const VISIT_STATUSES = ["visited", "planned", "favorite"];
export const PLACE_OPTIONAL_COLUMNS = ["visit_status", "pin_color", "sort_order"];
export const LINK_KINDS = ["photos", "drive", "youtube", "doc", "other"];
export const COOKIE = "adventures_session";
export const SESSION_DAYS = 30;
export const PHOTO_BUCKET = "adventures-photos";
export const MAX_PHOTO_BYTES = 4.5 * 1024 * 1024;

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 32 };

export function json(res, status, body) {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.status(status).send(JSON.stringify(body));
}

export function readBody(req) {
  const body = req.body;
  if (!body) return {};
  if (typeof body === "string") {
    try { return JSON.parse(body); } catch { return {}; }
  }
  return body;
}

export function isAdmin(member) {
  return member && member.role === "admin";
}

export function normalizeName(name) {
  return String(name || "").trim().toLowerCase();
}

export function memberByName(name) {
  const slug = normalizeName(name);
  return FAMILY.find((m) => m.slug === slug || m.display_name.toLowerCase() === slug) || null;
}

export function envPasswordFor(slug) {
  const key = `ADVENTURES_PASSWORD_${String(slug || "").toUpperCase()}`;
  const value = process.env[key];
  return value && String(value).length ? String(value) : null;
}

export function publicMember(row) {
  if (!row) return null;
  return {
    id: row.id,
    slug: row.slug,
    display_name: row.display_name,
    role: row.role,
    has_password: !!row.password_hash,
  };
}

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await scrypt(String(password), salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export async function verifyPassword(password, stored) {
  if (!password || !stored || typeof stored !== "string") return false;
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const N = Number(parts[1]), r = Number(parts[2]), p = Number(parts[3]);
  const salt = Buffer.from(parts[4], "base64");
  const expected = Buffer.from(parts[5], "base64");
  if (!salt.length || !expected.length) return false;
  const actual = await scrypt(String(password), salt, expected.length, { N, r, p });
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

export function newSessionToken() {
  return randomBytes(32).toString("hex");
}

export function hashToken(token) {
  return createHash("sha256").update(String(token)).digest("hex");
}

export function parseCookies(header) {
  const out = {};
  String(header || "").split(";").forEach((part) => {
    const i = part.indexOf("=");
    if (i === -1) return;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  });
  return out;
}

export function readSessionToken(req) {
  const auth = req.headers?.authorization || req.headers?.Authorization || "";
  if (typeof auth === "string" && auth.startsWith("Bearer ")) return auth.slice(7).trim();
  const cookies = parseCookies(req.headers?.cookie);
  return cookies[COOKIE] || null;
}

export function cookieHeader(token, { clear = false, secure = false } = {}) {
  const parts = [
    `${COOKIE}=${clear ? "" : encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    clear ? "Max-Age=0" : `Max-Age=${SESSION_DAYS * 24 * 60 * 60}`,
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function wantsSecureCookie(req) {
  const proto = req.headers?.["x-forwarded-proto"] || "";
  return proto === "https" || process.env.VERCEL === "1";
}

export function cleanText(value, max = 4000) {
  if (value == null) return null;
  const text = String(value).trim();
  if (!text) return null;
  return text.slice(0, max);
}

export function cleanStatus(value) {
  const status = String(value || "").trim().toLowerCase();
  return STATUSES.includes(status) ? status : null;
}

export function cleanTripType(value) {
  const tripType = String(value || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (tripType === "solo" || tripType === "sean_only") return SEAN_ONLY_TRIP_TYPE;
  return TRIP_TYPES.includes(tripType) ? tripType : null;
}

export function canSeeSoloTrips(member) {
  return String(member?.slug || "").toLowerCase() === "sean";
}

export function isSoloTrip(trip) {
  return cleanTripType(trip?.trip_type) === SEAN_ONLY_TRIP_TYPE;
}

export function tripVisibleTo(trip, member) {
  if (!trip) return false;
  if (!isSoloTrip(trip)) return true;
  return canSeeSoloTrips(member);
}

export function visibleTrips(trips, member) {
  return (trips || []).filter((trip) => tripVisibleTo(trip, member));
}

export function soloWriteDenied(member, tripType, existingTrip = null) {
  const nextType = tripType === undefined ? cleanTripType(existingTrip?.trip_type) : cleanTripType(tripType);
  if (nextType !== SEAN_ONLY_TRIP_TYPE && !isSoloTrip(existingTrip)) return false;
  return !canSeeSoloTrips(member);
}

export function cleanVisitStatus(value) {
  const status = String(value || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (status === "want_to_go" || status === "want" || status === "idea" || status === "upcoming") return "planned";
  if (status === "been" || status === "past") return "visited";
  return VISIT_STATUSES.includes(status) ? status : null;
}

export function defaultVisitStatus(tripStatus) {
  return tripStatus === "past" ? "visited" : "planned";
}

export function visitStatusToTripStatus(visitStatus, fallback = "idea") {
  if (visitStatus === "planned") return fallback === "idea" ? "idea" : "upcoming";
  if (visitStatus === "visited" || visitStatus === "favorite") return "past";
  return cleanStatus(fallback) || "idea";
}

export function cleanPinColor(value) {
  const text = String(value || "").trim();
  if (!text) return null;
  const hex = text.startsWith("#") ? text.slice(1) : text;
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return null;
  return `#${hex.toLowerCase()}`;
}

export function cleanSortOrder(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > 10000) return null;
  return n;
}

export function isMissingColumnError(err) {
  const text = String(err?.message || err || "");
  return /visit_status|pin_color|sort_order|schema cache|Could not find the .* column|column .* does not exist/i.test(text);
}

export function isMissingRelationError(err, name = "adventures_place_media") {
  const text = String(err?.message || err || "");
  return text.includes(name) && /does not exist|Could not find the table|schema cache|relation/i.test(text);
}

export function stripOptionalPlaceFields(row) {
  const next = { ...row };
  for (const key of PLACE_OPTIONAL_COLUMNS) delete next[key];
  return next;
}

export function decoratePlace(place, trip, index = 0) {
  const inferred = defaultVisitStatus(trip?.status);
  return {
    ...place,
    visit_status: cleanVisitStatus(place?.visit_status) || inferred,
    pin_color: cleanPinColor(place?.pin_color),
    sort_order: cleanSortOrder(place?.sort_order) ?? index,
  };
}

export function publicPlaceMedia(row) {
  if (!row) return null;
  const id = row.id;
  return {
    id,
    trip_id: row.trip_id,
    place_id: row.place_id,
    is_video: !!row.is_video,
    caption: row.caption || null,
    sort_order: row.sort_order ?? null,
    thumb_url: `/api/adventures-place-media?id=${id}&size=thumb`,
    url: `/api/adventures-place-media?id=${id}&size=full`,
    video_url: row.is_video ? `/api/adventures-place-media?id=${id}&size=video` : null,
  };
}

export function placeMediaPatch(body) {
  const album_url = cleanUrl(body.album_url);
  if (!album_url) return { error: "Paste a Google Photos shared album link." };
  try {
    const host = new URL(album_url).hostname.replace(/^www\./, "").toLowerCase();
    if (host !== "photos.app.goo.gl" && host !== "photos.google.com") {
      return { error: "Use a Google Photos shared album link." };
    }
  } catch {
    return { error: "Use a Google Photos shared album link." };
  }
  const gphotos_id = body.gphotos_id ? String(body.gphotos_id).trim() : null;
  if (gphotos_id && !/^AF1Qip[A-Za-z0-9_-]{10,200}$/.test(gphotos_id)) {
    return { error: "That Google Photos item id is not valid." };
  }
  let album_item = null;
  if (body.album_item != null && body.album_item !== "") {
    album_item = Number(body.album_item);
    if (!Number.isInteger(album_item) || album_item < 1 || album_item > 20000) {
      return { error: "Album item number must be 1 or higher." };
    }
  }
  if (!gphotos_id && !album_item) return { error: "Add a Google Photos item id or album item number." };
  return {
    patch: {
      album_url,
      gphotos_id,
      album_item,
      is_video: body.is_video === true || body.is_video === "true" || body.is_video === 1 || body.is_video === "1",
      caption: cleanText(body.caption, 240),
      sort_order: cleanSortOrder(body.sort_order),
    },
  };
}

export function attachPlaceMedia(places, mediaRows, { previewLimit = 0 } = {}) {
  const byPlace = new Map();
  for (const row of mediaRows || []) {
    const key = Number(row.place_id);
    if (!byPlace.has(key)) byPlace.set(key, []);
    byPlace.get(key).push(row);
  }
  return (places || []).map((place) => {
    const rows = (byPlace.get(Number(place.id)) || []).slice().sort((a, b) => {
      const ao = Number.isFinite(Number(a.sort_order)) ? Number(a.sort_order) : 1e9;
      const bo = Number.isFinite(Number(b.sort_order)) ? Number(b.sort_order) : 1e9;
      if (ao !== bo) return ao - bo;
      return Number(a.id) - Number(b.id);
    });
    const media = rows.map(publicPlaceMedia);
    return {
      ...place,
      media_count: media.length,
      media: previewLimit > 0 ? media.slice(0, previewLimit) : media,
    };
  });
}

export function sortPlaces(places) {
  return [...(places || [])].sort((a, b) => {
    const ao = Number.isFinite(Number(a.sort_order)) ? Number(a.sort_order) : 1e9;
    const bo = Number.isFinite(Number(b.sort_order)) ? Number(b.sort_order) : 1e9;
    if (ao !== bo) return ao - bo;
    return Number(a.id) - Number(b.id);
  });
}

export function placePatch(body, { partial = false } = {}) {
  const patch = {};
  if (!partial || body.name !== undefined) {
    const name = cleanText(body.name, 160);
    if (!name) return { error: "Give this stop a name." };
    patch.name = name;
  }
  if (!partial || body.lat !== undefined) {
    const lat = cleanCoord(body.lat, -90, 90);
    if (lat == null) return { error: "Need a latitude and longitude." };
    patch.lat = lat;
  }
  if (!partial || body.lng !== undefined) {
    const lng = cleanCoord(body.lng, -180, 180);
    if (lng == null) return { error: "Need a latitude and longitude." };
    patch.lng = lng;
  }
  if (!partial || body.note !== undefined) patch.note = cleanText(body.note, 2000);
  if (!partial || body.source !== undefined) patch.source = cleanText(body.source, 40);
  if (!partial || body.visit_status !== undefined) {
    const visit_status = cleanVisitStatus(body.visit_status) || (partial ? null : "visited");
    if (!visit_status) return { error: "Stop status must be visited, planned, or favorite." };
    patch.visit_status = visit_status;
  }
  if (!partial || body.pin_color !== undefined) patch.pin_color = cleanPinColor(body.pin_color);
  if (!partial || body.sort_order !== undefined) patch.sort_order = cleanSortOrder(body.sort_order);
  if ((patch.lat == null) !== (patch.lng == null) && patch.lat !== undefined && patch.lng !== undefined) {
    return { error: "Latitude and longitude need to be set together." };
  }
  return { patch };
}

export function cleanValues(list) {
  const incoming = Array.isArray(list) ? list : String(list || "").split(",");
  const keys = [];
  for (const item of incoming) {
    const key = String(item || "").trim().toLowerCase();
    if (VALUE_KEYS.includes(key) && !keys.includes(key)) keys.push(key);
  }
  return keys;
}

export function cleanCoord(value, min, max) {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return n;
}

export function cleanDate(value) {
  if (!value) return null;
  const text = String(value).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  return text;
}

export function cleanYear(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1990 || n > 2100) return null;
  return n;
}

export function cleanUrl(value) {
  const text = cleanText(value, 2000);
  if (!text) return null;
  try {
    const url = new URL(text);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function inferLinkKind(url) {
  const host = (() => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } })();
  if (host.includes("photos.google.") || host === "photos.app.goo.gl") return "photos";
  if (host.includes("drive.google.") || host === "docs.google.com") return "drive";
  if (host.includes("youtube.") || host === "youtu.be") return "youtube";
  return "other";
}

export function tripYear(trip) {
  if (trip.start_date) return Number(String(trip.start_date).slice(0, 4));
  if (trip.target_year) return Number(trip.target_year);
  if (trip.end_date) return Number(String(trip.end_date).slice(0, 4));
  return null;
}

function tripIsoDate(value) {
  if (!value) return null;
  const text = String(value).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
}

function tripTargetYear(value) {
  if (value == null || value === "") return null;
  const year = Number(value);
  return Number.isInteger(year) ? year : null;
}

// Newest-first key: exact start/end dates, then year-only trips grouped with that year.
export function tripChronologicalKey(trip) {
  const date = tripIsoDate(trip?.start_date) || tripIsoDate(trip?.end_date);
  if (date) return date;
  const year = tripTargetYear(trip?.target_year);
  if (year != null) return `${String(year).padStart(4, "0")}-00-00`;
  return null;
}

function compareTripText(a, b) {
  const left = String(a || "");
  const right = String(b || "");
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

export function compareTripsChronologically(a, b) {
  const keyA = tripChronologicalKey(a);
  const keyB = tripChronologicalKey(b);
  if (!keyA && !keyB) return compareTripTieBreak(a, b);
  if (!keyA) return 1;
  if (!keyB) return -1;
  if (keyA !== keyB) return keyB.localeCompare(keyA);
  return compareTripTieBreak(a, b);
}

function compareTripTieBreak(a, b) {
  const endA = tripIsoDate(a?.end_date);
  const endB = tripIsoDate(b?.end_date);
  if (endA !== endB) {
    if (!endA) return 1;
    if (!endB) return -1;
    return endB.localeCompare(endA);
  }
  const titleCmp = compareTripText(a?.title, b?.title);
  if (titleCmp) return titleCmp;
  return Number(a?.id || 0) - Number(b?.id || 0);
}

export function sortTripsChronologically(trips) {
  return [...(trips || [])].sort(compareTripsChronologically);
}

const CREW_ADDRESS = {
  all_family: "All Family",
  couple: "Sean & Tiffany",
  weekend_holiday: "Weekend & Holiday",
  dad_son: "Dad & Son",
  mom_son: "Mom & Son",
  sean_only: "Sean Only",
};

export function storedTripAttendees(trip) {
  const raw = trip?.participants ?? trip?.attendees ?? trip?.travelers ?? trip?.who_went;
  if (raw == null || raw === "") return null;
  const list = Array.isArray(raw) ? raw : String(raw).split(/\s*(?:,|&|\/|\band\b)\s*/i);
  const names = [];
  for (const item of list) {
    const name = typeof item === "string"
      ? item.trim()
      : String(item?.display_name || item?.name || "").trim();
    if (name && !names.includes(name)) names.push(name);
  }
  return names.length ? names : null;
}

export function formatAttendeeNames(names) {
  const list = (names || []).map((name) => String(name || "").trim()).filter(Boolean);
  if (!list.length) return "";
  if (list.length === 1) return list[0];
  if (list.length === 2) return `${list[0]} & ${list[1]}`;
  return `${list.slice(0, -1).join(", ")} & ${list[list.length - 1]}`;
}

export function tripPostcardAddressee(trip) {
  const stored = storedTripAttendees(trip);
  if (stored) {
    return { source: "participants", names: stored, label: formatAttendeeNames(stored) };
  }
  const tripType = TRIP_TYPES.includes(trip?.trip_type) ? trip.trip_type : "all_family";
  return {
    source: "trip_type",
    names: [],
    trip_type: tripType,
    label: CREW_ADDRESS[tripType] || CREW_ADDRESS.all_family,
  };
}

export function tripCoverPhoto(photos) {
  const photo = (photos || [])[0];
  if (!photo) return null;
  return {
    id: photo.id,
    caption: photo.caption || null,
    url: photo.url || (photo.id != null ? `/api/adventures-photo?id=${photo.id}` : null),
  };
}

export function passwordProblem(password) {
  const text = String(password || "");
  if (text.length < 6) return "Use at least 6 characters.";
  if (text.length > 200) return "That password is too long.";
  return null;
}

export function canEditEntry(member, ownerId) {
  if (!member) return false;
  if (isAdmin(member)) return true;
  return Number(member.id) === Number(ownerId);
}

export function tripPatch(body, { partial = false } = {}) {
  const patch = {};
  if (!partial || body.title !== undefined) {
    const title = cleanText(body.title, 160);
    if (!title) return { error: "Give this adventure a title." };
    patch.title = title;
  }
  if (!partial || body.place_name !== undefined) patch.place_name = cleanText(body.place_name, 160);
  if (!partial || body.lat !== undefined) patch.lat = cleanCoord(body.lat, -90, 90);
  if (!partial || body.lng !== undefined) patch.lng = cleanCoord(body.lng, -180, 180);
  if (!partial || body.status !== undefined) {
    const status = cleanStatus(body.status) || (partial ? null : "idea");
    if (!status) return { error: "Status must be past, upcoming, or idea." };
    patch.status = status;
  }
  if (!partial || body.trip_type !== undefined) {
    if (body.trip_type != null && body.trip_type !== "" && !cleanTripType(body.trip_type)) {
      return { error: "Trip type must be all_family, couple, weekend_holiday, dad_son, mom_son, or sean_only." };
    }
    patch.trip_type = cleanTripType(body.trip_type) || "all_family";
  }
  if (!partial || body.start_date !== undefined) patch.start_date = cleanDate(body.start_date);
  if (!partial || body.end_date !== undefined) patch.end_date = cleanDate(body.end_date);
  if (!partial || body.target_season !== undefined) patch.target_season = cleanText(body.target_season, 40);
  if (!partial || body.target_year !== undefined) patch.target_year = cleanYear(body.target_year);
  if (!partial || body.summary !== undefined) patch.summary = cleanText(body.summary, 4000);
  if (!partial || body.highlights !== undefined) patch.highlights = cleanText(body.highlights, 4000);
  if (!partial || body.itinerary_doc_url !== undefined) {
    if (body.itinerary_doc_url) {
      const url = cleanUrl(body.itinerary_doc_url);
      if (!url) return { error: "The itinerary link must be an http(s) URL." };
      patch.itinerary_doc_url = url;
    } else patch.itinerary_doc_url = null;
  }
  if (!partial || body.values !== undefined) patch.values = cleanValues(body.values);
  if ((patch.lat == null) !== (patch.lng == null) && patch.lat !== undefined && patch.lng !== undefined) {
    return { error: "Latitude and longitude need to be set together." };
  }
  patch.updated_at = new Date().toISOString();
  return { patch };
}

export function migrationMessage(err) {
  const text = String(err?.message || err || "");
  if (/adventures_place_media/i.test(text)) {
    return "Pin photos need supabase/migrations/20261220_adventures_place_media.sql in the accountability project.";
  }
  if (/adventures_|schema cache|does not exist|Could not find the table/i.test(text)) {
    return "Adventures tables are missing. Run supabase/migrations/20261219_adventures.sql and supabase/migrations/20261219_adventures_place_status.sql in the accountability project.";
  }
  return text || "Something went wrong.";
}
