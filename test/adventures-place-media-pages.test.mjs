import test from "node:test";
import assert from "node:assert/strict";
import { hashToken, newSessionToken } from "../lib/adventures.js";
import { store } from "../lib/adventures-store.js";
import adventuresHandler from "../api/adventures.js";

const SAMPLE_TRIPS = [
  { id: 22, title: "Sample islands", count: 31 },
  { id: 14, title: "Sample south", count: 461 },
  { id: 9, title: "Sample northwest", count: 1241 },
  { id: 28, title: "Sample mountains", count: 757 },
  { id: 34, title: "Sample holiday", count: 768 },
  { id: 10, title: "Sample europe", count: 236 },
];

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

async function call(handler, { method = "GET", query, token } = {}) {
  const req = {
    method,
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

function samplePlaceMedia() {
  const rows = [];
  let id = 1;
  for (const trip of SAMPLE_TRIPS) {
    for (let i = 0; i < trip.count; i += 1) {
      rows.push({
        id,
        trip_id: trip.id,
        place_id: trip.id,
        member_id: 1,
        album_url: "https://photos.google.com/share/preview-sample",
        album_item: i + 1,
        is_video: i % 17 === 0,
        caption: `Sample item ${id}`,
        sort_order: i + 1,
        preview_label: `Sample ${id}`,
      });
      id += 1;
    }
  }
  return rows;
}

function samplePlaces() {
  return SAMPLE_TRIPS.map((trip, index) => ({
    id: trip.id,
    trip_id: trip.id,
    name: `${trip.title} stop`,
    lat: 10 + index,
    lng: 20 + index,
    visit_status: "visited",
    sort_order: 1,
  }));
}

function sampleTrips() {
  return SAMPLE_TRIPS.map((trip) => ({
    id: trip.id,
    title: trip.title,
    place_name: trip.title,
    lat: 10,
    lng: 20,
    status: "past",
    trip_type: "all_family",
    start_date: "2025-01-01",
    end_date: "2025-01-08",
    created_by: 1,
    updated_at: "2025-01-08T00:00:00.000Z",
  }));
}

function rangeBounds(headers) {
  const range = headers?.Range || headers?.range;
  if (!range) return { from: 0, to: 999 };
  const match = String(range).match(/^(\d+)-(\d+)$/);
  if (!match) return { from: 0, to: 999 };
  const from = Number(match[1]);
  const requestedTo = Number(match[2]);
  return { from, to: Math.min(requestedTo, from + 999) };
}

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get() { return "application/json"; } },
    async text() { return JSON.stringify(body); },
  };
}

function installSupabaseMock({ tokenHash }) {
  const media = samplePlaceMedia();
  const places = samplePlaces();
  const trips = sampleTrips();
  const members = [
    { id: 1, slug: "sean", display_name: "Sean", role: "admin", password_hash: "set" },
    { id: 2, slug: "tiffany", display_name: "Tiffany", role: "admin", password_hash: "set" },
  ];
  const session = {
    member_id: 1,
    token_hash: tokenHash,
    expires_at: new Date(Date.now() + 864e5).toISOString(),
  };
  const requests = [];

  globalThis.fetch = async (url, options = {}) => {
    const parsed = new URL(url);
    const path = parsed.pathname.replace("/rest/v1/", "");
    const table = path.split("?")[0];
    requests.push({ table, search: parsed.search, range: options.headers?.Range || options.headers?.range || null });
    const page = (rows) => {
      const { from, to } = rangeBounds(options.headers);
      if (from >= rows.length) return jsonResponse(416, { message: "Requested range not satisfiable" });
      return jsonResponse(200, rows.slice(from, to + 1));
    };

    if (table === "adventures_place_media") {
      const idEq = parsed.searchParams.get("id");
      if (idEq?.startsWith("eq.")) {
        const row = media.find((item) => Number(item.id) === Number(idEq.slice(3)));
        return jsonResponse(200, row ? [row] : []);
      }
      return page(media);
    }
    if (table === "adventures_places") return page(places);
    if (table === "adventures_trips") {
      const idEq = parsed.searchParams.get("id");
      if (idEq?.startsWith("eq.")) {
        const row = trips.find((item) => Number(item.id) === Number(idEq.slice(3)));
        return jsonResponse(200, row ? [row] : []);
      }
      return page(trips);
    }
    if (table === "adventures_members") {
      const idEq = parsed.searchParams.get("id");
      if (idEq?.startsWith("eq.")) {
        const row = members.find((item) => Number(item.id) === Number(idEq.slice(3)));
        return jsonResponse(200, row ? [row] : []);
      }
      return page(members);
    }
    if (table === "adventures_sessions") {
      const hashEq = parsed.searchParams.get("token_hash");
      if (hashEq === `eq.${tokenHash}`) return jsonResponse(200, [session]);
      return jsonResponse(200, []);
    }
    if ([
      "adventures_memories",
      "adventures_itinerary_days",
      "adventures_photos",
      "adventures_links",
      "adventures_votes",
      "adventures_comments",
    ].includes(table)) {
      return page([]);
    }
    return jsonResponse(404, { message: `unexpected table ${table}` });
  };

  return { media, requests };
}

