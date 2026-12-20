import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  attachPlaceMedia, hashPassword, placeMediaPatch, publicPlaceMedia,
} from "../lib/adventures.js";
import {
  cleanGphotosId, findAlbumMedia, googlePhotosMediaUrl, isGooglePhotosAlbumUrl,
  parseBatchExecute, parseSharedAlbumHtml,
} from "../lib/adventures-gphotos.js";
import { resetMemoryStore, seedMemoryDemo, store } from "../lib/adventures-store.js";
import { loginWithPassword } from "../lib/adventures-auth.js";
import adventuresHandler from "../api/adventures.js";
import photoHandler from "../api/adventures-photo.js";
import placeMediaHandler from "../api/adventures-place-media.js";

process.env.ADVENTURES_MEMORY = "1";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const FAKE_ID = "AF1QipTESTPLACEHOLDER0001";
const FAKE_ID_2 = "AF1QipTESTPLACEHOLDER0002";
const FAKE_BASE = "https://lh3.googleusercontent.com/pw/TESTPLACEHOLDERBASE";

function mockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: "",
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    status(code) { this.statusCode = code; return this; },
    send(body) { this.body = body; return this; },
    end(body) { this.body = body; return this; },
  };
}

async function call(handler, { method = "GET", body, query, token } = {}) {
  const req = {
    method,
    body,
    query: query || {},
    headers: token ? { authorization: `Bearer ${token}` } : {},
  };
  const res = mockRes();
  await handler(req, res);
  const raw = res.body;
  let data = raw;
  if (typeof raw === "string" && (raw.startsWith("{") || raw.startsWith("["))) {
    try { data = JSON.parse(raw); } catch { data = raw; }
  }
  return { res, data };
}

async function loginAs(name) {
  const member = await store.memberBySlug(name.toLowerCase());
  await store.setPassword(member.id, await hashPassword("preview-pass"));
  return loginWithPassword(name, "preview-pass");
}

function sampleAlbumHtml() {
  const data = [
    ["album"],
    [
      [FAKE_ID, [FAKE_BASE, 1200, 800]],
      [FAKE_ID_2, [`${FAKE_BASE}2`, 800, 1200]],
    ],
    null,
  ];
  return `<html><script>AF_initDataCallback({key: 'ds:1', data:${JSON.stringify(data)}, sideChannel: {}})</script>
    <link rel="canonical" href="https://photos.google.com/share/TESTALBUMIDTESTALBUMIDTEST?key=TESTALBUMKEYTEST"></html>`;
}

test("shared album parser reads fake item ids and sized display urls", () => {
  assert.equal(isGooglePhotosAlbumUrl("https://photos.app.goo.gl/example"), true);
  assert.equal(isGooglePhotosAlbumUrl("https://example.com/album"), false);
  assert.equal(cleanGphotosId(FAKE_ID), FAKE_ID);
  assert.equal(cleanGphotosId("not-an-id"), null);
  const parsed = parseSharedAlbumHtml(sampleAlbumHtml(), "https://photos.google.com/share/TESTALBUMIDTESTALBUMIDTEST?key=TESTALBUMKEYTEST");
  assert.equal(parsed.items.length, 2);
  assert.equal(parsed.items[0].id, FAKE_ID);
  assert.equal(parsed.albumKey, "TESTALBUMKEYTEST");
  assert.equal(googlePhotosMediaUrl(parsed.items[0].baseUrl, "thumb"), `${FAKE_BASE}=w480-h480`);
  assert.equal(googlePhotosMediaUrl(parsed.items[0].baseUrl, "video"), `${FAKE_BASE}=m22`);
  assert.equal(findAlbumMedia(parsed, { gphotos_id: FAKE_ID_2 }).album_item, 2);
  assert.equal(findAlbumMedia(parsed, { album_item: 1 }).id, FAKE_ID);
});

test("batch execute parser reads a fake next page", () => {
  const inner = [null, [[FAKE_ID, [FAKE_BASE, 100, 100]]], "NEXT"];
  const rpc = `)]}'\n${JSON.stringify([["wrb.fr", "snAcKc", JSON.stringify(inner)]])}\n`;
  const parsed = parseBatchExecute(rpc);
  assert.equal(parsed.items[0].id, FAKE_ID);
  assert.equal(parsed.nextToken, "NEXT");
});

test("pin media patch accepts album references and public payloads hide them", () => {
  const bad = placeMediaPatch({ album_url: "https://example.com", gphotos_id: FAKE_ID });
  assert.equal(bad.error, "Use a Google Photos shared album link.");
  const ok = placeMediaPatch({
    album_url: "https://photos.app.goo.gl/example",
    gphotos_id: FAKE_ID,
    is_video: true,
    caption: "Sample clip",
  });
  assert.equal(ok.patch.is_video, true);
  const pub = publicPlaceMedia({ id: 9, trip_id: 1, place_id: 2, is_video: true, caption: "Sample clip", album_url: "https://photos.app.goo.gl/example", gphotos_id: FAKE_ID });
  assert.equal(pub.thumb_url, "/api/adventures-place-media?id=9&size=thumb");
  assert.equal(pub.video_url, "/api/adventures-place-media?id=9&size=video");
  assert.equal("gphotos_id" in pub, false);
  assert.equal("album_url" in pub, false);
  const places = attachPlaceMedia([{ id: 2, name: "Sample stop" }], [{ id: 9, place_id: 2, is_video: false, caption: "A" }]);
  assert.equal(places[0].media_count, 1);
});

