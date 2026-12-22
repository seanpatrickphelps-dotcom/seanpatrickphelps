import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  hashPassword, sortTripsChronologically, tripChronologicalKey, tripYear,
} from "../lib/adventures.js";
import { resetMemoryStore, seedMemoryDemo, store } from "../lib/adventures-store.js";
import { loginWithPassword } from "../lib/adventures-auth.js";
import adventuresHandler from "../api/adventures.js";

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

function titles(trips) {
  return trips.map((trip) => trip.title);
}

function applyTripFilters(trips, { what = "", who = "", when = "", query = "" } = {}) {
  const q = String(query || "").trim().toLowerCase();
  return sortTripsChronologically(trips.filter((trip) => {
    if (what && trip.status !== what) return false;
    if (who && (trip.trip_type || "all_family") !== who) return false;
    if (when && String(trip.year || "") !== String(when)) return false;
    if (q && !`${trip.title} ${trip.place_name || ""} ${trip.summary || ""}`.toLowerCase().includes(q)) return false;
    return true;
  }));
}

test("exact start dates sort newest first", () => {
  const trips = sortTripsChronologically([
    { id: 1, title: "Older", start_date: "2023-03-18" },
    { id: 2, title: "Newest", start_date: "2026-08-02" },
    { id: 3, title: "Middle", start_date: "2024-07-12" },
  ]);
  assert.deepEqual(titles(trips), ["Newest", "Middle", "Older"]);
});

test("end date is used when start date is missing", () => {
  const trips = sortTripsChronologically([
    { id: 1, title: "Start dated", start_date: "2024-01-10", end_date: "2024-01-12" },
    { id: 2, title: "End only", end_date: "2025-11-04" },
    { id: 3, title: "Older end only", end_date: "2022-06-01" },
  ]);
  assert.equal(tripChronologicalKey(trips[0]), "2025-11-04");
  assert.deepEqual(titles(trips), ["End only", "Start dated", "Older end only"]);
});

test("year-only trips sort with the same year instead of the top or bottom", () => {
  const trips = sortTripsChronologically([
    { id: 1, title: "Dated 2024", start_date: "2024-12-20" },
    { id: 2, title: "Year 2025", target_year: 2025 },
    { id: 3, title: "Dated 2026", start_date: "2026-02-01" },
    { id: 4, title: "Dated 2025", start_date: "2025-06-15" },
    { id: 5, title: "Year 2023", target_year: 2023 },
  ]);
  assert.deepEqual(titles(trips), ["Dated 2026", "Dated 2025", "Year 2025", "Dated 2024", "Year 2023"]);
});

test("undated trips sort after dated and year-only trips", () => {
  const trips = sortTripsChronologically([
    { id: 1, title: "No date" },
    { id: 2, title: "Year only", target_year: 2024 },
    { id: 3, title: "Dated", start_date: "2023-01-01" },
    { id: 4, title: "Also undated", summary: "Someday" },
  ]);
  assert.deepEqual(titles(trips), ["Year only", "Dated", "Also undated", "No date"]);
});

test("matching dates break ties by end date, then title, then id", () => {
  const trips = sortTripsChronologically([
    { id: 4, title: "Beta", start_date: "2025-05-01", end_date: "2025-05-03" },
    { id: 2, title: "Alpha", start_date: "2025-05-01", end_date: "2025-05-08" },
    { id: 3, title: "Alpha", start_date: "2025-05-01", end_date: "2025-05-08" },
    { id: 1, title: "Zulu", start_date: "2025-05-01" },
    { id: 5, title: "Year B", target_year: 2025 },
    { id: 6, title: "Year A", target_year: 2025 },
  ]);
  assert.deepEqual(titles(trips), ["Alpha", "Alpha", "Beta", "Zulu", "Year A", "Year B"]);
  assert.deepEqual(trips.map((trip) => trip.id), [2, 3, 4, 1, 6, 5]);
});