test("related pin media pages past the 1000-row REST cap for every sample trip", async () => {
  const previous = {
    memory: process.env.ADVENTURES_MEMORY,
    url: process.env.SUPABASE_URL,
    key: process.env.SUPABASE_SERVICE_KEY,
    fetch: globalThis.fetch,
  };
  process.env.ADVENTURES_MEMORY = "0";
  process.env.SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_SERVICE_KEY = "test-service-key";
  const token = newSessionToken();
  const mock = installSupabaseMock({ tokenHash: hashToken(token) });

  try {
    const related = await store.related();
    assert.equal(related.placeMedia.length, 3494);
    assert.equal(related.placeMedia[0].id, 1);
    assert.equal(related.placeMedia.at(-1).id, 3494);
    assert.equal(related.placeMedia.some((row) => row.id === 1001), true);
    assert.equal(related.placeMedia.some((row) => row.id === 1734), true);

    for (const trip of SAMPLE_TRIPS) {
      const rows = related.placeMedia.filter((row) => Number(row.trip_id) === trip.id);
      assert.equal(rows.length, trip.count, `${trip.title} should keep every sample pin item`);
    }

    const mediaRequests = mock.requests.filter((row) => row.table === "adventures_place_media");
    assert.equal(mediaRequests.length >= 4, true);
    assert.equal(mediaRequests.every((row) => row.range), true);

    const unauth = await call(adventuresHandler, { method: "GET", query: { id: 9 } });
    assert.equal(unauth.res.statusCode, 401);

    for (const trip of SAMPLE_TRIPS) {
      const detail = await call(adventuresHandler, { method: "GET", token, query: { id: trip.id } });
      assert.equal(detail.res.statusCode, 200);
      const stop = detail.data.trip.places[0];
      assert.equal(stop.media_count, trip.count, `${trip.title} trip page should show every pin item`);
      assert.equal(stop.media.length, trip.count);
      assert.equal(JSON.stringify(detail.data).includes("gphotos_id"), false);
      assert.equal(JSON.stringify(detail.data).includes("preview-sample"), false);
    }

    const list = await call(adventuresHandler, { method: "GET", token });
    assert.equal(list.res.statusCode, 200);
    const northwest = list.data.trips.find((trip) => trip.id === 9);
    assert.equal(northwest.places[0].media_count, 1241);
    assert.equal(northwest.places[0].media.length, 8);
  } finally {
    process.env.ADVENTURES_MEMORY = previous.memory;
    process.env.SUPABASE_URL = previous.url;
    process.env.SUPABASE_SERVICE_KEY = previous.key;
    globalThis.fetch = previous.fetch;
  }
});
