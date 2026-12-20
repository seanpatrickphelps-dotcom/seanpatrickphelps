import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  cleanVisitStatus, decoratePlace, defaultVisitStatus, placePatch, visitStatusToTripStatus,
} from "../lib/adventures.js";
import { parseImportFile, parseKml, kmlColorToHex, suggestVisitStatus } from "../lib/adventures-import.js";
import { matchNationalParks, NATIONAL_PARK_COUNT, NATIONAL_PARKS } from "../lib/national-parks.js";
import { resetMemoryStore, seedMemoryDemo, store } from "../lib/adventures-store.js";
import { hashPassword } from "../lib/adventures.js";
import { loginWithPassword } from "../lib/adventures-auth.js";
import adventuresHandler from "../api/adventures.js";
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
  return { res, data: res.body ? JSON.parse(res.body) : null };
}

const coloredKml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>Phelps pins</name>
    <Style id="icon-1899-D32F2F-normal">
      <IconStyle>
        <color>ff2f2fd3</color>
        <Icon><href>https://www.gstatic.com/mapspro/images/stock/503-wht-blank_maps.png</href></Icon>
      </IconStyle>
    </Style>
    <StyleMap id="icon-1899-D32F2F">
      <Pair><key>normal</key><styleUrl>#icon-1899-D32F2F-normal</styleUrl></Pair>
    </StyleMap>
    <Style id="icon-1899-0288D1-normal">
      <IconStyle>
        <color>ffd18802</color>
      </IconStyle>
    </Style>
    <StyleMap id="icon-1899-0288D1">
      <Pair><key>normal</key><styleUrl>#icon-1899-0288D1-normal</styleUrl></Pair>
    </StyleMap>
    <Folder>
      <name>Places we have been</name>
      <Placemark>
        <name>Old Faithful</name>
        <styleUrl>#icon-1899-D32F2F</styleUrl>
        <Point><coordinates>-110.8281,44.4605,0</coordinates></Point>
      </Placemark>
    </Folder>
    <Folder>
      <name>Might go</name>
      <Placemark>
        <name>Zion overlook</name>
        <styleUrl>#icon-1899-0288D1</styleUrl>
        <Point><coordinates>-113.0263,37.2982,0</coordinates></Point>
      </Placemark>
    </Folder>
  </Document>
