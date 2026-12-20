// GET  /api/adventures-place-media?id=&size=thumb|full|video
// Serves one pin photo or video after a family login. Originals stay in
// Google Photos. Preview mode returns placeholder art, never family files.
import {
  json, migrationMessage, tripVisibleTo,
} from "../lib/adventures.js";
import { requireMember } from "../lib/adventures-auth.js";
import { store, useMemoryStore } from "../lib/adventures-store.js";
import {
  fetchGooglePhotosBytes, findAlbumMedia, loadSharedAlbum,
} from "../lib/adventures-gphotos.js";

export default async function handler(req, res) {
  try {
    const { member } = await requireMember(req);
    if (req.method !== "GET") return json(res, 405, { error: "GET only" });
    return await servePlaceMedia(req, res, member);
  } catch (err) {
    if (err.status === 401) {
      res.statusCode = 401;
      res.setHeader("Cache-Control", "no-store");
      return res.end("Sign in first.");
    }
    return json(res, err.status || 500, { error: migrationMessage(err) });
  }
}

async function servePlaceMedia(req, res, member) {
  const media = await store.placeMediaById(req.query?.id);
  if (!media) {
    res.statusCode = 404;
    return res.end("Not found");
  }
  const trip = await store.tripById(media.trip_id);
  if (!tripVisibleTo(trip, member)) {
    res.statusCode = 404;
    return res.end("Not found");
  }
  const size = cleanSize(req.query?.size, media.is_video);
  if (useMemoryStore() || media.preview_label) {
    return sendPlaceholder(res, media, size);
  }
  const album = await loadSharedAlbum(media.album_url);
  const item = findAlbumMedia(album, media);
  if (!item) {
    res.statusCode = 404;
    return res.end("That album item is not available.");
  }
  const wantVideo = size === "video" && (media.is_video || item.is_video);
  const file = await fetchGooglePhotosBytes(item.baseUrl, wantVideo ? "video" : size === "full" ? "full" : media.is_video ? "poster" : size, {
    range: req.headers?.range || req.headers?.Range,
  });
  res.statusCode = file.status === 206 ? 206 : 200;
  res.setHeader("Content-Type", file.contentType);
  res.setHeader("Cache-Control", "private, max-age=300");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Accept-Ranges", file.acceptRanges || "bytes");
  if (file.contentRange) res.setHeader("Content-Range", file.contentRange);
  if (file.contentLength) res.setHeader("Content-Length", file.contentLength);
  return res.end(file.bytes);
}

function cleanSize(value, isVideo) {
  const size = String(value || "").trim().toLowerCase();
  if (size === "full" || size === "video" || size === "thumb") return size;
  return isVideo ? "thumb" : "thumb";
}

function sendPlaceholder(res, media, size) {
  const label = media.preview_label || (media.is_video ? "Sample video" : "Sample photo");
  const video = media.is_video && size === "video";
  if (video) {
    res.statusCode = 200;
    res.setHeader("Content-Type", "image/svg+xml");
    res.setHeader("Cache-Control", "private, max-age=60");
    return res.end(placeholderSvg(label, true));
  }
  res.statusCode = 200;
  res.setHeader("Content-Type", "image/svg+xml");
  res.setHeader("Cache-Control", "private, max-age=60");
  return res.end(placeholderSvg(label, !!media.is_video));
}

function placeholderSvg(label, video) {
  const safe = String(label).replace(/[<>&]/g, "");
  const play = video
    ? `<circle cx="160" cy="110" r="28" fill="rgba(23,33,31,.72)"/><polygon points="150,94 150,126 176,110" fill="#fffdf8"/>`
    : "";
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="640" height="440" viewBox="0 0 320 220" role="img" aria-label="${safe}">
  <rect width="320" height="220" fill="#d7c4a3"/>
  <rect x="18" y="18" width="284" height="184" rx="12" fill="#efe6d4" stroke="#fffdf8" stroke-width="8"/>
  <circle cx="92" cy="86" r="22" fill="#c9b48a"/>
  <path d="M40 170 L110 108 L156 146 L206 96 L280 170 Z" fill="#b08958"/>
  ${play}
  <text x="160" y="198" text-anchor="middle" font-family="Georgia, serif" font-size="16" fill="#3d3428">${safe}</text>
</svg>`;
}
