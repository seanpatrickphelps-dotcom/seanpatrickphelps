const VALUES = [
  { key: "positive", letter: "P", label: "Positive & Playful" },
  { key: "healthy", letter: "H", label: "Healthy & Happy" },
  { key: "encouragement", letter: "E", label: "Encouragement & Experiences" },
  { key: "love", letter: "L", label: "Love & Leadership" },
  { key: "passionate", letter: "P", label: "Passionate & Philanthropic" },
  { key: "sharing", letter: "S", label: "Sharing & Silly" },
];
const FAMILY = ["Sean", "Tiffany", "Noah", "Luca", "Ezra"];
const STATUS_LABEL = { past: "Past", upcoming: "Upcoming", idea: "Dream" };
const CREW_LABEL = { all_family: "All Family", couple: "Sean & Tiff", weekend_holiday: "Weekend & Holiday" };
const VISIT_LABEL = { visited: "Visited", planned: "Want to Go", favorite: "Favorite" };

const state = {
  me: null,
  members: [],
  trips: [],
  parks: { total: 63, visited_count: 0, parks: [] },
  tab: "map",
  value: "",
  crew: "",
  mapMode: "trips",
  pinStatus: { visited: true, favorite: true, planned: true },
  expandedTripId: null,
  trip: null,
  map: null,
  markers: [],
  route: null,
  pendingLatLng: null,
  importPins: [],
  importGroups: [],
  editingId: null,
};

const $ = (id) => document.getElementById(id);

async function api(path, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (opts.body && !(opts.body instanceof FormData) && !headers["Content-Type"]) headers["Content-Type"] = "application/json";
  const r = await fetch(path, { credentials: "include", ...opts, headers });
  const type = r.headers.get("content-type") || "";
  const data = type.includes("application/json") ? await r.json() : null;
  if (!r.ok) {
    const err = new Error((data && data.error) || "Request failed");
    err.status = r.status;
    err.data = data;
    throw err;
  }
  return data;
}

function showLogin(extra = {}) {
  $("loginView").classList.remove("hidden");
  $("appView").classList.add("hidden");
  $("showBoot").classList.toggle("hidden", !extra.bootstrap && !extra.needs_setup);
}

function showApp() {
  $("loginView").classList.add("hidden");
  $("appView").classList.remove("hidden");
  $("whoName").textContent = state.me.display_name;
  state.expandedTripId = null;
  renderValues();
  fillMemberFilter();
  ensureMap();
  refresh();
}

function renderLoginNames() {
  $("loginNames").innerHTML = FAMILY.map((name) => `<button type="button" data-name="${name}">${name}</button>`).join("");
  $("loginNames").onclick = (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;
    $("loginName").value = btn.dataset.name;
    [...$("loginNames").children].forEach((b) => b.classList.toggle("on", b === btn));
    $("loginPass").focus();
  };
}

function renderValues() {
  $("valueBar").innerHTML = VALUES.map((v) => `<button class="chip${state.value === v.key ? " on" : ""}" data-value="${v.key}" type="button"><b>${v.letter}</b>${v.label}</button>`).join("");
  $("editValues").innerHTML = VALUES.map((v) => `<button class="chip" data-value="${v.key}" type="button"><b>${v.letter}</b>${v.label}</button>`).join("");
}

function fillMemberFilter() {
  $("filterMember").innerHTML = `<option value="">Anyone</option>` + state.members.map((m) => `<option value="${m.id}">${m.display_name}</option>`).join("");
}

async function boot() {
  renderLoginNames();
  renderValues();
  try {
    const data = await api("/api/adventures-auth");
    state.me = data.member;
    state.members = data.members || [];
    showApp();
  } catch (err) {
    showLogin(err.data || {});
  }
}

$("loginBtn").onclick = async () => {
  $("loginErr").textContent = "";
  try {
    const data = await api("/api/adventures-auth", { method: "POST", body: JSON.stringify({ action: "login", name: $("loginName").value, password: $("loginPass").value }) });
    state.me = data.member;
    const me = await api("/api/adventures-auth");
    state.members = me.members || [];
    showApp();
  } catch (err) {
    $("loginErr").textContent = err.message;
  }
};
$("loginPass").addEventListener("keydown", (e) => { if (e.key === "Enter") $("loginBtn").click(); });
$("showBoot").onclick = () => {
  $("bootstrapBox").classList.remove("hidden");
  $("bootFields").innerHTML = FAMILY.map((name) => `<label class="f">${name}</label><input data-boot="${name.toLowerCase()}" type="password" placeholder="${name}'s password">`).join("");
};
$("bootBtn").onclick = async () => {
  $("loginErr").textContent = "";
  const passwords = {};
  document.querySelectorAll("[data-boot]").forEach((input) => { if (input.value) passwords[input.dataset.boot] = input.value; });
  try {
    await api("/api/adventures-auth", { method: "POST", body: JSON.stringify({ action: "bootstrap", secret: $("bootSecret").value, passwords }) });
    $("loginErr").textContent = "Passwords saved. Sign in with your name.";
    $("bootstrapBox").classList.add("hidden");
  } catch (err) {
    $("loginErr").textContent = err.message;
  }
};
$("logoutBtn").onclick = async () => {
  await api("/api/adventures-auth", { method: "POST", body: JSON.stringify({ action: "logout" }) }).catch(() => {});
  state.me = null;
  state.expandedTripId = null;
  closeDrawer();
  showLogin();
};