</kml>`;

test("KML colors use aabbggrr and group by folder", () => {
  assert.equal(kmlColorToHex("ff2f2fd3"), "#d32f2f");
  const pins = parseKml(coloredKml);
  assert.equal(pins.length, 2);
  assert.equal(pins[0].folder, "Places we have been");
  assert.equal(pins[0].color, "#d32f2f");
  assert.equal(pins[1].folder, "Might go");
  assert.equal(pins[1].color, "#0288d1");
  const parsed = parseImportFile({ filename: "family.kml", text: coloredKml });
  assert.equal(parsed.groups.length, 2);
  assert.equal(parsed.groups[0].suggested, "visited");
  assert.equal(parsed.groups[1].suggested, "planned");
  assert.equal(suggestVisitStatus("Our favorite places", ""), "favorite");
});

test("stop status helpers stay backwards compatible", () => {
  assert.equal(cleanVisitStatus("Want to Go"), "planned");
  assert.equal(defaultVisitStatus("upcoming"), "planned");
  assert.equal(visitStatusToTripStatus("favorite"), "past");
  assert.equal(decoratePlace({ name: "Old Faithful" }, { status: "past" }).visit_status, "visited");
  assert.equal(decoratePlace({ name: "Tokyo" }, { status: "upcoming" }).visit_status, "planned");
  assert.equal(placePatch({ visit_status: "favorite" }, { partial: true }).patch.visit_status, "favorite");
});

test("national park matcher finds Yellowstone from trip names and Old Faithful pins", () => {
  assert.equal(NATIONAL_PARK_COUNT, 63);
  assert.equal(NATIONAL_PARKS.length, 63);
  const result = matchNationalParks([
    {
      id: 1, title: "Yellowstone together", place_name: "Yellowstone National Park",
      status: "past", lat: 44.428, lng: -110.5885,
      places: [{ name: "Old Faithful", lat: 44.4605, lng: -110.8281, visit_status: "favorite" }],
    },
    {
      id: 2, title: "Glacier Bay cruise", place_name: "Glacier Bay National Park",
      status: "idea", lat: 58.5, lng: -137.0, places: [],
    },
  ]);
  const yellowstone = result.parks.find((p) => p.id === "yellowstone");
  const glacierBay = result.parks.find((p) => p.id === "glacier-bay");
  const glacier = result.parks.find((p) => p.id === "glacier");
  assert.equal(yellowstone.visited, true);
  assert.equal(yellowstone.favorite, true);
  assert.equal(glacierBay.planned, true);
  assert.equal(glacier.visited, false);
  assert.equal(result.visited_count, 1);
});

test("family members can add, restyle, and expand trip stops", async () => {
  resetMemoryStore();
  seedMemoryDemo();
  const sean = await store.memberBySlug("sean");
  await store.setPassword(sean.id, await hashPassword("preview-pass"));
  const login = await loginWithPassword("Sean", "preview-pass");
  const list = await call(adventuresHandler, { method: "GET", token: login.token });
  assert.equal(list.res.statusCode, 200);
  const yellowstone = list.data.trips.find((t) => t.title === "Yellowstone together");
  assert.equal(yellowstone.places.length, 3);
  assert.equal(list.data.national_parks.visited_count >= 1, true);

  const added = await call(adventuresHandler, {
    method: "POST",
    token: login.token,
    body: { action: "place", trip_id: yellowstone.id, name: "Mammoth Hot Springs", lat: 44.9766, lng: -110.6996, visit_status: "visited" },
  });
  assert.equal(added.res.statusCode, 200);
  assert.equal(added.data.place.visit_status, "visited");

  const fav = await call(adventuresHandler, {
    method: "POST",
    token: login.token,
    body: { action: "update-place", id: added.data.place.id, visit_status: "favorite" },
  });
  assert.equal(fav.data.place.visit_status, "favorite");

  const detail = await call(adventuresHandler, { method: "GET", token: login.token, query: { id: yellowstone.id } });
  assert.equal(detail.data.trip.places.length, 4);
  assert.equal(detail.data.trip.memories.length >= 1, true);
});

test("color-coded import can mark planned pins without creating past trips", async () => {
  resetMemoryStore();
  const sean = await store.memberBySlug("sean");
  await store.setPassword(sean.id, await hashPassword("preview-pass"));
  const login = await loginWithPassword("Sean", "preview-pass");
  const preview = await call(importHandler, {
    method: "POST",
    token: login.token,
    body: { action: "preview", filename: "family.kml", text: coloredKml },
  });
  assert.equal(preview.data.groups.length, 2);
  const imported = await call(importHandler, {
    method: "POST",
    token: login.token,
    body: {
      action: "import",
      trip_type: "all_family",
      pins: preview.data.pins.map((pin) => ({
        ...pin,
        visit_status: pin.folder === "Might go" ? "planned" : "visited",
      })),
    },
  });
  assert.equal(imported.data.created, 2);
  const planned = imported.data.trips.find((t) => t.title === "Zion overlook");
  const visited = imported.data.trips.find((t) => t.title === "Old Faithful");
  assert.equal(planned.status, "idea");
  assert.equal(visited.status, "past");
});

test("place status migration and map modes stay private", () => {
  const sql = readFileSync(join(root, "supabase/migrations/20261219_adventures_place_status.sql"), "utf8");
  const ui = readFileSync(join(root, "adventures/index.html"), "utf8");
  const robots = readFileSync(join(root, "robots.txt"), "utf8");
  assert.match(sql, /visit_status/);
  assert.match(sql, /add column if not exists/);
  assert.match(ui, /National Parks/);
  assert.match(ui, /All Pins/);
  assert.match(ui, /Back to all trips/);
  assert.match(ui, /id="postcardLayer"/);
  assert.match(robots, /Disallow: \/adventures/);
});
