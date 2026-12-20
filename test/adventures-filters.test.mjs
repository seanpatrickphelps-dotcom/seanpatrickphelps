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
import importHandler from "../api/adventures-import.js";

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
  assert.match(html, /sean-only-option hidden/);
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
  assert.doesNotMatch(css, /\.apple-menu-years\{[^}]*max-height:168px/);
  assert.match(js, /fitTripFilterMenu/);
  const sql = readFileSync(join(root, "supabase/migrations/20261220_adventures_trip_who.sql"), "utf8");
  assert.match(sql, /dad_son/);
  assert.match(sql, /mom_son/);
  assert.match(sql, /sean_only/);
  assert.doesNotMatch(sql, /UPDATE public.adventures_trips/i);
  assert.doesNotMatch(sql, /DELETE FROM public.adventures_trips/i);
  assert.doesNotMatch(sql, /INSERT INTO public.adventures_trips/i);
});

test("Sean-only visibility helpers keep private trips off other accounts", () => {
  assert.equal(canSeeSoloTrips({ slug: "sean" }), true);
  assert.equal(canSeeSoloTrips({ slug: "tiffany" }), false);
  assert.equal(isSoloTrip({ trip_type: "sean_only" }), true);
  assert.equal(isSoloTrip({ trip_type: "solo" }), true);
  assert.equal(tripVisibleTo({ trip_type: "sean_only" }, { slug: "sean" }), true);
  assert.equal(tripVisibleTo({ trip_type: "sean_only" }, { slug: "noah" }), false);
  assert.equal(tripVisibleTo({ trip_type: "weekend_holiday" }, { slug: "ezra" }), true);
  assert.deepEqual(visibleTrips([{ id: 1, trip_type: "sean_only" }, { id: 2, trip_type: "couple" }], { slug: "luca" }).map((t) => t.id), [2]);
  assert.equal(soloWriteDenied({ slug: "tiffany" }, "sean_only"), true);
  assert.equal(soloWriteDenied({ slug: "sean" }, "sean_only"), false);
  assert.equal(tripPatch({ title: "Keep weekend", trip_type: "weekend_holiday" }).patch.trip_type, "weekend_holiday");
});

