// Local preview server for /adventures. Uses an in-memory store and demo trips.
// Passwords for every family member: preview-pass
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { hashPassword } from "../lib/adventures.js";
import { seedMemoryDemo, store } from "../lib/adventures-store.js";
import { handleAuth } from "../lib/adventures-auth.js";
import adventures from "../api/adventures.js";
import photo from "../api/adventures-photo.js";
import placeMedia from "../api/adventures-place-media.js";
import importHandler from "../api/adventures-import.js";

process.env.ADVENTURES_MEMORY = "1";
process.env.ADVENTURES_BOOTSTRAP_SECRET = process.env.ADVENTURES_BOOTSTRAP_SECRET || "preview-bootstrap";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const PORT = Number(process.env.PORT || 4173);

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml",
  ".woff2": "font/woff2",
};

seedMemoryDemo();
const hash = await hashPassword("preview-pass");
for (const member of await store.members()) await store.setPassword(member.id, hash);
await seedPreviewSouthFloridaSample();
await attachPreviewPracticePhotos();

async function seedPreviewSouthFloridaSample() {
  const existing = (await store.listTrips()).find((trip) => trip.title === "South Florida");
  if (existing) return existing;
  const sean = await store.memberBySlug("sean");
  const tiffany = await store.memberBySlug("tiffany");
  const trip = await store.insertTrip({
    title: "South Florida",
    place_name: "Miami & the Everglades, FL",
    lat: 25.7907, lng: -80.13,
    status: "past", trip_type: "all_family",
    start_date: "2026-11-20", end_date: "2026-11-25", target_year: 2026,
    summary: "A sample Thanksgiving week: beach mornings, a boat day, and an airboat ride through the Everglades.",
    values: ["positive", "encouragement", "sharing"],
    itinerary_doc_url: "https://docs.google.com/document/d/sample-south-florida-itinerary",
    created_by: sean.id,
  });
  const stops = [
    { name: "Sample beach resort, Aventura", lat: 25.9614, lng: -80.1404, note: "Pool day and a slow sunset.", media: [
      { caption: "Sample resort pool", preview_label: "Sample pool", is_video: false },
      { caption: "Sample sunset clip", preview_label: "Sample sunset", is_video: true },
      { caption: "Sample lobby photo", preview_label: "Sample lobby", is_video: false },
      { caption: "Sample dinner photo", preview_label: "Sample dinner", is_video: false },
      { caption: "Sample night photo", preview_label: "Sample night", is_video: false },
      { caption: "Sample morning clip", preview_label: "Sample morning", is_video: true },
    ] },
    { name: "Sample oceanfront hotel, Miami Beach", lat: 25.8178, lng: -80.1228, note: "Walk the beach after breakfast.", media: [
      { caption: "Sample beach morning", preview_label: "Sample beach", is_video: false },
      { caption: "Sample boardwalk photo", preview_label: "Sample boardwalk", is_video: false },
    ] },
    { name: "Sample marina, Coconut Grove", lat: 25.7277, lng: -80.2361, note: "Boat trip from the marina.", media: [
      { caption: "Sample marina photo", preview_label: "Sample marina", is_video: false },
      { caption: "Sample boat video", preview_label: "Sample boat", is_video: true },
    ] },
    { name: "Sample island stop, Key Biscayne", lat: 25.6937, lng: -80.1628, note: "Lighthouse and a picnic.", media: [
      { caption: "Sample lighthouse photo", preview_label: "Sample lighthouse", is_video: false },
    ] },
    { name: "Sample airboat tour, Everglades", lat: 25.7615, lng: -80.502, note: "Airboat ride and wildlife.", media: [
      { caption: "Sample airboat photo", preview_label: "Sample airboat", is_video: false },
      { caption: "Sample airboat video", preview_label: "Sample airboat clip", is_video: true },
    ] },
    { name: "Sample tram loop, Shark Valley", lat: 25.7574, lng: -80.7658, note: "Full-moon tram and a quiet ride back.", media: [
      { caption: "Sample tram photo", preview_label: "Sample tram", is_video: false },
    ] },
  ];
  for (const [index, stop] of stops.entries()) {
    const place = await store.insertPlace({
      trip_id: trip.id, name: stop.name, lat: stop.lat, lng: stop.lng, note: stop.note,
      source: "trip", visit_status: "visited", sort_order: index + 1, created_by: sean.id,
    });
    for (const [mediaIndex, media] of stop.media.entries()) {
      await store.insertPlaceMedia({
        trip_id: trip.id, place_id: place.id, member_id: sean.id,
        album_url: "https://photos.google.com/share/preview-sample",
        album_item: mediaIndex + 1, is_video: media.is_video, caption: media.caption,
        sort_order: mediaIndex + 1, preview_label: media.preview_label,
      });
    }
  }
  await store.insertMemory({ trip_id: trip.id, member_id: tiffany.id, body: "The boys treated the alligator statue like a family landmark." });
  await store.upsertDay({ trip_id: trip.id, day_number: 1, title: "Arrive and settle in", notes: "Beach walk, easy dinner, early night." });
  await store.upsertDay({ trip_id: trip.id, day_number: 5, title: "Everglades day", notes: "Airboat, tram loop, and a slow ride back toward Miami." });
  await store.insertLink({ trip_id: trip.id, member_id: sean.id, kind: "drive", url: "https://www.google.com/maps", title: "Sample South Florida trip map" });
  await store.insertLink({ trip_id: trip.id, member_id: sean.id, kind: "photos", url: "https://photos.google.com/", title: "Sample Miami album" });
  const storage_path = `${trip.id}/preview-sample.png`;
  await store.savePhotoBytes(storage_path, previewSamplePng(), "image/png");
  await store.insertPhoto({
    trip_id: trip.id, member_id: sean.id, storage_path,
    caption: "Sample trip photo", content_type: "image/png",
  });
  return trip;
}