$("tabs").onclick = (e) => {
  const btn = e.target.closest("button");
  if (!btn) return;
  state.tab = btn.dataset.tab;
  [...$("tabs").children].forEach((b) => b.classList.toggle("on", b === btn));
  document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("on", p.id === `panel-${state.tab}`));
  if (state.tab === "map") setTimeout(() => state.map && state.map.invalidateSize(), 50);
};
$("valueBar").onclick = (e) => {
  const btn = e.target.closest("[data-value]");
  if (!btn) return;
  state.value = state.value === btn.dataset.value ? "" : btn.dataset.value;
  renderValues();
  renderAll();
};
["filterStatus", "filterYear", "filterMember"].forEach((id) => { $(id).onchange = renderAll; });
$("crewPills").onclick = (e) => {
  const btn = e.target.closest("[data-crew]");
  if (!btn) return;
  state.crew = btn.dataset.crew;
  [...$("crewPills").children].forEach((b) => b.classList.toggle("on", b === btn));
  renderAll();
};
$("mapModes").onclick = (e) => {
  const btn = e.target.closest("[data-mode]");
  if (!btn) return;
  state.mapMode = btn.dataset.mode;
  state.expandedTripId = null;
  [...$("mapModes").children].forEach((b) => b.classList.toggle("on", b === btn));
  renderAll();
};
$("pinFilters").onclick = (e) => {
  const btn = e.target.closest("[data-pin-status]");
  if (!btn) return;
  const key = btn.dataset.pinStatus;
  state.pinStatus[key] = !state.pinStatus[key];
  btn.classList.toggle("on", state.pinStatus[key]);
  renderAll();
};
$("resetMap").onclick = () => {
  state.expandedTripId = null;
  renderAll();
};
$("openExpandedTrip").onclick = () => {
  if (state.expandedTripId) openTrip(state.expandedTripId);
};

function filteredTrips() {
  const status = $("filterStatus").value;
  const year = $("filterYear").value;
  const member = $("filterMember").value;
  return state.trips.filter((t) => {
    if (status && t.status !== status) return false;
    if (year && String(t.year || "") !== year) return false;
    if (state.crew && (t.trip_type || "all_family") !== state.crew) return false;
    if (state.value && !(t.values || []).includes(state.value)) return false;
    if (member && !(t.contributors || []).some((c) => String(c.id) === member) && String(t.created_by) !== member) return false;
    return true;
  });
}

async function refresh() {
  const data = await api("/api/adventures");
  state.trips = data.trips || [];
  state.members = data.members || state.members;
  state.parks = data.national_parks || state.parks;
  const years = [...new Set(state.trips.map((t) => t.year).filter(Boolean))].sort((a, b) => b - a);
  $("filterYear").innerHTML = `<option value="">Any year</option>` + years.map((y) => `<option value="${y}">${y}</option>`).join("");
  $("importTrip").innerHTML = `<option value="">Create a trip for each pin</option>` + state.trips.map((t) => `<option value="${t.id}">${t.title}</option>`).join("");
  renderAll();
}

function renderAll() {
  renderMap();
  renderTripList();
  renderParkList();
  renderCards("scrapbookCards", filteredTrips().filter((t) => t.status === "past" || $("filterStatus").value));
  renderPlan();
  renderFamily();
}

function renderTripList() {
  const trips = filteredTrips();
  $("tripList").classList.toggle("hidden", state.mapMode === "parks");
  $("tripList").innerHTML = trips.length ? trips.map((t) => `
    <button class="trip-row" data-expand="${t.id}" type="button">
      <span><b>${esc(t.title)}</b><br><span class="hint">${esc(t.place_name || "Place TBD")} · ${stopCountLabel(t)}</span></span>
      <span class="status ${t.status}">${STATUS_LABEL[t.status]}</span>
    </button>`).join("") : `<p class="hint">No adventures match these filters yet.</p>`;
  $("tripList").onclick = (e) => {
    const btn = e.target.closest("[data-expand]");
    if (btn) expandTrip(btn.dataset.expand);
  };
}

function stopCountLabel(trip) {
  const n = (trip.places || []).length;
  return n === 1 ? "1 stop" : `${n} stops`;
}

function renderParkList() {
  const parks = state.parks.parks || [];
  $("parkBanner").classList.toggle("hidden", state.mapMode !== "parks");
  $("parkList").classList.toggle("hidden", state.mapMode !== "parks");
  $("pinFilters").classList.toggle("hidden", state.mapMode !== "pins");
  $("parkCount").textContent = `${state.parks.visited_count || 0} / ${state.parks.total || 63} National Parks`;
  $("parkList").innerHTML = parks.map((p) => `
    <div class="park-row${p.visited ? " visited" : p.planned ? " planned" : ""}">
      <span><b>${esc(p.name)}</b><br><span class="hint">${esc(p.state)}</span></span>
      <span>${p.visited ? (p.favorite ? "Favorite" : "Visited") : p.planned ? "Want to Go" : "Still to go"}</span>
    </div>`).join("");
}

