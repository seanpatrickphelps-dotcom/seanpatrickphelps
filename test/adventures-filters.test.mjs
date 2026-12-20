import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  canSeeSoloTrips, isSoloTrip, tripVisibleTo, visibleTrips, soloWriteDenied, tripPatch,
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
  const data = typeof res.body === "string" && (res.body.startsWith("{") || res.body.startsWith("["))
    ? JSON.parse(res.body)
    : res.body;
  return { res, data };
}

async function loginAs(name) {
  const member = await store.memberBySlug(name.toLowerCase());
  await store.setPassword(member.id, await hashPassword("preview-pass"));
  return loginWithPassword(name, "preview-pass");
}

test("trips view replaces chip rows with an accessible What Who When menu", () => {
  const html = readFileSync(join(root, "adventures/index.html"), "utf8");
  const css = readFileSync(join(root, "adventures/adventures.css"), "utf8");
  const js = readFileSync(join(root, "adventures/adventures.js"), "utf8");
  assert.match(html, /id="tripSearch"/);
  assert.match(html, /Search past, upcoming, and dream trips/);
  assert.match(html, /id="bottomNav"/);
  assert.match(html, /id="tripFilterBtn"/);
  assert.match(html, /aria-haspopup="menu"/);
  assert.match(html, /id="tripFilterMenu"/);
  assert.match(html, /Clear filters/);
  assert.equal(html.includes('id="tripStatusChips"'), false);
  assert.equal(html.includes('id="tripCrewChips"'), false);
  assert.match(js, /Bucket List/);
  assert.match(js, /Planning/);
  assert.match(js, /Dad & Son/);
  assert.match(js, /Mom & Son/);
  assert.match(js, /seanOnly: true/);
  assert.match(js, /filteredTripCards/);
  assert.match(js, /state.tripWhat/);
  assert.match(js, /state.tripWho/);
  assert.match(js, /state.tripWhen/);
  assert.match(css, /\.apple-menu/);
  assert.match(css, /backdrop-filter:blur/);
  const sql = readFileSync(join(root, "supabase/migrations/20261220_adventures_trip_who.sql"), "utf8");
  assert.match(sql, /dad_son/);
  assert.match(sql, /mom_son/);
  assert.match(sql, /solo/);
  assert.doesNotMatch(sql, /UPDATE public.adventures_trips/i);
  assert.doesNotMatch(sql, /DELETE FROM public.adventures_trips/i);
});

test("solo visibility helpers keep Sean-only trips off other accounts", () => {
  assert.equal(canSeeSoloTrips({ slug: "sean" }), true);
  assert.equal(canSeeSoloTrips({ slug: "tiffany" }), false);
  assert.equal(isSoloTrip({ trip_type: "solo" }), true);
  assert.equal(tripVisibleTo({ trip_type: "solo" }, { slug: "sean" }), true);
  assert.equal(tripVisibleTo({ trip_type: "solo" }, { slug: "noah" }), false);
  assert.equal(tripVisibleTo({ trip_type: "weekend_holiday" }, { slug: "ezra" }), true);
  assert.deepEqual(visibleTrips([{ id: 1, trip_type: "solo" }, { id: 2, trip_type: "couple" }], { slug: "luca" }).map((t) => t.id), [2]);
  assert.equal(soloWriteDenied({ slug: "tiffany" }, "solo"), true);
  assert.equal(soloWriteDenied({ slug: "sean" }, "solo"), false);
  assert.equal(tripPatch({ title: "Keep weekend", trip_type: "weekend_holiday" }).patch.trip_type, "weekend_holiday");
});

test("solo trips and photos stay off the API for Tiffany, Noah, Luca, and Ezra", async () => {
  resetMemoryStore();
  seedMemoryDemo();
  const sean = await store.memberBySlug("sean");
  const solo = await store.insertTrip({
    title: "Sean solo ridge walk",
    place_name: "Hidden ridge",
    status: "past",
    trip_type: "solo",
    created_by: sean.id,
    summary: "A private solo day.",
  });
  const photo = await store.insertPhoto({
    trip_id: solo.id,
    member_id: sean.id,
    storage_path: "solo/ridge.jpg",
    caption: "Ridge",
    content_type: "image/jpeg",
  });
  await store.savePhotoBytes("solo/ridge.jpg", Buffer.from("solo-photo"), "image/jpeg");

  const seanLogin = await loginAs("Sean");
  const seanList = await call(adventuresHandler, { method: "GET", token: seanLogin.token });
  assert.equal(seanList.data.can_see_solo, true);
  assert.equal(seanList.data.trips.some((trip) => trip.id === solo.id), true);
  const seanDetail = await call(adventuresHandler, { method: "GET", token: seanLogin.token, query: { id: solo.id } });
  assert.equal(seanDetail.res.statusCode, 200);
  const seanPhoto = await call(photoHandler, { method: "GET", token: seanLogin.token, query: { id: photo.id } });
  assert.equal(seanPhoto.res.statusCode, 200);

  for (const name of ["Tiffany", "Noah", "Luca", "Ezra"]) {
    const login = await loginAs(name);
    const list = await call(adventuresHandler, { method: "GET", token: login.token });
    assert.equal(list.res.statusCode, 200);
    assert.equal(list.data.can_see_solo, false);
    assert.equal(list.data.trips.some((trip) => trip.id === solo.id || trip.trip_type === "solo" || trip.title === "Sean solo ridge walk"), false);
    const detail = await call(adventuresHandler, { method: "GET", token: login.token, query: { id: solo.id } });
    assert.equal(detail.res.statusCode, 404);
    const hiddenPhoto = await call(photoHandler, { method: "GET", token: login.token, query: { id: photo.id } });
    assert.equal(hiddenPhoto.res.statusCode, 404);
    const create = await call(adventuresHandler, {
      method: "POST",
      token: login.token,
      body: { action: "create", title: "Should not save", trip_type: "solo", status: "past" },
    });
    assert.equal(create.res.statusCode, 403);
  }
});

test("weekend and holiday trips stay in the unfiltered family list", async () => {
  resetMemoryStore();
  seedMemoryDemo();
  const login = await loginAs("Tiffany");
  const list = await call(adventuresHandler, { method: "GET", token: login.token });
  const weekend = list.data.trips.find((trip) => trip.trip_type === "weekend_holiday");
  assert.ok(weekend);
  assert.equal(weekend.title, "Holiday weekend with cousins");
});