test("trips API returns chronological order even after an older trip is edited", async () => {
  resetMemoryStore();
  const sean = await store.memberBySlug("sean");
  const older = await store.insertTrip({
    title: "Older lake week",
    place_name: "Lake",
    status: "past",
    trip_type: "all_family",
    start_date: "2023-06-01",
    end_date: "2023-06-07",
    created_by: sean.id,
  });
  await store.insertTrip({
    title: "Newer ridge day",
    place_name: "Ridge",
    status: "past",
    trip_type: "dad_son",
    start_date: "2026-04-18",
    end_date: "2026-04-18",
    created_by: sean.id,
  });
  await store.insertTrip({
    title: "Year only dream",
    place_name: "Somewhere",
    status: "idea",
    trip_type: "all_family",
    target_year: 2025,
    created_by: sean.id,
  });
  await store.insertTrip({
    title: "Undated someday",
    status: "idea",
    trip_type: "couple",
    created_by: sean.id,
  });
  await store.updateTrip(older.id, { summary: "Edited later", updated_at: "2099-01-01T00:00:00.000Z" });

  const listed = await store.listTrips();
  assert.deepEqual(titles(listed), ["Newer ridge day", "Year only dream", "Older lake week", "Undated someday"]);

  const login = await loginAs("Sean");
  const list = await call(adventuresHandler, { method: "GET", token: login.token });
  assert.equal(list.res.statusCode, 200);
  assert.deepEqual(titles(list.data.trips), ["Newer ridge day", "Year only dream", "Older lake week", "Undated someday"]);
});

test("What Who When and search filters keep chronological order", async () => {
  resetMemoryStore();
  seedMemoryDemo();
  const sean = await store.memberBySlug("sean");
  await store.insertTrip({
    title: "Dad son 2026 ridge",
    place_name: "Ridge",
    status: "past",
    trip_type: "dad_son",
    start_date: "2026-05-02",
    created_by: sean.id,
    summary: "A spring ridge walk.",
  });
  await store.insertTrip({
    title: "Dad son 2024 creek",
    place_name: "Creek",
    status: "past",
    trip_type: "dad_son",
    start_date: "2024-08-11",
    created_by: sean.id,
    summary: "Skipping stones.",
  });
  await store.insertTrip({
    title: "Dad son 2025 year only",
    place_name: "Camp",
    status: "past",
    trip_type: "dad_son",
    target_year: 2025,
    created_by: sean.id,
    summary: "Year only dad and son trip.",
  });

  const login = await loginAs("Sean");
  const list = await call(adventuresHandler, { method: "GET", token: login.token });
  const trips = list.data.trips.map((trip) => ({ ...trip, year: trip.year ?? tripYear(trip) }));

  const past = applyTripFilters(trips, { what: "past" });
  assert.deepEqual(titles(past).slice(0, 4), [
    "Dad son 2026 ridge",
    "Dad son 2025 year only",
    "Dad son 2024 creek",
    "Yellowstone together",
  ]);

  const dadSon = applyTripFilters(trips, { who: "dad_son" });
  assert.deepEqual(titles(dadSon), ["Dad son 2026 ridge", "Dad son 2025 year only", "Dad son 2024 creek"]);

  const year2024 = applyTripFilters(trips, { when: "2024" });
  assert.deepEqual(titles(year2024), ["Dad son 2024 creek", "Yellowstone together"]);

  const search = applyTripFilters(trips, { query: "dad son" });
  assert.deepEqual(titles(search), ["Dad son 2026 ridge", "Dad son 2025 year only", "Dad son 2024 creek"]);

  const combined = applyTripFilters(trips, { what: "past", who: "dad_son", when: "2025", query: "camp" });
  assert.deepEqual(titles(combined), ["Dad son 2025 year only"]);
});

test("Trips page sorts filtered cards chronologically", () => {
  const js = readFileSync(join(root, "adventures/adventures.js"), "utf8");
  assert.match(js, /function sortTripsChronologically/);
  assert.match(js, /function filteredTripCards\(\) \{[\s\S]*sortTripsChronologically\(state\.trips\.filter/);
  assert.match(js, /function filteredTrips\(\) \{[\s\S]*sortTripsChronologically\(state\.trips\.filter/);
  assert.match(js, /state\.trips = sortTripsChronologically\(data\.trips \|\| \[\]\)/);
  const api = readFileSync(join(root, "api/adventures.js"), "utf8");
  assert.match(api, /sortTripsChronologically/);
  const storeSrc = readFileSync(join(root, "lib/adventures-store.js"), "utf8");
  assert.match(storeSrc, /sortTripsChronologically/);
  assert.doesNotMatch(storeSrc, /order=updated_at\.desc/);
});