function tripCard(t, extra = "") {
  return `<button class="card" data-open="${t.id}" type="button">
    <span class="status ${t.status}">${STATUS_LABEL[t.status]}</span>
    <span class="crew ${t.trip_type || "all_family"}">${CREW_LABEL[t.trip_type] || CREW_LABEL.all_family}</span>
    <h3>${esc(t.title)}</h3>
    <p>${esc(t.place_name || "Place TBD")}${t.year ? " · " + t.year : ""}</p>
    <p>${esc(t.summary || "")}</p>
    <div class="meta"><span>${t.memory_count || 0} memories</span><span>${t.photo_count || 0} photos</span><span>${heartLabel(t.vote_count)}</span></div>
    ${extra}
  </button>`;
}

function renderCards(id, trips) {
  $(id).innerHTML = trips.length ? trips.map((t) => tripCard(t)).join("") : `<p class="hint">No adventures match these filters yet.</p>`;
  $(id).onclick = (e) => { const btn = e.target.closest("[data-open]"); if (btn) openTrip(btn.dataset.open, { expand: true }); };
}

function renderPlan() {
  const trips = filteredTrips().filter((t) => t.status !== "past").sort((a, b) => (b.vote_count || 0) - (a.vote_count || 0));
  $("planCards").innerHTML = trips.length ? trips.map((t) => tripCard(t, `<div class="row" style="margin-top:10px"><span class="heart${t.voted ? " on" : ""}">♥ ${t.vote_count || 0}</span></div>`)).join("") : `<p class="hint">No upcoming or dream trips yet. Add one, or import Google saved places.</p>`;
  $("planCards").onclick = (e) => { const btn = e.target.closest("[data-open]"); if (btn) openTrip(btn.dataset.open, { expand: true }); };
}

function renderFamily() {
  const admin = state.me?.role === "admin";
  $("familyHint").textContent = admin
    ? "You can set or reset anyone's password. Passwords are stored hashed."
    : "You can change your own password here.";
  $("familyList").innerHTML = state.members.map((m) => `
    <div class="memory">
      <b>${esc(m.display_name)}</b> · ${m.role}${m.has_password ? "" : " · password not set"}
      ${(admin || m.slug === state.me.slug) ? `<div class="row" style="margin-top:8px"><input data-pass="${m.slug}" type="password" placeholder="New password"><button class="btn sm" data-savepass="${m.slug}" type="button">Save</button></div>` : ""}
    </div>`).join("");
  $("familyList").onclick = async (e) => {
    const btn = e.target.closest("[data-savepass]");
    if (!btn) return;
    const input = document.querySelector(`[data-pass="${btn.dataset.savepass}"]`);
    try {
      await api("/api/adventures-auth", { method: "POST", body: JSON.stringify({ action: "set-password", slug: btn.dataset.savepass, password: input.value }) });
      input.value = "";
      alert("Password saved.");
    } catch (err) { alert(err.message); }
  };
}

function ensureMap() {
  if (state.map) return;
  state.map = L.map("map", { worldCopyJump: true, minZoom: 0 }).setView([20, 0], 2);
  L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}", {
    attribution: "Tiles &copy; Esri",
    maxZoom: 19,
  }).addTo(state.map);
  state.map.on("click", (e) => {
    if (!$("editModal").classList.contains("on")) return;
    state.pendingLatLng = e.latlng;
    $("latInput").value = e.latlng.lat.toFixed(5);
    $("lngInput").value = e.latlng.lng.toFixed(5);
  });
  setTimeout(() => state.map.invalidateSize(), 80);
  window.addEventListener("resize", () => state.map && state.map.invalidateSize());
}

function pinColor(status) {
  return status === "past" ? "#4E7B53" : status === "upcoming" ? "#347f9e" : "#B0542F";
}

function visitStatus(place, trip) {
  return place?.visit_status || (trip?.status === "past" ? "visited" : "planned");
}

function tripStops(trip) {
  const places = [...(trip.places || [])].filter((p) => p.lat != null && p.lng != null);
  if (places.length) return places;
  if (trip.lat != null && trip.lng != null) {
    return [{ id: `trip-${trip.id}`, name: trip.place_name || trip.title, lat: trip.lat, lng: trip.lng, note: trip.summary || "", source: "trip", visit_status: trip.status === "past" ? "visited" : "planned" }];
  }
  return [];
}

function clearMapLayers() {
  state.markers.forEach((m) => m.remove());
  state.markers = [];
  if (state.route) {
    state.route.remove();
    state.route = null;
  }
}

function addMarker(lat, lng, icon, tooltip, onClick, popup) {
  const marker = L.marker([lat, lng], { icon }).addTo(state.map);
  if (tooltip) marker.bindTooltip(tooltip);
  if (popup) marker.bindPopup(popup);
  if (onClick) marker.on("click", onClick);
  state.markers.push(marker);
  return marker;
}

function stopPopup(trip, stop, index) {
  return `<b>${index ? index + ". " : ""}${esc(stop.name)}</b><br>${esc(stop.note || "No note yet.")}<br><span class="hint">${esc(VISIT_LABEL[visitStatus(stop, trip)] || "Visited")} · ${esc(stop.source || "manual")} · ${esc(trip.title)}</span>`;
}

