// GET  /api/adventures-photo?id=   -> private photo bytes (auth required)
// POST /api/adventures-photo       -> { action: upload|delete, ... }
import { randomBytes } from "node:crypto";
import {
  canEditEntry, cleanText, json, MAX_PHOTO_BYTES, migrationMessage, readBody, tripVisibleTo,
} from "../lib/adventures.js";
import { requireMember } from "../lib/adventures-auth.js";
import { store } from "../lib/adventures-store.js";

export const config = { api: { bodyParser: { sizeLimit: "4.5mb" } } };

const TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

export default async function handler(req, res) {
  try {
    const { member } = await requireMember(req);
    if (req.method === "GET") return await servePhoto(req, res, member);
    if (req.method === "POST") return await postPhoto(req, res, member);
    return json(res, 405, { error: "GET or POST only" });
  } catch (err) {
    if (err.status === 401) {
      res.statusCode = 401;
      res.setHeader("Cache-Control", "no-store");
      return res.end("Sign in first.");
    }
    return json(res, err.status || 500, { error: migrationMessage(err) });
  }
}

async function servePhoto(req, res, member) {
  const photo = await store.photoById(req.query?.id);
  if (!photo) {
    res.statusCode = 404;
    return res.end("Not found");
  }
  const trip = await store.tripById(photo.trip_id);
  if (!tripVisibleTo(trip, member)) {
    res.statusCode = 404;
    return res.end("Not found");
  }
  const file = await store.readPhotoBytes(photo.storage_path);
  res.statusCode = 200;
  res.setHeader("Content-Type", photo.content_type || file.contentType || "image/jpeg");
  res.setHeader("Cache-Control", "private, max-age=300");
  res.setHeader("X-Content-Type-Options", "nosniff");
  return res.end(file.bytes);
}

async function postPhoto(req, res, member) {
  const body = readBody(req);
  if (body.action === "delete") {
    const photo = await store.photoById(body.id);
    if (!photo) return json(res, 404, { error: "That photo is gone." });
    const photoTrip = await store.tripById(photo.trip_id);
    if (!tripVisibleTo(photoTrip, member)) return json(res, 404, { error: "That photo is gone." });
    if (!canEditEntry(member, photo.member_id)) return json(res, 403, { error: "You can delete your own photos." });
    await store.deletePhoto(photo.id);
    return json(res, 200, { ok: true });
  }
  const trip = await store.tripById(body.trip_id);
  if (!tripVisibleTo(trip, member)) return json(res, 404, { error: "That adventure is not here." });
  const contentType = TYPES[body.content_type] ? body.content_type : "image/jpeg";
  const raw = String(body.data_base64 || "").replace(/^data:[^;]+;base64,/, "");
  if (!raw) return json(res, 400, { error: "Choose a photo first." });
  const bytes = Buffer.from(raw, "base64");
  if (!bytes.length) return json(res, 400, { error: "That photo could not be read." });
  if (bytes.length > MAX_PHOTO_BYTES) return json(res, 400, { error: "Please use a photo under 4.5 MB." });
  const ext = TYPES[contentType] || "jpg";
  const storage_path = `${trip.id}/${Date.now()}-${randomBytes(6).toString("hex")}.${ext}`;
  await store.savePhotoBytes(storage_path, bytes, contentType);
  const photo = await store.insertPhoto({
    trip_id: trip.id, member_id: member.id, storage_path,
    caption: cleanText(body.caption, 240), content_type: contentType,
  });
  return json(res, 200, {
    photo: { ...photo, url: `/api/adventures-photo?id=${photo.id}`, storage_path: undefined },
  });
}
