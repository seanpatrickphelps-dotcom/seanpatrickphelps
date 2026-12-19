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

const state = {
  me: null,
  members: [],
  trips: [],
  tab: "map",
  value: "",
  crew: "",
  trip: null,
  map: null,
  markers: [],
  pendingLatLng: null,
  importPins: [],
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
  const years = [...new Set(state.trips.map((t) => t.year).filter(Boolean))].sort((a, b) => b - a);
  $("filterYear").innerHTML = `<option value="">Any year</option>` + years.map((y) => `<option value="${y}">${y}</option>`).join("");
  $("importTrip").innerHTML = `<option value="">Create a trip for each pin</option>` + state.trips.map((t) => `<option value="${t.id}">${t.title}</option>`).join("");
  renderAll();
}

function renderAll() {
  renderMap();
  renderCards("scrapbookCards", filteredTrips().filter((t) => t.status === "past" || $("filterStatus").value));
  renderPlan();
  renderFamily();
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
  $(id).onclick = (e) => { const btn = e.target.closest("[data-open]"); if (btn) openTrip(btn.dataset.open); };
}

function renderPlan() {
  const trips = filteredTrips().filter((t) => t.status !== "past").sort((a, b) => (b.vote_count || 0) - (a.vote_count || 0));
  $("planCards").innerHTML = trips.length ? trips.map((t) => tripCard(t, `<div class="row" style="margin-top:10px"><span class="heart${t.voted ? " on" : ""}">♥ ${t.vote_count || 0}</span></div>`)).join("") : `<p class="hint">No upcoming or dream trips yet. Add one, or import Google saved places.</p>`;
  $("planCards").onclick = (e) => { const btn = e.target.closest("[data-open]"); if (btn) openTrip(btn.dataset.open); };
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

function renderMap() {
  if (!state.map) return;
  state.markers.forEach((m) => m.remove());
  state.markers = [];
  const bounds = [];
  filteredTrips().forEach((trip) => {
    const pins = [{ lat: trip.lat, lng: trip.lng, name: trip.title }, ...(trip.places || [])];
    pins.forEach((pin) => {
      if (pin.lat == null || pin.lng == null) return;
      const crew = trip.trip_type || "all_family";
      const color = pinColor(trip.status);
      const html = crew === "couple"
        ? `<span style="color:${color}">♥</span>`
        : `<span style="background:${color}"></span>`;
      const marker = L.marker([pin.lat, pin.lng], {
        icon: L.divIcon({ className: `map-pin ${crew}`, html, iconSize: [22, 22], iconAnchor: [11, 11] }),
      }).addTo(state.map);
      marker.bindTooltip(`${trip.title} · ${CREW_LABEL[crew] || CREW_LABEL.all_family}`);
      marker.on("click", () => openTrip(trip.id));
      state.markers.push(marker);
      bounds.push([pin.lat, pin.lng]);
    });
  });
  if (bounds.length) fitPins(bounds);
}

function fitPins(bounds) {
  const narrow = state.map.getSize().x < 520;
  const pad = narrow ? 10 : 30;
  state.map.fitBounds(bounds, { padding: [pad, pad], maxZoom: 6 });
  const view = state.map.getBounds().pad(-0.04);
  const clipped = bounds.some(([lat, lng]) => !view.contains([lat, lng]));
  if (clipped) state.map.setView([18, 12], 0);
}

async function openTrip(id) {
  const data = await api("/api/adventures?id=" + id);
  state.trip = data.trip;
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
    $("importPreview").innerHTML = `<p class="hint">${data.count} pins from ${data.format}</p>` + state.importPins.map((p, i) => `
      <label class="preview-pin"><input type="checkbox" data-pin="${i}" checked><span><b>${esc(p.name)}</b><br>${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}<br><span class="hint">${esc(p.note || "")}</span></span></label>`).join("");
    $("importBtn").disabled = !state.importPins.length;
  } catch (err) {
    $("importErr").textContent = err.message;
  }
};
$("importBtn").onclick = async () => {
  const pins = [...document.querySelectorAll("[data-pin]:checked")].map((el) => state.importPins[Number(el.dataset.pin)]);
  try {
    await api("/api/adventures-import", { method: "POST", body: JSON.stringify({
      action: "import", pins, status: $("importStatus").value, trip_type: $("importType").value, trip_id: $("importTrip").value || undefined,
    }) });
    $("importErr").textContent = "Imported.";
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