function renderMap() {
  if (!state.map) return;
  clearMapLayers();
  $("resetMap").classList.toggle("hidden", !state.expandedTripId);
  $("openExpandedTrip").classList.toggle("hidden", !state.expandedTripId);
  $("resetMap").textContent = state.mapMode === "trips" ? "Back to all trips" : "Reset view";
  updateLegend();
  if (state.expandedTripId) return renderExpandedTrip();
  if (state.mapMode === "pins") return renderAllPins();
  if (state.mapMode === "parks") return renderParkPins();
  renderTripPins();
}

function updateLegend() {
  if (state.mapMode === "pins" || state.expandedTripId) {
    $("mapLegend").innerHTML = `
      <span><i class="dot visited"></i>Visited</span>
      <span><i class="dot favorite"></i>Favorite</span>
      <span><i class="dot planned"></i>Want to Go</span>`;
    return;
  }
  if (state.mapMode === "parks") {
    $("mapLegend").innerHTML = `
      <span><i class="dot visited"></i>Visited park</span>
      <span><i class="dot planned"></i>Want to Go</span>
      <span><i class="dot" style="background:#fff;border:1px solid #8d9398"></i>Still to go</span>`;
    return;
  }
  $("mapLegend").innerHTML = `
    <span><i class="dot past"></i>Past Adventures</span>
    <span><i class="dot upcoming"></i>Upcoming / Planned</span>
    <span><i class="dot idea"></i>Dream / Bucket List</span>
    <span><i class="pin-sample all_family"></i>All Family</span>
    <span><i class="pin-sample couple"></i>Sean &amp; Tiff</span>
    <span><i class="pin-sample weekend_holiday"></i>Weekend &amp; Holiday</span>`;
}

function renderTripPins() {
  const bounds = [];
  filteredTrips().forEach((trip) => {
    const stop = tripStops(trip)[0];
    const lat = trip.lat ?? stop?.lat;
    const lng = trip.lng ?? stop?.lng;
    if (lat == null || lng == null) return;
    const crew = trip.trip_type || "all_family";
    const color = pinColor(trip.status);
    const html = crew === "couple" ? `<span style="color:${color}">♥</span>` : `<span style="background:${color}"></span>`;
    addMarker(lat, lng, L.divIcon({ className: `map-pin ${crew}`, html, iconSize: [22, 22], iconAnchor: [11, 11] }), `${trip.title} · ${CREW_LABEL[crew] || CREW_LABEL.all_family}`, () => expandTrip(trip.id));
    bounds.push([lat, lng]);
  });
  if (bounds.length) fitPins(bounds, 6);
}

function renderExpandedTrip() {
  const trip = state.trips.find((t) => Number(t.id) === Number(state.expandedTripId)) || state.trip;
  if (!trip) return renderTripPins();
  const stops = tripStops(trip);
  const bounds = [];
  stops.forEach((stop, i) => {
    const status = visitStatus(stop, trip);
    addMarker(
      stop.lat, stop.lng,
      L.divIcon({ className: `stop-pin ${status}`, html: `<span>${i + 1}</span>`, iconSize: [24, 24], iconAnchor: [12, 12] }),
      `${i + 1}. ${stop.name}`,
      null,
      stopPopup(trip, stop, i + 1),
    );
    bounds.push([stop.lat, stop.lng]);
  });
  if (stops.length > 1) {
    state.route = L.polyline(stops.map((s) => [s.lat, s.lng]), { color: "#B0542F", weight: 2, dashArray: "6 8", opacity: 0.7 }).addTo(state.map);
  }
  if (bounds.length) fitPins(bounds, stops.length === 1 ? 10 : 12, true, state.map.getSize().x < 520 ? 36 : 30);
}

function renderAllPins() {
  const bounds = [];
  filteredTrips().forEach((trip) => {
    tripStops(trip).forEach((stop) => {
      const status = visitStatus(stop, trip);
      if (!state.pinStatus[status]) return;
      addMarker(
        stop.lat, stop.lng,
        L.divIcon({ className: `status-pin ${status}`, html: `<span></span>`, iconSize: [22, 22], iconAnchor: [11, 11] }),
        `${stop.name} · ${trip.title}`,
        () => expandTrip(trip.id),
        stopPopup(trip, stop),
      );
      bounds.push([stop.lat, stop.lng]);
    });
  });
  if (bounds.length) fitPins(bounds, 6);
}

function renderParkPins() {
  const bounds = [];
  (state.parks.parks || []).forEach((park) => {
    const kind = park.visited ? "visited" : park.planned ? "planned" : "open";
    addMarker(
      park.lat, park.lng,
      L.divIcon({ className: `park-pin ${kind}`, html: `<span></span>`, iconSize: [16, 16], iconAnchor: [8, 8] }),
      `${park.full_name} · ${park.visited ? "Visited" : park.planned ? "Want to Go" : "Still to go"}`,
      park.trip_ids?.[0] ? () => expandTrip(park.trip_ids[0]) : null,
    );
    bounds.push([park.lat, park.lng]);
  });
  state.map.fitBounds([[18.2, -161.0], [71.5, -66.0]], { padding: [18, 18], maxZoom: 4 });
}