async function attachPreviewPracticePhotos() {
  const sean = await store.memberBySlug("sean");
  const tiffany = await store.memberBySlug("tiffany");
  const practices = [
    {
      photoPath: process.env.ADVENTURES_PREVIEW_MIAMI_PHOTO || "/tmp/adventures-private/miami-2026-postcard.jpg",
      caption: "South Florida, November 2026",
      trip: {
        title: "South Florida",
        place_name: "Miami & the Everglades, FL",
        lat: 25.7907, lng: -80.13,
        status: "past", trip_type: "all_family",
        start_date: "2026-11-20", end_date: "2026-11-25", target_year: 2026,
        summary: "Thanksgiving week in South Florida: Miami Beach, Dinner Key, Key Biscayne, and the Everglades.",
        values: ["sharing", "positive", "love"],
        created_by: sean.id,
      },
      places: [
        { name: "JW Marriott Turnberry Resort & Tidal Cove, Aventura", lat: 25.9614, lng: -80.1404 },
        { name: "Fontainebleau Miami Beach", lat: 25.8178, lng: -80.1228 },
        { name: "Dinner Key Marina, Coconut Grove", lat: 25.7277, lng: -80.2361 },
        { name: "Key Biscayne, FL", lat: 25.6937, lng: -80.1628 },
        { name: "Everglades Airboat Tours Miami", lat: 25.7615, lng: -80.502 },
        { name: "Everglades National Park — Shark Valley", lat: 25.7574, lng: -80.7658 },
        { name: "Biscayne National Park", lat: 25.49, lng: -80.21 },
      ],
      memory: "The boys climbed the alligator statue and made the whole stop feel like a postcard.",
      day: { day_number: 5, title: "Everglades day", notes: "Airboat, Shark Valley, and a slow ride back toward Miami." },
    },
    {
      photoPath: process.env.ADVENTURES_PREVIEW_WASHINGTON_PHOTO || "/tmp/adventures-private/washington-2026-postcard.jpg",
      caption: "Washington State, July 2026",
      trip: {
        title: "Washington State — Rainier & Olympic",
        place_name: "Mount Rainier & Olympic National Park, WA",
        lat: 46.8523, lng: -121.7603,
        status: "past", trip_type: "all_family",
        start_date: "2026-07-10", end_date: "2026-07-19", target_year: 2026,
        summary: "Rainier, Olympic beaches, and a family stop on the roots of a huge driftwood-beach tree.",
        values: ["healthy", "encouragement", "sharing"],
        created_by: sean.id,
      },
      places: [
        { name: "Mount Rainier National Park — Paradise & Longmire", lat: 46.7865, lng: -121.7353 },
        { name: "Ruby Beach & Lake Quinault, Olympic NP", lat: 47.7107, lng: -124.415 },
        { name: "Hoh Rain Forest (Hall of Mosses), Olympic NP", lat: 47.8609, lng: -123.9348 },
        { name: "Second Beach & Rialto Beach (Hole-in-the-Wall)", lat: 47.9212, lng: -124.6378 },
      ],
      memory: "Everyone found a seat on the roots, with driftwood in front and the tree behind us.",
      day: { day_number: 9, title: "Olympic coast", notes: "Beach stop, tree roots, and a last look at the Pacific." },
    },
  ];

  for (const practice of practices) {
    if (!existsSync(practice.photoPath)) continue;
    const trip = await store.insertTrip(practice.trip);
    for (const [index, place] of practice.places.entries()) {
      await store.insertPlace({
        trip_id: trip.id, ...place, note: null, source: "trip",
        visit_status: "visited", sort_order: index + 1, created_by: sean.id,
      });
    }
    await store.insertMemory({ trip_id: trip.id, member_id: tiffany.id, body: practice.memory });
    await store.upsertDay({ trip_id: trip.id, ...practice.day });
    const bytes = readFileSync(practice.photoPath);
    const storage_path = `${trip.id}/preview-practice.jpg`;
    await store.savePhotoBytes(storage_path, bytes, "image/jpeg");
    await store.insertPhoto({
      trip_id: trip.id, member_id: sean.id, storage_path,
      caption: practice.caption, content_type: "image/jpeg",
    });
  }
}

