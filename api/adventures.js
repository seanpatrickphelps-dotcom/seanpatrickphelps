// GET  /api/adventures                 -> trip list with related counts
// GET  /api/adventures?id=             -> one adventure with memories, photos, itinerary
// GET  /api/adventures?geocode=        -> place search (auth required)
// POST /api/adventures                 -> { action, ... }
import {
  attachPlaceMedia, canEditEntry, canSeeSoloTrips, cleanDate, cleanText, cleanTripType, cleanUrl, decoratePlace, defaultVisitStatus,
  inferLinkKind, isAdmin, json, LINK_KINDS, migrationMessage, placeMediaPatch, placePatch, publicMember, publicPlaceMedia, readBody,
  soloWriteDenied, sortPlaces, sortTripsChronologically, tripCoverPhoto, tripPatch, tripPostcardAddressee, tripVisibleTo, tripYear,
  visibleTrips,
} from "../lib/adventures.js";
import { requireMember } from "../lib/adventures-auth.js";
import { store } from "../lib/adventures-store.js";
import { matchNationalParks } from "../lib/national-parks.js";

export default async function handler(req, res) {
  try {
    const { member } = await requireMember(req);
    if (req.method === "GET") return await getAdventures(req, res, member);
    if (req.method === "POST") return await postAdventures(req, res, member);
    return json(res, 405, { error: "GET or POST only" });
  } catch (err) {
    return json(res, err.status || 500, { error: migrationMessage(err) });
  }
}

function relatedForTripIds(related, tripIds) {
  const ids = new Set((tripIds || []).map((id) => Number(id)));
  const keep = (rows) => (rows || []).filter((row) => ids.has(Number(row.trip_id)));
  return {
    places: keep(related.places),
    memories: keep(related.memories),
    days: keep(related.days),
    photos: keep(related.photos),
    links: keep(related.links),
    placeMedia: keep(related.placeMedia),
    votes: keep(related.votes),
    comments: keep(related.comments),
  };
}

async function getAdventures(req, res, member) {
  if (req.query?.geocode) return geocode(req, res);
  const related = await store.related();
  const members = await store.members();
  const byId = Object.fromEntries(members.map((m) => [m.id, publicMember(m)]));
  if (req.query?.id) {
    const trip = await store.tripById(req.query.id);
    if (!tripVisibleTo(trip, member)) return json(res, 404, { error: "That adventure is not here." });
    return json(res, 200, {
      trip: decorateTrip(trip, relatedForTripIds(related, [trip.id]), byId, member),
      members: members.map(publicMember),
      me: publicMember(member),
      can_see_solo: canSeeSoloTrips(member),
    });
  }
  const visible = visibleTrips(await store.listTrips(), member);
  const scoped = relatedForTripIds(related, visible.map((trip) => trip.id));
  const trips = sortTripsChronologically(visible.map((trip) => decorateTrip(trip, scoped, byId, member, { brief: true })));
  return json(res, 200, {
    trips,
    members: members.map(publicMember),
    me: publicMember(member),
    can_see_solo: canSeeSoloTrips(member),
    national_parks: matchNationalParks(trips),
  });
}

async function visibleTripOr404(id, member, res) {
  const trip = await store.tripById(id);
  if (!tripVisibleTo(trip, member)) {
    json(res, 404, { error: "That adventure is not here." });
    return null;
  }
  return trip;
}

function denySoloWrite(member, tripType, existingTrip, res) {
  if (!soloWriteDenied(member, tripType, existingTrip)) return false;
  json(res, 403, { error: "Sean Only trips stay on Sean's account." });
  return true;
}

function decorateTrip(trip, related, byId, me, { brief = false } = {}) {
  const id = Number(trip.id);
  const places = attachPlaceMedia(
    sortPlaces(related.places.filter((p) => Number(p.trip_id) === id))
      .map((place, index) => decoratePlace(place, trip, index)),
    related.placeMedia || [],
    { previewLimit: brief ? 8 : 0 },
  );
  const memories = related.memories.filter((p) => Number(p.trip_id) === id).map((m) => ({ ...m, author: byId[m.member_id] || null }));
  const days = related.days.filter((p) => Number(p.trip_id) === id).sort((a, b) => a.day_number - b.day_number);
  const photos = related.photos.filter((p) => Number(p.trip_id) === id).map((p) => ({
    id: p.id, trip_id: p.trip_id, member_id: p.member_id, caption: p.caption, created_at: p.created_at,
    author: byId[p.member_id] || null, url: `/api/adventures-photo?id=${p.id}`,
  }));
  const links = related.links.filter((p) => Number(p.trip_id) === id);
  const votes = related.votes.filter((p) => Number(p.trip_id) === id);
  const comments = related.comments.filter((p) => Number(p.trip_id) === id).map((c) => ({ ...c, author: byId[c.member_id] || null }));
  const contributors = [...new Set([
    trip.created_by,
    ...memories.map((m) => m.member_id),
    ...photos.map((p) => p.member_id),
  ].filter(Boolean))];
  const base = {
    ...trip,
    trip_type: cleanTripType(trip.trip_type) || "all_family",
    year: tripYear(trip),
    vote_count: votes.length,
    voted: votes.some((v) => Number(v.member_id) === Number(me.id)),
    voters: votes.map((v) => byId[v.member_id]).filter(Boolean),
    memory_count: memories.length,
    photo_count: photos.length,
    cover_photo: tripCoverPhoto(photos),
    addressee: tripPostcardAddressee(trip),
    contributors: contributors.map((cid) => byId[cid]).filter(Boolean),
    created_by_member: byId[trip.created_by] || null,
    places,
  };
  if (brief) return base;
  return { ...base, memories, days, photos, links, comments };
}