function fitPins(bounds, maxZoom = 6, smooth = false, padOverride) {
  const narrow = state.map.getSize().x < 520;
  const pad = padOverride ?? (narrow ? 10 : 30);
  const opts = { padding: [pad, pad], maxZoom };
  if (smooth && state.map.flyToBounds) state.map.flyToBounds(bounds, { ...opts, duration: 0.7 });
  else state.map.fitBounds(bounds, opts);
  if (maxZoom <= 6) {
    const view = state.map.getBounds().pad(-0.04);
    const clipped = bounds.some(([lat, lng]) => !view.contains([lat, lng]));
    if (clipped) state.map.setView([18, 12], 0);
  }
}

function expandTrip(id) {
  state.expandedTripId = id;
  state.mapMode = "trips";
  [...$("mapModes").children].forEach((b) => b.classList.toggle("on", b.dataset.mode === "trips"));
  state.tab = "map";
  [...$("tabs").children].forEach((b) => b.classList.toggle("on", b.dataset.tab === "map"));
  document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("on", p.id === "panel-map"));
  setTimeout(() => state.map && state.map.invalidateSize(), 50);
  renderMap();
}

async function openTrip(id, opts = {}) {
  const data = await api("/api/adventures?id=" + id);
  state.trip = data.trip;
  if (opts.expand) expandTrip(data.trip.id);
  const t = data.trip;
  $("drawer").innerHTML = `
    <div class="drawer-head">
      <div>
        <span class="status ${t.status}">${STATUS_LABEL[t.status]}</span>
        <span class="crew ${t.trip_type || "all_family"}">${CREW_LABEL[t.trip_type] || CREW_LABEL.all_family}</span>
        <h2>${esc(t.title)}</h2>
        <p class="hint">${esc(t.place_name || "")}${t.start_date ? " · " + t.start_date : ""}${t.target_season ? " · " + t.target_season : ""}${t.year ? " · " + t.year : ""}</p>
      </div>
      <button class="btn sm ghost" id="closeDrawer" type="button">Close</button>
    </div>
    <div class="row">
      ${(t.values || []).map((key) => { const v = VALUES.find((x) => x.key === key); return v ? `<span class="chip"><b>${v.letter}</b>${v.label}</span>` : ""; }).join("")}
    </div>
    <p>${esc(t.summary || "")}</p>
    ${t.highlights ? `<p class="hint">${esc(t.highlights)}</p>` : ""}
    <div class="row">
      <button class="btn sm" id="editTrip" type="button">Edit</button>
      ${t.status !== "past" ? `<button class="btn sm zion" id="gradTrip" type="button">Graduate to Past</button>` : ""}
      ${t.status !== "past" ? `<button class="heart${t.voted ? " on" : ""}" id="voteTrip" type="button">♥ ${t.vote_count || 0}</button>` : ""}
      <button class="btn sm ghost" id="deleteTrip" type="button">Delete</button>
    </div>
    <div class="section"><h3>Stops</h3>
      ${(t.places || []).map((p, i) => `
        <div class="stop-card" data-stop="${p.id}">
          <b>${i + 1}. ${esc(p.name)}</b>
          <p class="hint">${esc(p.note || "No note")} · ${esc(p.source || "manual")} · ${Number(p.lat).toFixed(4)}, ${Number(p.lng).toFixed(4)}</p>
          <div class="row">
            <button class="chip${visitStatus(p, t) === "visited" ? " on" : ""}" data-stop-status="visited" data-id="${p.id}" type="button">Visited</button>
            <button class="chip${visitStatus(p, t) === "favorite" ? " on" : ""}" data-stop-status="favorite" data-id="${p.id}" type="button">Favorite</button>
            <button class="chip${visitStatus(p, t) === "planned" ? " on" : ""}" data-stop-status="planned" data-id="${p.id}" type="button">Want to Go</button>
            <button class="btn sm ghost" data-edit-stop="${p.id}" type="button">Edit</button>
            <button class="btn sm ghost" data-delete-stop="${p.id}" type="button">Remove</button>
          </div>
          <div class="hidden" data-stop-edit="${p.id}">
            <input data-stop-name="${p.id}" value="${esc(p.name)}">
            <textarea data-stop-note="${p.id}" placeholder="Note">${esc(p.note || "")}</textarea>
            <div class="grid2"><input data-stop-lat="${p.id}" value="${p.lat}"><input data-stop-lng="${p.id}" value="${p.lng}"></div>
            <button class="btn sm" data-save-stop="${p.id}" type="button">Save stop</button>
          </div>
        </div>`).join("") || `<p class="hint">No stop pins yet. Add the places from this trip.</p>`}
      <input id="stopName" placeholder="Stop name">
      <input id="stopNote" placeholder="Note">
      <div class="row">
        <input class="grow" id="stopPlace" placeholder="Search a place">
        <button class="btn sm ghost" id="searchStop" type="button">Search</button>
      </div>
      <div id="stopResults"></div>
      <div class="grid2"><input id="stopLat" placeholder="Latitude" inputmode="decimal"><input id="stopLng" placeholder="Longitude" inputmode="decimal"></div>
      <select id="stopStatus">
        <option value="visited">Visited</option>
        <option value="favorite">Favorite</option>
        <option value="planned">Want to Go</option>
      </select>
      <button class="btn sm" id="saveStop" type="button">Add stop pin</button>
    </div>
    <div class="section"><h3>Family memories</h3>
      ${(t.memories || []).map((m) => `<div class="memory"><b>${esc(m.author?.display_name || "Family")}</b><p>${esc(m.body)}</p></div>`).join("") || `<p class="hint">No memories yet.</p>`}
      <textarea id="memoryBody" placeholder="A favorite moment from ${esc(state.me.display_name)}"></textarea>
      <button class="btn sm" id="saveMemory" type="button">Add my memory</button>
    </div>
    <div class="section"><h3>Itinerary</h3>
      ${t.itinerary_doc_url ? `<p><a href="${esc(t.itinerary_doc_url)}" target="_blank" rel="noopener">Open itinerary doc</a></p>` : ""}
      ${(t.days || []).map((d) => `<div class="memory"><b>Day ${d.day_number}${d.title ? " · " + esc(d.title) : ""}</b><p>${esc(d.notes || "")}</p></div>`).join("")}
      <div class="grid2"><input id="dayNum" placeholder="Day #" inputmode="numeric"><input id="dayTitle" placeholder="Day title"></div>
      <textarea id="dayNotes" placeholder="What happens this day"></textarea>
      <button class="btn sm" id="saveDay" type="button">Save day</button>
    </div>
    <div class="section"><h3>Photos</h3>
      <div class="photos">${(t.photos || []).map((p) => `<figure><img src="${p.url}" alt="${esc(p.caption || "Trip photo")}"><figcaption>${esc(p.caption || "")} · ${esc(p.author?.display_name || "")}</figcaption></figure>`).join("")}</div>
      <input id="photoFile" type="file" accept="image/*">
      <input id="photoCaption" placeholder="Caption">
      <button class="btn sm" id="savePhoto" type="button">Upload photo</button>
    </div>
    <div class="section"><h3>Albums & videos</h3>
      ${(t.links || []).map((l) => `<p><a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.title || l.url)}</a></p>`).join("")}
      <input id="linkUrl" placeholder="Google Photos, Drive, or YouTube link">
      <input id="linkTitle" placeholder="Title">
      <button class="btn sm" id="saveLink" type="button">Add link</button>
    </div>
    ${t.status !== "past" ? `<div class="section"><h3>Planning comments</h3>
      ${(t.comments || []).map((c) => `<div class="comment"><b>${esc(c.author?.display_name || "")}</b><p>${esc(c.body)}</p></div>`).join("")}
      <textarea id="commentBody" placeholder="A thought about this trip"></textarea>
      <button class="btn sm" id="saveComment" type="button">Comment</button>
    </div>` : ""}
  `;
  $("drawer").classList.add("on");
  $("backdrop").classList.add("on");
  $("closeDrawer").onclick = closeDrawer;
  $("editTrip").onclick = () => openEditor(t);
  if ($("gradTrip")) $("gradTrip").onclick = async () => { await api("/api/adventures", { method: "POST", body: JSON.stringify({ action: "graduate", id: t.id }) }); await refresh(); openTrip(t.id); };
  if ($("voteTrip")) $("voteTrip").onclick = async () => { await api("/api/adventures", { method: "POST", body: JSON.stringify({ action: "vote", trip_id: t.id }) }); await refresh(); openTrip(t.id); };
  $("deleteTrip").onclick = async () => {
    if (!confirm("Delete this adventure?")) return;
    try { await api("/api/adventures", { method: "POST", body: JSON.stringify({ action: "delete", id: t.id }) }); closeDrawer(); refresh(); }
    catch (err) { alert(err.message); }
  };
  $("saveMemory").onclick = async () => {
    await api("/api/adventures", { method: "POST", body: JSON.stringify({ action: "memory", trip_id: t.id, body: $("memoryBody").value }) });
    openTrip(t.id); refresh();
  };
  $("saveDay").onclick = async () => {
    await api("/api/adventures", { method: "POST", body: JSON.stringify({ action: "day", trip_id: t.id, day_number: $("dayNum").value, title: $("dayTitle").value, notes: $("dayNotes").value }) });
    openTrip(t.id);
  };
  $("saveLink").onclick = async () => {
    await api("/api/adventures", { method: "POST", body: JSON.stringify({ action: "link", trip_id: t.id, url: $("linkUrl").value, title: $("linkTitle").value }) });
    openTrip(t.id);
  };
  if ($("saveComment")) $("saveComment").onclick = async () => {
    await api("/api/adventures", { method: "POST", body: JSON.stringify({ action: "comment", trip_id: t.id, body: $("commentBody").value }) });
    openTrip(t.id); refresh();
  };
  $("savePhoto").onclick = uploadPhoto;
  $("drawer").onclick = async (e) => {
    const statusBtn = e.target.closest("[data-stop-status]");
    const editBtn = e.target.closest("[data-edit-stop]");
    const saveBtn = e.target.closest("[data-save-stop]");
    const deleteBtn = e.target.closest("[data-delete-stop]");
    try {
      if (statusBtn) {
        await api("/api/adventures", { method: "POST", body: JSON.stringify({ action: "update-place", id: statusBtn.dataset.id, visit_status: statusBtn.dataset.stopStatus }) });
        await refresh();
        expandTrip(t.id);
        openTrip(t.id);
      } else if (editBtn) {
        document.querySelector(`[data-stop-edit="${editBtn.dataset.editStop}"]`)?.classList.toggle("hidden");
      } else if (saveBtn) {
        const id = saveBtn.dataset.saveStop;
        await api("/api/adventures", { method: "POST", body: JSON.stringify({
          action: "update-place", id,
          name: document.querySelector(`[data-stop-name="${id}"]`).value,
          note: document.querySelector(`[data-stop-note="${id}"]`).value,
          lat: document.querySelector(`[data-stop-lat="${id}"]`).value,
          lng: document.querySelector(`[data-stop-lng="${id}"]`).value,
        }) });
        await refresh();
        expandTrip(t.id);
        openTrip(t.id);
      } else if (deleteBtn) {
        if (!confirm("Remove this stop pin?")) return;
        await api("/api/adventures", { method: "POST", body: JSON.stringify({ action: "delete-place", id: deleteBtn.dataset.deleteStop }) });
        await refresh();
        expandTrip(t.id);
        openTrip(t.id);
      }
    } catch (err) { alert(err.message); }
  };
  $("searchStop").onclick = async () => {
    $("stopResults").innerHTML = `<p class="hint">Searching…</p>`;
    try {
      const data = await api("/api/adventures?geocode=" + encodeURIComponent($("stopPlace").value || $("stopName").value));
      $("stopResults").innerHTML = (data.results || []).map((r) => `<button class="chip" type="button" data-stop-lat="${r.lat}" data-stop-lng="${r.lng}" data-stop-name="${esc(r.name)}">${esc(r.name)}</button>`).join("") || `<p class="hint">No places found.</p>`;
    } catch (err) { $("stopResults").innerHTML = `<p class="err">${esc(err.message)}</p>`; }
  };
  $("stopResults").onclick = (e) => {
    const btn = e.target.closest("[data-stop-lat]");
    if (!btn) return;
    $("stopLat").value = btn.dataset.stopLat;
    $("stopLng").value = btn.dataset.stopLng;
    if (!$("stopName").value) $("stopName").value = btn.dataset.stopName;
  };
  $("saveStop").onclick = async () => {
    try {
      await api("/api/adventures", { method: "POST", body: JSON.stringify({
        action: "place", trip_id: t.id, name: $("stopName").value, note: $("stopNote").value,
        lat: $("stopLat").value, lng: $("stopLng").value, visit_status: $("stopStatus").value,
      }) });
      await refresh();
      expandTrip(t.id);
      openTrip(t.id);
    } catch (err) { alert(err.message); }
  };
}