function previewSamplePng() {
  const generated = spawnSync("ffmpeg", [
    "-hide_banner", "-loglevel", "error",
    "-f", "lavfi", "-i", "color=c=0x8eb7c9:s=640x440",
    "-f", "lavfi", "-i", "color=c=0xd7c39a:s=640x180",
    "-filter_complex", "[0][1]overlay=0:260,drawbox=x=430:y=48:w=70:h=70:color=0xc9962b@0.9:t=fill",
    "-frames:v", "1", "-f", "image2pipe", "-vcodec", "png", "pipe:1",
  ]);
  if (generated.status === 0 && generated.stdout?.length) return generated.stdout;
  return Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
}

function mockRes(nodeRes) {
  return {
    statusCode: 200,
    headers: {},
    setHeader(k, v) { this.headers[k] = v; nodeRes.setHeader(k, v); },
    status(code) { this.statusCode = code; nodeRes.statusCode = code; return this; },
    send(body) {
      for (const [k, v] of Object.entries(this.headers)) nodeRes.setHeader(k, v);
      nodeRes.statusCode = this.statusCode;
      nodeRes.end(body);
    },
    end(body) {
      nodeRes.statusCode = this.statusCode;
      nodeRes.end(body);
    },
  };
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { return {}; }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (url.pathname.startsWith("/api/adventures")) {
    const body = req.method === "POST" ? await readBody(req) : {};
    const fakeReq = {
      method: req.method,
      headers: req.headers,
      body,
      query: Object.fromEntries(url.searchParams.entries()),
    };
    const fakeRes = mockRes(res);
    if (url.pathname === "/api/adventures-auth") return handleAuth(fakeReq, fakeRes);
    if (url.pathname === "/api/adventures-photo") return photo(fakeReq, fakeRes);
    if (url.pathname === "/api/adventures-place-media") return placeMedia(fakeReq, fakeRes);
    if (url.pathname === "/api/adventures-import") return importHandler(fakeReq, fakeRes);
    if (url.pathname === "/api/adventures") return adventures(fakeReq, fakeRes);
    res.statusCode = 404;
    return res.end("Not found");
  }

  let path = url.pathname === "/" ? "/index.html" : url.pathname;
  if (path === "/adventures" || path === "/adventures/") path = "/adventures/index.html";
  const file = normalize(join(root, path));
  if (!file.startsWith(root) || !existsSync(file) || !statSync(file).isFile()) {
    res.statusCode = 404;
    return res.end("Not found");
  }
  res.setHeader("Content-Type", TYPES[extname(file)] || "application/octet-stream");
  if (path.startsWith("/adventures")) res.setHeader("X-Robots-Tag", "noindex, nofollow");
  if (path === "/adventures/sw.js") {
    res.setHeader("Service-Worker-Allowed", "/adventures");
    res.setHeader("Cache-Control", "no-cache");
  }
  res.end(readFileSync(file));
});

server.listen(PORT, () => {
  console.log(`Adventures preview: http://127.0.0.1:${PORT}/adventures`);
  console.log("Family login password for this preview: preview-pass");
});