test("Sean Only trips, photos, memories, places, and parks stay off other family APIs", async () => {
  resetMemoryStore();
  seedMemoryDemo();
  const sean = await store.memberBySlug("sean");
  const solo = await store.insertTrip({
    title: "Sean Only Yellowstone ridge",
    place_name: "Yellowstone National Park",
    lat: 44.428,
    lng: -110.5885,
    status: "past",
    trip_type: "sean_only",
    created_by: sean.id,
    summary: "A private Sean Only day.",
  });
  await store.insertPlace({
    trip_id: solo.id, name: "Private overlook", lat: 44.46, lng: -110.83,
    visit_status: "visited", created_by: sean.id, sort_order: 1,
  });
  await store.insertMemory({ trip_id: solo.id, member_id: sean.id, body: "Private memory" });
  await store.insertLink({ trip_id: solo.id, member_id: sean.id, kind: "photos", url: "https://photos.google.com/", title: "Private album" });
  const photo = await store.insertPhoto({
    trip_id: solo.id,
    member_id: sean.id,
    storage_path: "sean-only/ridge.jpg",
    caption: "Ridge",
    content_type: "image/jpeg",
  });
  await store.savePhotoBytes("sean-only/ridge.jpg", Buffer.from("sean-only-photo"), "image/jpeg");

  const seanLogin = await loginAs("Sean");
  const seanList = await call(adventuresHandler, { method: "GET", token: seanLogin.token });
  assert.equal(seanList.data.can_see_solo, true);
  assert.equal(seanList.data.trips.some((trip) => trip.id === solo.id && trip.trip_type === "sean_only"), true);
  const seanDetail = await call(adventuresHandler, { method: "GET", token: seanLogin.token, query: { id: solo.id } });
  assert.equal(seanDetail.res.statusCode, 200);
  assert.equal(seanDetail.data.trip.memories[0].body, "Private memory");
  assert.equal(seanDetail.data.trip.places[0].name, "Private overlook");
  assert.equal(seanDetail.data.trip.links[0].title, "Private album");
  const seanPhoto = await call(photoHandler, { method: "GET", token: seanLogin.token, query: { id: photo.id } });
  assert.equal(seanPhoto.res.statusCode, 200);

  for (const name of ["Tiffany", "Noah", "Luca", "Ezra"]) {
    const login = await loginAs(name);
    const list = await call(adventuresHandler, { method: "GET", token: login.token });
    assert.equal(list.res.statusCode, 200);
    assert.equal(list.data.can_see_solo, false);
    assert.equal(list.data.trips.some((trip) => trip.id === solo.id || trip.trip_type === "sean_only" || trip.title === "Sean Only Yellowstone ridge"), false);
    assert.equal(JSON.stringify(list.data).includes("Private memory"), false);
    assert.equal(JSON.stringify(list.data).includes("Private overlook"), false);
    assert.equal(JSON.stringify(list.data).includes("Private album"), false);
    const detail = await call(adventuresHandler, { method: "GET", token: login.token, query: { id: solo.id } });
    assert.equal(detail.res.statusCode, 404);
    const hiddenPhoto = await call(photoHandler, { method: "GET", token: login.token, query: { id: photo.id } });
    assert.equal(hiddenPhoto.res.statusCode, 404);
    const create = await call(adventuresHandler, {
      method: "POST",
      token: login.token,
      body: { action: "create", title: "Should not save", trip_type: "sean_only", status: "past" },
    });
    assert.equal(create.res.statusCode, 403);
    const update = await call(adventuresHandler, {
      method: "POST",
      token: login.token,
      body: { action: "update", id: solo.id, title: "Hijacked" },
    });
    assert.equal(update.res.statusCode, 404);
    const memory = await call(adventuresHandler, {
      method: "POST",
      token: login.token,
      body: { action: "memory", trip_id: solo.id, body: "Should not write" },
    });
    assert.equal(memory.res.statusCode, 404);
    const place = await call(adventuresHandler, {
      method: "POST",
      token: login.token,
      body: { action: "place", trip_id: solo.id, name: "Nope", lat: 1, lng: 1 },
    });
    assert.equal(place.res.statusCode, 404);
    const imported = await call(importHandler, {
      method: "POST",
      token: login.token,
      body: { action: "import", trip_id: solo.id, pins: [{ name: "Nope", lat: 1, lng: 1 }] },
    });
    assert.equal(imported.res.statusCode, 404);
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

test("Sean Only import file lists sections 1, 2, and 4 without inserting production rows", () => {
  const data = JSON.parse(readFileSync(join(root, "supabase/imports/sean_only_trips.json"), "utf8"));
  assert.equal(data.trip_type, "sean_only");
  assert.equal(data.insert_into_production, false);
  assert.ok(data.ready_to_import.length > 0);
  assert.ok(data.ready_to_import.every((trip) => trip.start_date && trip.end_date && trip.trip_type === "sean_only"));
  assert.equal(data.ready_to_import.some((trip) => /section 3|uncertain/i.test(trip.notes || "")), false);
  assert.equal(data.ready_to_import.some((trip) => /Canc[uú]n/i.test(`${trip.title} ${trip.place_name}`)), false);
  assert.equal(data.ready_to_import.some((trip) => /Waterloo/i.test(`${trip.title} ${trip.place_name}`)), false);
  assert.equal(data.ready_to_import.some((trip) => trip.place_name === "Northwest Arkansas / Crawford County, AR" && trip.start_date === "2026-11-13" && trip.end_date === "2026-11-15"), true);
  assert.equal(data.ready_to_import.some((trip) => trip.place_name === "Denver / Morrison, CO" && trip.start_date === "2018-07-09" && trip.end_date === "2018-07-12"), true);
  assert.equal(data.counts.ready_to_import, 74);
  assert.equal((data.excluded_trips || []).some((trip) => trip.place_name === "Waterloo, IA" && trip.who === "dad_son"), true);
  const pendingText = JSON.stringify(data.pending_exact_dates);
  assert.match(pendingText, /Wichita/);
  assert.match(pendingText, /Phoenix/);
  assert.match(pendingText, /missing_exact_dates/);
  assert.equal(data.pending_exact_dates.every((row) => row.missing_exact_dates === true), true);
});