function closeDrawer() {
  $("drawer").classList.remove("on");
  $("backdrop").classList.remove("on");
}
$("backdrop").onclick = closeDrawer;

async function uploadPhoto() {
  const file = $("photoFile").files[0];
  if (!file) return alert("Choose a photo first.");
  const compressed = await compressImage(file);
  await api("/api/adventures-photo", { method: "POST", body: JSON.stringify({
    trip_id: state.trip.id, caption: $("photoCaption").value, content_type: compressed.type, data_base64: compressed.data,
  }) });
  openTrip(state.trip.id); refresh();
}

function compressImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
      URL.revokeObjectURL(url);
      resolve({ type: "image/jpeg", data: dataUrl.split(",")[1] });
    };
    img.onerror = reject;
    img.src = url;
  });
}

function openEditor(trip) {
  state.editingId = trip?.id || null;
  $("editTitle").textContent = trip ? "Edit adventure" : "New adventure";
  const form = $("editForm");
  form.title.value = trip?.title || "";
  form.place_name.value = trip?.place_name || "";
  form.lat.value = trip?.lat ?? "";
  form.lng.value = trip?.lng ?? "";
  form.status.value = trip?.status || "idea";
  form.trip_type.value = trip?.trip_type || "all_family";
  form.target_year.value = trip?.target_year || "";
  form.start_date.value = trip?.start_date || "";
  form.end_date.value = trip?.end_date || "";
  form.target_season.value = trip?.target_season || "";
  form.summary.value = trip?.summary || "";
  form.highlights.value = trip?.highlights || "";
  form.itinerary_doc_url.value = trip?.itinerary_doc_url || "";
  const selected = new Set(trip?.values || []);
  [...$("editValues").children].forEach((chip) => chip.classList.toggle("on", selected.has(chip.dataset.value)));
  $("editErr").textContent = "";
  $("placeResults").innerHTML = "";
  $("editModal").classList.add("on");
}
$("addBtn").onclick = () => openEditor(null);
$("cancelEdit").onclick = () => $("editModal").classList.remove("on");
$("editValues").onclick = (e) => { const chip = e.target.closest(".chip"); if (chip) chip.classList.toggle("on"); };
$("searchPlace").onclick = async () => {
  $("placeResults").innerHTML = `<p class="hint">Searching…</p>`;
  try {
    const data = await api("/api/adventures?geocode=" + encodeURIComponent($("placeName").value));
    $("placeResults").innerHTML = (data.results || []).map((r) => `<button class="chip" type="button" data-lat="${r.lat}" data-lng="${r.lng}" data-name="${esc(r.name)}">${esc(r.name)}</button>`).join("") || `<p class="hint">No places found.</p>`;
  } catch (err) { $("placeResults").innerHTML = `<p class="err">${esc(err.message)}</p>`; }
};
$("placeResults").onclick = (e) => {
  const btn = e.target.closest("[data-lat]");
  if (!btn) return;
  $("latInput").value = btn.dataset.lat;
  $("lngInput").value = btn.dataset.lng;
  if (!$("placeName").value) $("placeName").value = btn.dataset.name;
};
$("editForm").onsubmit = async (e) => {
  e.preventDefault();
  const form = e.target;
  const values = [...$("editValues").querySelectorAll(".chip.on")].map((c) => c.dataset.value);
  const body = {
    action: state.editingId ? "update" : "create",
    id: state.editingId,
    title: form.title.value,
    place_name: form.place_name.value,
    lat: form.lat.value,
    lng: form.lng.value,
    status: form.status.value,
    trip_type: form.trip_type.value,
    target_year: form.target_year.value,
    start_date: form.start_date.value,
    end_date: form.end_date.value,
    target_season: form.target_season.value,
    summary: form.summary.value,
    highlights: form.highlights.value,
    itinerary_doc_url: form.itinerary_doc_url.value,
    values,
  };
  try {
    await api("/api/adventures", { method: "POST", body: JSON.stringify(body) });
    $("editModal").classList.remove("on");
    refresh();
  } catch (err) { $("editErr").textContent = err.message; }
};

