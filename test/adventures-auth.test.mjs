import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  hashPassword, verifyPassword, hashToken, newSessionToken, memberByName,
  cleanValues, cleanTripType, tripPatch, canEditEntry,
} from "../lib/adventures.js";
import { resetMemoryStore, store } from "../lib/adventures-store.js";
import { handleAuth, loginWithPassword, requireMember } from "../lib/adventures-auth.js";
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

function parse(res) {
  if (!res.body) return null;
  if (Buffer.isBuffer(res.body)) return res.body;
  try { return JSON.parse(res.body); } catch { return res.body; }
}

async function call(handler, { method = "GET", body, query, token, cookie } = {}) {
  const req = {
    method,
    body,
    query: query || {},
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(cookie ? { cookie } : {}),
    },
  };
  const res = mockRes();
  await handler(req, res);
  return { res, data: parse(res) };
}

test("passwords hash with scrypt and verify", async () => {
  const stored = await hashPassword("family-trip");
  assert.match(stored, /^scrypt\$/);
  assert.equal(await verifyPassword("family-trip", stored), true);
  assert.equal(await verifyPassword("wrong", stored), false);
  assert.equal(stored.includes("family-trip"), false);
});

test("family names resolve without email", () => {
  assert.equal(memberByName("Sean").slug, "sean");
  assert.equal(memberByName("ezra").role, "member");
  assert.equal(memberByName("Tiffany").role, "admin");
  assert.equal(memberByName("nobody"), null);
});

test("unauthenticated API calls cannot read adventures", async () => {
  resetMemoryStore();
  const { res, data } = await call(adventuresHandler, { method: "GET" });
  assert.equal(res.statusCode, 401);
  assert.equal(data.error, "Sign in first.");
});

test("login, session cookie, and trip create work for a family member", async () => {
  resetMemoryStore();
  const sean = await store.memberBySlug("sean");
  await store.setPassword(sean.id, await hashPassword("correct-horse"));
  const login = await call(handleAuthWrapper, {
    method: "POST",
    body: { action: "login", name: "Sean", password: "correct-horse" },
  });
  assert.equal(login.res.statusCode, 200);
  assert.equal(login.data.member.display_name, "Sean");
  assert.match(login.res.headers["set-cookie"], /adventures_session=/);
  assert.match(login.res.headers["set-cookie"], /HttpOnly/);

  const created = await call(adventuresHandler, {
    method: "POST",
    token: login.data.token,
    body: { action: "create", title: "Glacier day", place_name: "Glacier National Park", lat: 48.7596, lng: -113.787, status: "past", trip_type: "couple", values: ["healthy", "sharing"] },
  });
  assert.equal(created.res.statusCode, 200);
  assert.equal(created.data.trip.title, "Glacier day");
  assert.equal(created.data.trip.trip_type, "couple");

  const list = await call(adventuresHandler, { method: "GET", token: login.data.token });
  assert.equal(list.data.trips.length, 1);
  assert.equal(list.data.trips[0].values.includes("healthy"), true);
});

test("wrong password is rejected and Noah cannot change Sean's password", async () => {
  resetMemoryStore();
  const sean = await store.memberBySlug("sean");
  const noah = await store.memberBySlug("noah");
  await store.setPassword(sean.id, await hashPassword("admin-pass"));
  await store.setPassword(noah.id, await hashPassword("noah-pass"));
  await assert.rejects(() => loginWithPassword("Sean", "nope"), /wrong/);
  const noahLogin = await loginWithPassword("Noah", "noah-pass");
  const denied = await call(handleAuthWrapper, {
    method: "POST",
    token: noahLogin.token,
    body: { action: "set-password", slug: "sean", password: "hijacked" },
  });
  assert.equal(denied.res.statusCode, 403);
});

test("photos stay behind auth and import preview requires a session", async () => {
  resetMemoryStore();
  const photo = await call(photoHandler, { method: "GET", query: { id: 1 } });
  assert.equal(photo.res.statusCode, 401);
  const preview = await call(importHandler, { method: "POST", body: { action: "preview", filename: "a.kml", text: "<kml></kml>" } });
  assert.equal(preview.res.statusCode, 401);
});

test("P.H.E.L.P.S. tags and trip validation", () => {
  assert.deepEqual(cleanValues(["positive", "nope", "sharing", "positive"]), ["positive", "sharing"]);
  assert.equal(tripPatch({}).error, "Give this adventure a title.");
  assert.equal(cleanTripType("couple"), "couple");
  assert.equal(cleanTripType("nope"), null);
  assert.equal(tripPatch({ title: "Default crew" }).patch.trip_type, "all_family");
  assert.equal(tripPatch({ title: "Weekend", trip_type: "weekend_holiday" }).patch.trip_type, "weekend_holiday");
  assert.equal(tripPatch({ title: "Solo later", trip_type: "sean_only" }).patch.trip_type, "sean_only");
  assert.equal(tripPatch({ title: "Legacy solo", trip_type: "solo" }).patch.trip_type, "sean_only");
  assert.equal(tripPatch({ title: "Dad trip", trip_type: "dad_son" }).patch.trip_type, "dad_son");
  assert.equal(tripPatch({ title: "Bad", trip_type: "friends" }).error, "Trip type must be all_family, couple, weekend_holiday, dad_son, mom_son, or sean_only.");
  assert.equal(canEditEntry({ id: 3, role: "member" }, 3), true);
  assert.equal(canEditEntry({ id: 3, role: "member" }, 1), false);
  assert.equal(canEditEntry({ id: 1, role: "admin" }, 3), true);
});

test("session tokens are stored hashed", async () => {
  const token = newSessionToken();
  assert.equal(hashToken(token).length, 64);
  assert.notEqual(hashToken(token), token);
});

test("privacy files keep adventures off the public site", () => {
  const robots = readFileSync(join(root, "robots.txt"), "utf8");
  const sitemap = readFileSync(join(root, "sitemap.xml"), "utf8");
  const home = readFileSync(join(root, "index.html"), "utf8");
  assert.match(robots, /Disallow: \/adventures/);
  assert.equal(sitemap.includes("/adventures"), false);
  assert.equal(home.includes("/adventures"), false);
  const sql = readFileSync(join(root, "supabase/migrations/20261219_adventures.sql"), "utf8");
  assert.match(sql, /adventures_members/);
  assert.match(sql, /adventures-photos/);
  assert.match(sql, /trip_type/);
  const ui = readFileSync(join(root, "adventures/index.html"), "utf8");
  assert.match(ui, /Sean &amp; Tiff/);
  assert.match(ui, /Weekend &amp; Holiday/);
  assert.match(ui, /All Family/);
  assert.match(ui, /id="tripWhatBtn"/);
  assert.match(ui, /id="tripWhoBtn"/);
  assert.match(ui, /id="tripWhenBtn"/);
  assert.equal(ui.includes('id="tripStatusChips"'), false);
  assert.equal(ui.includes('id="tripCrewChips"'), false);
  assert.equal(/password.*=.*['\"][^'\"]+['\"]/i.test(sql), false);
  assert.match(sql, /revoke all on table public.adventures_trips from anon, authenticated/);
});

async function handleAuthWrapper(req, res) {
  return handleAuth(req, res);
}
