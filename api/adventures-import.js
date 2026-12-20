// POST /api/adventures-import
//   { action: "preview", filename, content_base64 } -> { format, pins }
//   { action: "import", pins, status, trip_id? }    -> created or attached places
import {
  cleanPinColor, cleanStatus, cleanTripType, cleanVisitStatus, defaultVisitStatus,
  json, migrationMessage, readBody, soloWriteDenied, tripVisibleTo, visitStatusToTripStatus,
} from "../lib/adventures.js";
import { requireMember } from "../lib/adventures-auth.js";
import { parseImportFile } from "../lib/adventures-import.js";
import { store } from "../lib/adventures-store.js";

export const config = { api: { bodyParser: { sizeLimit: "4.5mb" } } };

export default async function handler(req, res) {
  try {
    const { member } = await requireMember(req);
    if (req.method !== "POST") return json(res, 405, { error: "POST only" });
    const body = readBody(req);
    if (body.action === "preview" || !body.action) {
      const parsed = parseImportFile({ filename: body.filename, contentBase64: body.content_base64, text: body.text });
      return json(res, 200, parsed);
    }
    if (body.action === "import") return await importPins(res, member, body);
    return json(res, 400, { error: "Unknown action." });
  } catch (err) {
    return json(res, err.status || 500, { error: migrationMessage(err) });
  }
}

async function importPins(res, member, body) {
  const pins = Array.isArray(body.pins) ? body.pins : [];
  if (!pins.length) return json(res, 400, { error: "Choose at least one pin to import." });
  if (body.trip_id) {
    const trip = await store.tripById(body.trip_id);
    if (!tripVisibleTo(trip, member)) return json(res, 404, { error: "That adventure is not here." });
    const places = [];
    for (const pin of pins) {
      const lat = Number(pin.lat), lng = Number(pin.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const visit_status = cleanVisitStatus(pin.visit_status) || defaultVisitStatus(trip.status);
      places.push(await store.insertPlace({
        trip_id: trip.id, name: String(pin.name || trip.title).slice(0, 160),
        lat, lng, note: pin.note || null, source: "google-saved", created_by: member.id,
        visit_status, pin_color: cleanPinColor(pin.color || pin.pin_color),
        sort_order: places.length + 1,
      }));
    }
    if (trip.lat == null && places[0]) {
      await store.updateTrip(trip.id, {
        lat: places[0].lat, lng: places[0].lng,
        place_name: trip.place_name || places[0].name,
        updated_at: new Date().toISOString(),
      });
    }
    return json(res, 200, { attached: places.length, trip_id: trip.id, places });
  }
  const fallbackStatus = cleanStatus(body.status) || "idea";
  const trip_type = cleanTripType(body.trip_type) || "all_family";
  if (soloWriteDenied(member, trip_type)) return json(res, 403, { error: "Sean Only trips stay on Sean's account." });
  const trips = [];
  for (const pin of pins) {
    const lat = Number(pin.lat), lng = Number(pin.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const title = String(pin.name || "Saved place").slice(0, 160);
    const visit_status = cleanVisitStatus(pin.visit_status) || defaultVisitStatus(fallbackStatus);
    const status = pin.visit_status ? visitStatusToTripStatus(visit_status, fallbackStatus) : fallbackStatus;
    const trip = await store.insertTrip({
      title, place_name: title, lat, lng, status, trip_type,
      summary: pin.note || null, values: [], created_by: member.id,
      updated_at: new Date().toISOString(),
    });
    await store.insertPlace({
      trip_id: trip.id, name: title, lat, lng, note: pin.note || null,
      source: "google-saved", created_by: member.id,
      visit_status, pin_color: cleanPinColor(pin.color || pin.pin_color), sort_order: 1,
    });
    trips.push(trip);
  }
  return json(res, 200, { created: trips.length, trips });
}