$("importFile").onchange = async () => {
  $("importErr").textContent = "";
  $("importBtn").disabled = true;
  const file = $("importFile").files[0];
  if (!file) return;
  const buf = await file.arrayBuffer();
  const content_base64 = bytesToBase64(new Uint8Array(buf));
  try {
    const data = await api("/api/adventures-import", { method: "POST", body: JSON.stringify({ action: "preview", filename: file.name, content_base64 }) });
    state.importPins = data.pins || [];
    state.importGroups = data.groups || [];
    $("importPreview").innerHTML = `<p class="hint">${data.count} pins from ${data.format}</p>` + renderImportGroups();
    $("importBtn").disabled = !state.importPins.length;
  } catch (err) {
    $("importErr").textContent = err.message;
  }
};
function renderImportGroups() {
  const groups = state.importGroups.length ? state.importGroups : [{ key: "Imported pins", label: "Imported pins", count: state.importPins.length, suggested: "visited", color: "" }];
  return groups.map((group) => {
    const pins = state.importPins.map((pin, i) => ({ pin, i })).filter(({ pin }) => (pin.group_key || "Imported pins") === group.key || (!pin.group_key && group.key === "Imported pins"));
    return `<div class="import-group" data-group="${esc(group.key)}">
      <header>
        <span>${group.color ? `<i class="swatch" style="background:${esc(group.color)}"></i>` : ""}<b>${esc(group.label)}</b> · ${group.count} ${group.count === 1 ? "pin" : "pins"}</span>
        <select data-group-status="${esc(group.key)}">
          <option value="visited"${group.suggested === "visited" ? " selected" : ""}>Visited</option>
          <option value="favorite"${group.suggested === "favorite" ? " selected" : ""}>Favorite</option>
          <option value="planned"${group.suggested === "planned" ? " selected" : ""}>Planned</option>
          <option value="skip">Skip</option>
        </select>
      </header>
      ${pins.map(({ pin, i }) => `
        <label class="preview-pin"><input type="checkbox" data-pin="${i}" checked><span><b>${esc(pin.name)}</b><br>${pin.lat.toFixed(4)}, ${pin.lng.toFixed(4)}<br><span class="hint">${esc(pin.folder || "")} ${esc(pin.note || "")}</span></span></label>`).join("")}
    </div>`;
  }).join("");
}