test("logged-in family can see pin sample media and trip photos still work", async () => {
  resetMemoryStore();
  seedMemoryDemo();
  const login = await loginAs("Sean");
  const list = await call(adventuresHandler, { method: "GET", token: login.token });
  const yellowstone = list.data.trips.find((trip) => trip.title === "Yellowstone together");
  const oldFaithful = yellowstone.places.find((place) => place.name === "Old Faithful");
  assert.equal(oldFaithful.media_count, 3);
  assert.equal(oldFaithful.media[0].thumb_url.startsWith("/api/adventures-place-media?id="), true);
  assert.equal(JSON.stringify(list.data).includes("gphotos_id"), false);
  assert.equal(JSON.stringify(list.data).includes("preview-sample"), false);

  const detail = await call(adventuresHandler, { method: "GET", token: login.token, query: { id: yellowstone.id } });
  assert.equal(detail.data.trip.links[0].title, "Yellowstone album");
  const uploaded = await call(photoHandler, {
    method: "POST",
    token: login.token,
    body: {
      trip_id: yellowstone.id,
      caption: "Trip cover",
      content_type: "image/jpeg",
      data_base64: Buffer.from("fake-jpeg-bytes").toString("base64"),
    },
  });
  assert.equal(uploaded.res.statusCode, 200);
  const after = await call(adventuresHandler, { method: "GET", token: login.token, query: { id: yellowstone.id } });
  assert.equal(after.data.trip.photos.length, 1);
  assert.equal(after.data.trip.places.find((place) => place.name === "Old Faithful").media.length, 3);

  const media = await call(placeMediaHandler, { method: "GET", token: login.token, query: { id: oldFaithful.media[0].id, size: "thumb" } });
  assert.equal(media.res.statusCode, 200);
  assert.match(String(media.res.headers["content-type"]), /image\/svg\+xml/);
  assert.match(String(media.data), /Sample geyser/);
});

test("pin media stays behind login and Sean Only visibility", async () => {
  resetMemoryStore();
  seedMemoryDemo();
  const unauth = await call(placeMediaHandler, { method: "GET", query: { id: 1 } });
  assert.equal(unauth.res.statusCode, 401);

  const sean = await store.memberBySlug("sean");
  const solo = await store.insertTrip({
    title: "Private ridge",
    place_name: "Private ridge",
    lat: 44.4, lng: -110.5,
    status: "past", trip_type: "sean_only", created_by: sean.id,
  });
  const place = await store.insertPlace({
    trip_id: solo.id, name: "Hidden stop", lat: 44.41, lng: -110.51, created_by: sean.id,
  });
  const media = await store.insertPlaceMedia({
    trip_id: solo.id, place_id: place.id, member_id: sean.id,
    album_url: "https://photos.google.com/share/preview-sample",
    album_item: 1, is_video: false, preview_label: "Hidden sample",
  });

  const seanLogin = await loginAs("Sean");
  const seanMedia = await call(placeMediaHandler, { method: "GET", token: seanLogin.token, query: { id: media.id } });
  assert.equal(seanMedia.res.statusCode, 200);

  for (const name of ["Tiffany", "Noah", "Luca", "Ezra"]) {
    const login = await loginAs(name);
    const hidden = await call(placeMediaHandler, { method: "GET", token: login.token, query: { id: media.id } });
    assert.equal(hidden.res.statusCode, 404);
    const detail = await call(adventuresHandler, { method: "GET", token: login.token, query: { id: solo.id } });
    assert.equal(detail.res.statusCode, 404);
    const attach = await call(adventuresHandler, {
      method: "POST",
      token: login.token,
      body: { action: "place-media", place_id: place.id, album_url: "https://photos.app.goo.gl/example", album_item: 1 },
    });
    assert.equal(attach.res.statusCode, 404);
  }
});

test("family can assign a placeholder album item to a visible pin", async () => {
  resetMemoryStore();
  seedMemoryDemo();
  const login = await loginAs("Tiffany");
  const list = await call(adventuresHandler, { method: "GET", token: login.token });
  const trip = list.data.trips.find((row) => row.title === "Yellowstone together");
  const hayden = trip.places.find((place) => place.name === "Hayden Valley");
  const saved = await call(adventuresHandler, {
    method: "POST",
    token: login.token,
    body: {
      action: "place-media",
      place_id: hayden.id,
      album_url: "https://photos.google.com/share/preview-sample",
      album_item: 8,
      caption: "Sample bison",
    },
  });
  assert.equal(saved.res.statusCode, 200);
  assert.equal(saved.data.media.place_id, hayden.id);
  const detail = await call(adventuresHandler, { method: "GET", token: login.token, query: { id: trip.id } });
  assert.equal(detail.data.trip.places.find((place) => place.name === "Hayden Valley").media_count, 1);
});

test("pin media UI markup is present and private mappings stay out of the repo", () => {
  const html = readFileSync(join(root, "adventures/index.html"), "utf8");
  const css = readFileSync(join(root, "adventures/adventures.css"), "utf8");
  const js = readFileSync(join(root, "adventures/adventures.js"), "utf8");
  const sql = readFileSync(join(root, "supabase/migrations/20261220_adventures_place_media.sql"), "utf8");
  assert.match(html, /id="pinMediaLayer"/);
  assert.match(css, /\.pin-media/);
  assert.match(js, /function pinMediaHtml/);
  assert.match(js, /adventures-place-media/);
  assert.match(sql, /adventures_place_media/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /revoke all on table public.adventures_place_media from anon, authenticated/);
  assert.equal(sql.includes("AF1Qip"), false);
  assert.equal(existsSync(join(root, "approved_plan_not_written.json")), false);
  const tracked = readdirSync(root);
  assert.equal(tracked.includes("approved_plan_not_written.json"), false);
});
