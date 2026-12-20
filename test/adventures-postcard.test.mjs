import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  formatAttendeeNames, storedTripAttendees, tripCoverPhoto, tripPostcardAddressee,
} from "../lib/adventures.js";
import { resetMemoryStore, seedMemoryDemo, store } from "../lib/adventures-store.js";
import { hashPassword } from "../lib/adventures.js";
import { loginWithPassword } from "../lib/adventures-auth.js";
import adventuresHandler from "../api/adventures.js";
import photoHandler from "../api/adventures-photo.js";

process.env.ADVENTURES_MEMORY = "1";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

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
  const data = typeof res.body === "string" && res.body.startsWith("{") ? JSON.parse(res.body) : res.body;
  return { res, data };
}

test("postcard addressee uses stored participants and never invents a roster", () => {
  assert.deepEqual(storedTripAttendees({ participants: ["Sean", "Luca"] }), ["Sean", "Luca"]);
  assert.equal(formatAttendeeNames(["Sean", "Tiffany", "Noah"]), "Sean, Tiffany & Noah");
  assert.deepEqual(tripPostcardAddressee({ trip_type: "couple" }), {
    source: "trip_type", names: [], trip_type: "couple", label: "Sean & Tiffany",
  });
  assert.equal(tripPostcardAddressee({ trip_type: "all_family" }).label, "All Family");
  assert.equal(tripPostcardAddressee({ trip_type: "weekend_holiday" }).label, "Weekend & Holiday");
  assert.equal(tripPostcardAddressee({ trip_type: "all_family", participants: ["Sean", "Ezra"] }).label, "Sean & Ezra");
  assert.equal(tripPostcardAddressee({ trip_type: "weekend_holiday" }).names.length, 0);
});

test("trip list includes a private cover photo url when a photo exists", async () => {
  resetMemoryStore();
  seedMemoryDemo();
  const sean = await store.memberBySlug("sean");
  await store.setPassword(sean.id, await hashPassword("preview-pass"));
  const login = await loginWithPassword("Sean", "preview-pass");
  const list = await call(adventuresHandler, { method: "GET", token: login.token });
  const yellowstone = list.data.trips.find((trip) => trip.title === "Yellowstone together");
  const honeymoon = list.data.trips.find((trip) => trip.title === "Honeymoon by Lake Geneva");
  assert.equal(yellowstone.cover_photo, null);
  assert.equal(yellowstone.addressee.label, "All Family");
  assert.equal(honeymoon.addressee.label, "Sean & Tiffany");
  assert.equal(honeymoon.addressee.source, "trip_type");

  const uploaded = await call(photoHandler, {
    method: "POST",
    token: login.token,
    body: {
      trip_id: yellowstone.id,
      caption: "Old Faithful",
      content_type: "image/jpeg",
      data_base64: Buffer.from("fake-jpeg-bytes").toString("base64"),
    },
  });
  assert.equal(uploaded.res.statusCode, 200);
  const after = await call(adventuresHandler, { method: "GET", token: login.token });
  const withPhoto = after.data.trips.find((trip) => trip.id === yellowstone.id);
  assert.equal(withPhoto.photo_count, 1);
  assert.equal(withPhoto.cover_photo.url, `/api/adventures-photo?id=${uploaded.data.photo.id}`);
  assert.equal(tripCoverPhoto([{ id: 9, caption: "Lake" }]).url, "/api/adventures-photo?id=9");

  const photo = await call(photoHandler, { method: "GET", query: { id: uploaded.data.photo.id } });
  assert.equal(photo.res.statusCode, 401);
});

test("map postcard markup keeps privacy, parks, all pins, and stop expansion", () => {
  const html = readFileSync(join(root, "adventures/index.html"), "utf8");
  const css = readFileSync(join(root, "adventures/adventures.css"), "utf8");
  const js = readFileSync(join(root, "adventures/adventures.js"), "utf8");
  const robots = readFileSync(join(root, "robots.txt"), "utf8");
  assert.match(html, /id="postcardLayer"/);
  assert.match(html, /id="postcardFull"/);
  assert.match(html, /Who went/);
  assert.match(html, /Show stops on the map/);
  assert.match(html, /Tap this postcard for the itinerary, memories, and photo albums/);
  assert.match(html, /Add a photo/);
  assert.match(html, /Back to map/);
  assert.match(js, /openPostcardFull/);
  assert.match(html, /National Parks/);
  assert.match(html, /All Pins/);
  assert.match(html, /Back to all trips/);
  assert.match(css, /\.postcard-stamp/);
  assert.match(css, /\.postcard-postmark/);
  assert.match(css, /\.postcard-mini/);
  assert.match(css, /object-fit:contain/);
  assert.match(css, /object-fit:cover/);
  assert.match(css, /object-position:center 46%/);
  assert.match(js, /naturalHeight > img.naturalWidth/);
  assert.doesNotMatch(html, /no stored attendee list/);
  assert.doesNotMatch(js, /no stored attendee list/);
  assert.match(css, /rotate\(-5deg\)/);
  assert.match(css, /Caveat/);
  assert.match(js, /openPostcard\(trip\.id\)/);
  assert.match(js, /Show stops on the map/);
  assert.match(js, /function expandTrip/);
  assert.match(js, /trip_type/);
  assert.match(robots, /Disallow: \/adventures/);
});