$("importPreview").onchange = (e) => {
  const select = e.target.closest("[data-group-status]");
  if (!select) return;
  const skip = select.value === "skip";
  select.closest(".import-group").querySelectorAll("[data-pin]").forEach((box) => {
    box.checked = !skip;
    box.disabled = skip;
  });
};

$("importBtn").onclick = async () => {
  const pins = [...document.querySelectorAll("[data-pin]:checked")].map((el) => {
    const pin = { ...state.importPins[Number(el.dataset.pin)] };
    const group = [...document.querySelectorAll("[data-group-status]")].find((sel) => sel.dataset.groupStatus === (pin.group_key || "Imported pins"));
    pin.visit_status = group?.value && group.value !== "skip" ? group.value : "visited";
    return pin;
  });
  try {
    await api("/api/adventures-import", { method: "POST", body: JSON.stringify({
      action: "import", pins, status: $("importStatus").value, trip_type: $("importType").value, trip_id: $("importTrip").value || undefined,
    }) });
    $("importErr").textContent = "Imported.";
    $("importBtn").disabled = true;
    $("importPreview").innerHTML = "";
    state.importPins = [];
    state.importGroups = [];
    refresh();
  } catch (err) { $("importErr").textContent = err.message; }
};

function bytesToBase64(bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function heartLabel(count) {
  const n = Number(count) || 0;
  return n === 1 ? "1 heart" : `${n} hearts`;
}

function esc(value) {
  return String(value || "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

boot();