async function postAdventures(req, res, member) {
  const body = readBody(req);
  const action = body.action;
  if (action === "create") {
    const { patch, error } = tripPatch(body);
    if (error) return json(res, 400, { error });
    if (denySoloWrite(member, patch.trip_type, null, res)) return;
    const trip = await store.insertTrip({ ...patch, created_by: member.id });
    if (trip.lat != null && trip.lng != null) {
      await store.insertPlace({
        trip_id: trip.id, name: trip.place_name || trip.title, lat: trip.lat, lng: trip.lng,
        note: null, source: "trip", created_by: member.id,
        visit_status: defaultVisitStatus(trip.status), sort_order: 1,
      });
    }
    return json(res, 200, { trip });
  }
  if (action === "update") {
    const trip = await visibleTripOr404(body.id, member, res);
    if (!trip) return;
    const { patch, error } = tripPatch(body, { partial: true });
    if (error) return json(res, 400, { error });
    if (denySoloWrite(member, patch.trip_type, trip, res)) return;
    const saved = await store.updateTrip(trip.id, patch);
    return json(res, 200, { trip: saved });
  }
  if (action === "delete") {
    const trip = await visibleTripOr404(body.id, member, res);
    if (!trip) return;
    if (!isAdmin(member) && Number(trip.created_by) !== Number(member.id)) {
      return json(res, 403, { error: "Only Sean or Tiffany can delete someone else's adventure." });
    }
    await store.deleteTrip(trip.id);
    return json(res, 200, { ok: true });
  }
  if (action === "graduate") {
    const trip = await visibleTripOr404(body.id, member, res);
    if (!trip) return;
    const saved = await store.updateTrip(trip.id, {
      status: "past",
      start_date: cleanDate(body.start_date) || trip.start_date,
      end_date: cleanDate(body.end_date) || trip.end_date,
      updated_at: new Date().toISOString(),
    });
    return json(res, 200, { trip: saved });
  }
  if (action === "memory") {
    const trip = await visibleTripOr404(body.trip_id, member, res);
    if (!trip) return;
    const text = cleanText(body.body, 4000);
    if (!text) return json(res, 400, { error: "Write a memory first." });
    if (body.id) {
      const existing = await store.memoryById(body.id);
      if (!existing) return json(res, 404, { error: "That memory is gone." });
      if (!(await visibleTripOr404(existing.trip_id, member, res))) return;
      if (!canEditEntry(member, existing.member_id)) return json(res, 403, { error: "You can edit your own memories." });
      return json(res, 200, { memory: await store.updateMemory(existing.id, { body: text }) });
    }
    const memory = await store.insertMemory({ trip_id: trip.id, member_id: member.id, body: text });
    return json(res, 200, { memory });
  }
  if (action === "delete-memory") {
    const existing = await store.memoryById(body.id);
    if (!existing) return json(res, 404, { error: "That memory is gone." });
    if (!(await visibleTripOr404(existing.trip_id, member, res))) return;
    if (!canEditEntry(member, existing.member_id)) return json(res, 403, { error: "You can delete your own memories." });
    await store.deleteMemory(existing.id);
    return json(res, 200, { ok: true });
  }
  if (action === "day") {
    const trip = await visibleTripOr404(body.trip_id, member, res);
    if (!trip) return;
    const day_number = Number(body.day_number);
    if (!Number.isInteger(day_number) || day_number < 1 || day_number > 60) return json(res, 400, { error: "Day number must be 1 to 60." });
    const day = await store.upsertDay({
      trip_id: trip.id, day_number, day_date: cleanDate(body.day_date),
      title: cleanText(body.title, 160), notes: cleanText(body.notes, 4000),
    });
    return json(res, 200, { day });
  }
  if (action === "delete-day") {
    const day = await store.dayById(body.id);
    if (!day) return json(res, 404, { error: "That itinerary day is gone." });
    if (!(await visibleTripOr404(day.trip_id, member, res))) return;
    await store.deleteDay(day.id);
    return json(res, 200, { ok: true });
  }
  if (action === "link") {
    const trip = await visibleTripOr404(body.trip_id, member, res);
    if (!trip) return;
    const url = cleanUrl(body.url);
    if (!url) return json(res, 400, { error: "Paste a full http(s) link." });
    const kind = LINK_KINDS.includes(body.kind) ? body.kind : inferLinkKind(url);
    const link = await store.insertLink({
      trip_id: trip.id, member_id: member.id, kind, url, title: cleanText(body.title, 160),
    });
    return json(res, 200, { link });
  }
  if (action === "delete-link") {
    const link = await store.linkById(body.id);
    if (!link) return json(res, 404, { error: "That link is gone." });
    if (!(await visibleTripOr404(link.trip_id, member, res))) return;
    if (!canEditEntry(member, link.member_id)) return json(res, 403, { error: "You can remove your own links." });
    await store.deleteLink(link.id);
    return json(res, 200, { ok: true });
  }
  if (action === "vote") {
    const trip = await visibleTripOr404(body.trip_id, member, res);
    if (!trip) return;
    const result = await store.toggleVote(trip.id, member.id);
    return json(res, 200, result);
  }
  if (action === "comment") {
    const trip = await visibleTripOr404(body.trip_id, member, res);
    if (!trip) return;
    const text = cleanText(body.body, 2000);
    if (!text) return json(res, 400, { error: "Write a comment first." });
    const comment = await store.insertComment({ trip_id: trip.id, member_id: member.id, body: text });
    return json(res, 200, { comment });
  }
  if (action === "delete-comment") {
    const comment = await store.commentById(body.id);
    if (!comment) return json(res, 404, { error: "That comment is gone." });
    if (!(await visibleTripOr404(comment.trip_id, member, res))) return;
    if (!canEditEntry(member, comment.member_id)) return json(res, 403, { error: "You can delete your own comments." });
    await store.deleteComment(comment.id);
    return json(res, 200, { ok: true });
  }
  if (action === "place") {
    const trip = await visibleTripOr404(body.trip_id, member, res);
    if (!trip) return;
    const { patch, error } = placePatch({
      ...body,
      name: body.name || trip.title,
      visit_status: body.visit_status || defaultVisitStatus(trip.status),
      source: body.source || "manual",
    });
    if (error) return json(res, 400, { error });
    const existing = ((await store.related()).places || []).filter((p) => Number(p.trip_id) === Number(trip.id));
    const place = await store.insertPlace({
      trip_id: trip.id, ...patch, created_by: member.id,
      sort_order: patch.sort_order ?? existing.length + 1,
    });
    if (trip.lat == null) await store.updateTrip(trip.id, { lat: place.lat, lng: place.lng, place_name: trip.place_name || place.name, updated_at: new Date().toISOString() });
    return json(res, 200, { place: decoratePlace(place, trip, existing.length) });
  }
  if (action === "update-place") {
    const existing = await store.placeById(body.id);
    if (!existing) return json(res, 404, { error: "That stop is gone." });
    const trip = await visibleTripOr404(existing.trip_id, member, res);
    if (!trip) return;
    const { patch, error } = placePatch(body, { partial: true });
    if (error) return json(res, 400, { error });
    const place = await store.updatePlace(existing.id, patch);
    return json(res, 200, { place: decoratePlace(place, trip) });
  }
  if (action === "delete-place") {
    const existing = await store.placeById(body.id);
    if (!existing) return json(res, 404, { error: "That stop is gone." });
    if (!(await visibleTripOr404(existing.trip_id, member, res))) return;
    await store.deletePlace(existing.id);
    return json(res, 200, { ok: true });
  }
  if (action === "place-media") {
    const place = await store.placeById(body.place_id);
    if (!place) return json(res, 404, { error: "That stop is gone." });
    const trip = await visibleTripOr404(place.trip_id, member, res);
    if (!trip) return;
    const { patch, error } = placeMediaPatch(body);
    if (error) return json(res, 400, { error });
    const saved = await store.insertPlaceMedia({
      trip_id: trip.id,
      place_id: place.id,
      member_id: member.id,
      ...patch,
    });
    return json(res, 200, { media: publicPlaceMedia(saved) });
  }
  if (action === "delete-place-media") {
    const existing = await store.placeMediaById(body.id);
    if (!existing) return json(res, 404, { error: "That pin photo is gone." });
    if (!(await visibleTripOr404(existing.trip_id, member, res))) return;
    if (!canEditEntry(member, existing.member_id)) return json(res, 403, { error: "You can remove your own pin photos." });
    await store.deletePlaceMedia(existing.id);
    return json(res, 200, { ok: true });
  }
  return json(res, 400, { error: "Unknown action." });
}

async function geocode(req, res) {
  const q = cleanText(req.query.geocode, 200);
  if (!q) return json(res, 400, { error: "Type a place to search." });
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=${encodeURIComponent(q)}`;
  const r = await fetch(url, { headers: { "User-Agent": "PhelpsAdventures/1.0 (seanpatrickphelps.com/adventures)" } });
  if (!r.ok) return json(res, 502, { error: "Place search is unavailable right now." });
  const rows = await r.json();
  return json(res, 200, {
    results: (rows || []).map((row) => ({
      name: row.display_name, lat: Number(row.lat), lng: Number(row.lon),
    })),
  });
}
