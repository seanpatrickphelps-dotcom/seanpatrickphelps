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
const CREW_LABEL = { all_family: "All Family", couple: "Sean & Tiff", weekend_holiday: "Weekend & Holiday", dad_son: "Dad & Son", mom_son: "Mom & Son", sean_only: "Sean Only", solo: "Sean Only" };
const WHAT_OPTIONS = [
  { value: "past", label: "Past" },
  { value: "upcoming", label: "Planning" },
  { value: "idea", label: "Bucket List" },
];
const WHO_OPTIONS = [
  { value: "all_family", label: "Family" },
  { value: "couple", label: "Sean & Tiff" },
  { value: "dad_son", label: "Dad & Son" },
  { value: "mom_son", label: "Mom & Son" },
  { value: "sean_only", label: "Solo", seanOnly: true },
];
const WHAT_LABEL = Object.fromEntries(WHAT_OPTIONS.map((item) => [item.value, item.label]));
const WHO_LABEL = Object.fromEntries(WHO_OPTIONS.map((item) => [item.value, item.label]));
const VISIT_LABEL = { visited: "Visited", planned: "Want to Go", favorite: "Favorite" };
const PHONE_QUERY = "(max-width: 767px)";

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
  tripWhat: "",
  tripWho: "",
  tripWhen: "",
  tripQuery: "",
  canSeeSolo: false,
  tripFilterOpen: "",
  parkFilter: "all",
  expandedTripId: null,
  trip: null,
  map: null,
  markers: [],
  route: null,
  pendingLatLng: null,
  importPins: [],
  importGroups: [],
  editingId: null,
  peek: null,
  drawerTab: "stops",
  addMode: "",
  addTripId: null,
  postcardTripId: null,
  drawerEdit: false,
};

const $ = (id) => document.getElementById(id);
const isPhone = () => window.matchMedia(PHONE_QUERY).matches;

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
  document.body.classList.remove("app-open");
  $("loginView").classList.remove("hidden");
  $("appView").classList.add("hidden");
  $("showBoot").classList.toggle("hidden", !extra.needs_setup);
}

function showApp() {
  $("loginView").classList.add("hidden");
  $("appView").classList.remove("hidden");
  document.body.classList.add("app-open");
  $("whoName").textContent = state.me.display_name;
  ["phoneWhoTrips", "phoneWhoParks", "phoneWhoAdd"].forEach((id) => { if ($(id)) $(id).textContent = state.me.display_name; });
  state.expandedTripId = null;
  renderValues();
  fillMemberFilter();
  ensureMap();
  setTab(isPhone() ? "map" : "map");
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

function valueChips() {
  return VALUES.map((v) => `<button class="chip${state.value === v.key ? " on" : ""}" data-value="${v.key}" type="button"><b>${v.letter}</b>${v.label}</button>`).join("");
}

function renderValues() {
  $("valueBar").innerHTML = valueChips();
  if ($("phoneValueBar")) $("phoneValueBar").innerHTML = valueChips();
  $("editValues").innerHTML = VALUES.map((v) => `<button class="chip" data-value="${v.key}" type="button"><b>${v.letter}</b>${v.label}</button>`).join("");
}

function fillMemberFilter() {
  $("filterMember").innerHTML = `<option value="">Anyone</option>` + state.members.map((m) => `<option value="${m.id}">${m.display_name}</option>`).join("");
}

async function boot() {
  renderLoginNames();
  renderValues();
  registerPwa();
  try {
    const data = await api("/api/adventures-auth");
    state.me = data.member;
    state.members = data.members || [];
    showApp();
  } catch (err) {
    showLogin(err.data || {});
  }
}

function registerPwa() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("/adventures/sw.js", { scope: "/adventures" }).catch(() => {});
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

async function logout() {
  await api("/api/adventures-auth", { method: "POST", body: JSON.stringify({ action: "logout" }) }).catch(() => {});
  state.me = null;
  state.expandedTripId = null;
  closeDrawer();
  hidePeek();
  closePostcard();
  showLogin();
}
$("logoutBtn").onclick = logout;
$("phoneLogoutBtn").onclick = logout;

function setTab(tab) {
  state.tab = tab;
  [...$("tabs").children].forEach((b) => b.classList.toggle("on", b.dataset.tab === tab));
  [...$("bottomNav").children].forEach((b) => b.classList.toggle("on", b.dataset.nav === tab || (tab === "import" || tab === "family") && b.dataset.nav === "add"));
  document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("on", p.id === `panel-${tab}`));
  if (tab !== "map") {
    hidePeek();
    closePostcard();
  }
  if (tab !== "trips") closeTripFilterMenu();
  if (tab === "map") refreshMapSize();
  if (tab === "trips") renderMobileTrips();
  if (tab === "parks") renderMobileParks();
}

$("tabs").onclick = (e) => {
  const btn = e.target.closest("button");
  if (!btn) return;
  setTab(btn.dataset.tab);
};
$("bottomNav").onclick = (e) => {
  const btn = e.target.closest("[data-nav]");
  if (!btn) return;
  if (btn.dataset.nav === "map") state.mapMode = state.mapMode || "trips";
  setTab(btn.dataset.nav);
};
$("importBack").onclick = () => setTab("add");
$("familyBack").onclick = () => setTab("add");

function onValueClick(e) {
  const btn = e.target.closest("[data-value]");
  if (!btn) return;
  state.value = state.value === btn.dataset.value ? "" : btn.dataset.value;
  renderValues();
  renderAll();
}
$("valueBar").onclick = onValueClick;
$("phoneValueBar").onclick = onValueClick;
["filterStatus", "filterYear", "filterMember"].forEach((id) => { $(id).onchange = renderAll; });

function setCrew(crew) {
  state.crew = crew;
  if ($("crewPills")) {
    [...$("crewPills").children].forEach((b) => b.classList.toggle("on", (b.dataset.crew || "") === crew));
  }
  renderAll();
}
$("crewPills").onclick = (e) => {
  const btn = e.target.closest("[data-crew]");
  if (btn) setCrew(btn.dataset.crew);
};
$("tripSearch").addEventListener("input", () => {
  state.tripQuery = $("tripSearch").value.trim().toLowerCase();
  renderMobileTrips();
});
$("parkVisitChips").onclick = (e) => {
  const btn = e.target.closest("[data-park-filter]");
  if (!btn) return;
  state.parkFilter = btn.dataset.parkFilter;
  [...$("parkVisitChips").children].forEach((b) => b.classList.toggle("on", b === btn));
  renderMobileParks();
};
$("mapModes").onclick = (e) => {
  const btn = e.target.closest("[data-mode]");
  if (!btn) return;
  state.mapMode = btn.dataset.mode;
  state.expandedTripId = null;
  hidePeek();
  closePostcard();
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
  hidePeek();
  closePostcard();
  renderAll();
};
$("openExpandedTrip").onclick = () => {
  if (state.expandedTripId) openTrip(state.expandedTripId);
};

function tripIsoDate(value) {
  const text = String(value || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : "";
}

function tripChronologicalKey(trip) {
  const date = tripIsoDate(trip?.start_date) || tripIsoDate(trip?.end_date);
  if (date) return date;
  const year = Number(trip?.target_year || trip?.year);
  if (Number.isInteger(year)) return `${String(year).padStart(4, "0")}-00-00`;
  return "";
}

function compareTripText(a, b) {
  const left = String(a || "");
  const right = String(b || "");
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function compareTripsChronologically(a, b) {
  const keyA = tripChronologicalKey(a);
  const keyB = tripChronologicalKey(b);
  if (!keyA && !keyB) return compareTripTieBreak(a, b);
  if (!keyA) return 1;
  if (!keyB) return -1;
  if (keyA !== keyB) return keyB.localeCompare(keyA);
  return compareTripTieBreak(a, b);
}

function compareTripTieBreak(a, b) {
  const endA = tripIsoDate(a?.end_date);
  const endB = tripIsoDate(b?.end_date);
  if (endA !== endB) {
    if (!endA) return 1;
    if (!endB) return -1;
    return endB.localeCompare(endA);
  }
  const titleCmp = compareTripText(a?.title, b?.title);
  if (titleCmp) return titleCmp;
  return Number(a?.id || 0) - Number(b?.id || 0);
}

function sortTripsChronologically(trips) {
  return [...(trips || [])].sort(compareTripsChronologically);
}

function filteredTrips() {
  const status = $("filterStatus").value;
  const year = isPhone() ? "" : $("filterYear").value;
  const member = isPhone() ? "" : $("filterMember").value;
  return sortTripsChronologically(state.trips.filter((t) => {
    if (status && t.status !== status) return false;
    if (year && String(t.year || "") !== year) return false;
    if (state.crew && (t.trip_type || "all_family") !== state.crew) return false;
    if (state.value && !(t.values || []).includes(state.value)) return false;
    if (member && !(t.contributors || []).some((c) => String(c.id) === member) && String(t.created_by) !== member) return false;
    return true;
  }));
}

function tripWhoOptions() {
  return WHO_OPTIONS.filter((item) => !item.seanOnly || state.canSeeSolo);
}

function syncSeanOnlyControls() {
  document.querySelectorAll(".sean-only-option").forEach((option) => {
    option.classList.toggle("hidden", !state.canSeeSolo);
    option.hidden = !state.canSeeSolo;
    option.disabled = !state.canSeeSolo;
  });
  ["importType"].forEach((id) => {
    const select = $(id);
    if (select && select.value === "sean_only" && !state.canSeeSolo) select.value = "all_family";
  });
  const editorType = $("editForm")?.trip_type;
  if (editorType && editorType.value === "sean_only" && !state.canSeeSolo) editorType.value = "all_family";
}

function tripYears() {
  return [...new Set(state.trips.map((t) => t.year).filter(Boolean))].sort((a, b) => b - a);
}

function tripFiltersActive() {
  return !!(state.tripWhat || state.tripWho || state.tripWhen);
}

function tripFilterButtonLabel(group) {
  if (group === "what") return state.tripWhat ? (WHAT_LABEL[state.tripWhat] || state.tripWhat) : "What";
  if (group === "who") return state.tripWho ? (WHO_LABEL[state.tripWho] || state.tripWho) : "Who";
  return state.tripWhen ? String(state.tripWhen) : "When";
}

function filteredTripCards() {
  const q = state.tripQuery;
  return sortTripsChronologically(state.trips.filter((t) => {
    if (state.tripWhat && t.status !== state.tripWhat) return false;
    if (state.tripWho && (t.trip_type || "all_family") !== state.tripWho) return false;
    if (state.tripWhen && String(t.year || "") !== String(state.tripWhen)) return false;
    if (q && !`${t.title} ${t.place_name || ""} ${t.summary || ""}`.toLowerCase().includes(q)) return false;
    return true;
  }));
}

function menuItem(group, value, label, selected) {
  return `<button type="button" class="apple-menu-item${selected ? " on" : ""}" role="menuitemradio" aria-checked="${selected ? "true" : "false"}" data-filter-group="${group}" data-filter-value="${esc(value)}"><span>${esc(label)}</span><span class="apple-check" aria-hidden="true">${selected ? "✓" : ""}</span></button>`;
}

const TRIP_FILTERS = {
  what: { btn: "tripWhatBtn", menu: "tripWhatMenu", label: "tripWhatLabel" },
  who: { btn: "tripWhoBtn", menu: "tripWhoMenu", label: "tripWhoLabel" },
  when: { btn: "tripWhenBtn", menu: "tripWhenMenu", label: "tripWhenLabel" },
};

function renderTripFilterMenu(group) {
  const ids = TRIP_FILTERS[group];
  const menu = ids && $(ids.menu);
  if (!menu) return;
  if (group === "what") {
    menu.innerHTML = WHAT_OPTIONS.map((item) => menuItem("what", item.value, item.label, state.tripWhat === item.value)).join("");
    return;
  }
  if (group === "who") {
    menu.innerHTML = tripWhoOptions().map((item) => menuItem("who", item.value, item.label, state.tripWho === item.value)).join("");
    return;
  }
  const years = tripYears();
  menu.innerHTML = years.length
    ? years.map((year) => menuItem("when", String(year), String(year), String(state.tripWhen) === String(year))).join("")
    : `<p class="apple-menu-empty">No years yet</p>`;
}

function syncTripFilterChrome() {
  Object.entries(TRIP_FILTERS).forEach(([group, ids]) => {
    const btn = $(ids.btn);
    const label = $(ids.label);
    if (!btn || !label) return;
    label.textContent = tripFilterButtonLabel(group);
    btn.setAttribute("aria-expanded", state.tripFilterOpen === group ? "true" : "false");
    btn.classList.toggle("on", group === "what" ? !!state.tripWhat : group === "who" ? !!state.tripWho : !!state.tripWhen);
  });
  if ($("tripFilterClear")) $("tripFilterClear").classList.toggle("hidden", !tripFiltersActive());
}

function fitTripFilterMenu() {
  const group = state.tripFilterOpen;
  const ids = TRIP_FILTERS[group];
  if (!ids) return;
  const menu = $(ids.menu);
  const btn = $(ids.btn);
  if (!menu || !btn || menu.classList.contains("hidden")) return;
  const rect = btn.getBoundingClientRect();
  const bottomPad = isPhone() ? 84 : 20;
  const available = Math.max(180, window.innerHeight - rect.bottom - bottomPad);
  menu.style.maxHeight = `${available}px`;
}

function openTripFilterMenu(group) {
  closeTripFilterMenu();
  state.tripFilterOpen = group;
  renderTripFilterMenu(group);
  $(TRIP_FILTERS[group].menu).classList.remove("hidden");
  syncTripFilterChrome();
  fitTripFilterMenu();
  const first = $(TRIP_FILTERS[group].menu).querySelector("[role='menuitemradio'], [role='menuitem']");
  if (first) first.focus();
}

function closeTripFilterMenu({ restoreFocus = false } = {}) {
  const group = state.tripFilterOpen;
  state.tripFilterOpen = "";
  Object.values(TRIP_FILTERS).forEach((ids) => {
    if ($(ids.menu)) $(ids.menu).classList.add("hidden");
  });
  syncTripFilterChrome();
  if (restoreFocus && group && $(TRIP_FILTERS[group].btn)) $(TRIP_FILTERS[group].btn).focus();
}

function setTripFilter(group, value) {
  if (group === "what") state.tripWhat = state.tripWhat === value ? "" : value;
  if (group === "who") {
    if (value === "sean_only" && !state.canSeeSolo) return;
    state.tripWho = state.tripWho === value ? "" : value;
  }
  if (group === "when") state.tripWhen = String(state.tripWhen) === String(value) ? "" : String(value);
  closeTripFilterMenu({ restoreFocus: true });
  renderMobileTrips();
}

function clearTripFilters() {
  state.tripWhat = "";
  state.tripWho = "";
  state.tripWhen = "";
  closeTripFilterMenu();
  renderMobileTrips();
}

Object.entries(TRIP_FILTERS).forEach(([group, ids]) => {
  $(ids.btn).onclick = (e) => {
    e.stopPropagation();
    if (state.tripFilterOpen === group) closeTripFilterMenu({ restoreFocus: true });
    else openTripFilterMenu(group);
  };
  $(ids.btn).addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openTripFilterMenu(group);
    }
  });
  $(ids.menu).onclick = (e) => {
    e.stopPropagation();
    const item = e.target.closest("[data-filter-group]");
    if (!item) return;
    setTripFilter(item.dataset.filterGroup, item.dataset.filterValue);
  };
  $(ids.menu).addEventListener("keydown", (e) => {
    const items = [...$(ids.menu).querySelectorAll("[role='menuitemradio'], [role='menuitem']")];
    const index = items.indexOf(document.activeElement);
    if (e.key === "Escape") {
      e.preventDefault();
      closeTripFilterMenu({ restoreFocus: true });
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      items[(index + 1) % items.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      items[(index - 1 + items.length) % items.length]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      items[items.length - 1]?.focus();
    }
  });
});
$("tripFilterClear").onclick = () => {
  clearTripFilters();
};
document.addEventListener("click", (e) => {
  if (!state.tripFilterOpen) return;
  if (e.composedPath().some((node) => node.id === "tripFilter")) return;
  closeTripFilterMenu();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && state.tripFilterOpen) closeTripFilterMenu({ restoreFocus: true });
});

async function refresh() {
  const data = await api("/api/adventures");
  state.trips = sortTripsChronologically(data.trips || []);
  state.members = data.members || state.members;
  state.parks = data.national_parks || state.parks;
  state.canSeeSolo = !!data.can_see_solo;
  if (state.tripWho === "sean_only" && !state.canSeeSolo) state.tripWho = "";
  syncSeanOnlyControls();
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
  renderMobileTrips();
  renderMobileParks();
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

function parkStatusLabel(p) {
  return p.visited ? (p.favorite ? "Favorite" : "Visited") : p.planned ? "Want to Go" : "Still to go";
}

function renderParkList() {
  const parks = state.parks.parks || [];
  $("parkBanner").classList.toggle("hidden", state.mapMode !== "parks");
  $("parkList").classList.toggle("hidden", state.mapMode !== "parks");
  $("pinFilters").classList.toggle("hidden", state.mapMode !== "pins" || !!state.expandedTripId);
  $("parkCount").textContent = `${state.parks.visited_count || 0} / ${state.parks.total || 63} National Parks`;
  $("parkList").innerHTML = parks.map((p) => `
    <button class="park-row${p.visited ? " visited" : p.planned ? " planned" : ""}" data-park="${p.id}" type="button">
      <span><b>${esc(p.name)}</b><br><span class="hint">${esc(p.state)}</span></span>
      <span>${parkStatusLabel(p)}</span>
    </button>`).join("");
  $("parkList").onclick = (e) => {
    const btn = e.target.closest("[data-park]");
    if (btn) openPark(btn.dataset.park);
  };
}

function renderMobileTrips() {
  syncTripFilterChrome();
  if (state.tripFilterOpen) renderTripFilterMenu(state.tripFilterOpen);
  const trips = filteredTripCards();
  $("mobileTripCards").innerHTML = trips.length ? trips.map((t) => tripCard(t, `<div class="row" style="margin-top:10px"><span class="hint">${stopCountLabel(t)}</span></div>`)).join("") : `<p class="hint">No adventures match these filters yet.</p>`;
  $("mobileTripCards").onclick = (e) => {
    const btn = e.target.closest("[data-open]");
    if (btn) openTrip(btn.dataset.open);
  };
}

function renderMobileParks() {
  const parks = state.parks.parks || [];
  const visited = state.parks.visited_count || 0;
  const total = state.parks.total || 63;
  const pct = total ? Math.round((visited / total) * 100) : 0;
  $("parkRing").style.setProperty("--pct", String(pct));
  $("parkRingCount").textContent = String(visited);
  $("parkTabCount").textContent = `${visited} / ${total} National Parks`;
  $("parkBarFill").style.width = `${pct}%`;
  const shown = parks.filter((p) => {
    if (state.parkFilter === "visited") return p.visited;
    if (state.parkFilter === "open") return !p.visited;
    return true;
  });
  $("mobileParkList").innerHTML = shown.map((p) => `
    <button class="park-row${p.visited ? " visited" : p.planned ? " planned" : ""}" data-park="${p.id}" type="button">
      <span><b>${esc(p.name)}</b><br><span class="hint">${esc(p.full_name || p.state)} · ${esc(p.state)}</span></span>
      <span>${parkStatusLabel(p)}</span>
    </button>`).join("") || `<p class="hint">No parks in this filter.</p>`;
  $("mobileParkList").onclick = (e) => {
    const btn = e.target.closest("[data-park]");
    if (btn) openPark(btn.dataset.park);
  };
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
  state.map = L.map("map", { worldCopyJump: true, minZoom: 0, zoomControl: true }).setView([20, 0], 2);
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
  refreshMapSize();
  window.addEventListener("resize", () => {
    refreshMapSize();
    if (!isPhone() && ["parks", "add"].includes(state.tab)) setTab("map");
    if (state.tripFilterOpen) fitTripFilterMenu();
  });
}

function syncMinZoom() {
  if (!state.map) return;
  if (!isPhone()) {
    state.map.setMinZoom(0);
    return;
  }
  const size = state.map.getSize();
  const needed = Math.max(size.x, size.y, 256);
  state.map.setMinZoom(Math.max(1, Math.ceil(Math.log2(needed / 256))));
}

function refreshMapSize() {
  if (!state.map) return;
  state.map.invalidateSize();
  syncMinZoom();
  setTimeout(() => {
    if (!state.map) return;
    state.map.invalidateSize();
    syncMinZoom();
  }, 80);
  setTimeout(() => {
    if (!state.map) return;
    state.map.invalidateSize();
    syncMinZoom();
  }, 320);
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
  if (tooltip && !isPhone()) marker.bindTooltip(tooltip);
  if (popup && !isPhone()) marker.bindPopup(popup);
  if (onClick) marker.on("click", onClick);
  state.markers.push(marker);
  return marker;
}

function pinMediaList(stop) {
  return Array.isArray(stop?.media) ? stop.media : [];
}

function pinMediaHtml(stop, { limit = 8, quiet = false } = {}) {
  const media = pinMediaList(stop);
  if (!media.length) return "";
  const shown = limit > 0 ? media.slice(0, limit) : media;
  const extra = (stop.media_count || media.length) - shown.length;
  return `<div class="pin-media" data-pin-media-strip="${stop.id}">
    ${shown.map((item) => `<button type="button" data-pin-media="${item.id}" data-pin-video="${item.is_video ? "1" : "0"}" aria-label="${esc(item.caption || (item.is_video ? "Play stop video" : "Open stop photo"))}">
      <img src="${esc(item.thumb_url)}" alt="${esc(item.caption || (item.is_video ? "Stop video" : "Stop photo"))}" loading="lazy">
      ${item.is_video ? `<span class="pin-media-play" aria-hidden="true">▶</span>` : ""}
    </button>`).join("")}
  </div>
  ${quiet ? "" : `<p class="pin-media-count">${stop.media_count || media.length} item${(stop.media_count || media.length) === 1 ? "" : "s"} from this stop${extra > 0 ? ` · ${extra} more on the trip page` : ""}</p>`}`;
}

function tripMetaLine(trip) {
  return [postcardAddressee(trip).label, trip?.place_name, drawerDates(trip)].filter(Boolean);
}

function tripMetaHtml(trip) {
  const whoPlace = [postcardAddressee(trip).label, trip?.place_name].filter(Boolean).join(" · ");
  const dates = drawerDates(trip);
  return `${whoPlace ? `<p class="trip-meta">${esc(whoPlace)}</p>` : ""}${dates ? `<p class="trip-meta">${esc(dates)}</p>` : ""}`;
}

function tripUploadedPhotosHtml(trip) {
  const photos = trip?.photos || [];
  if (!photos.length) return "";
  return `<div class="trip-photo-row pin-media" aria-label="Trip photos">
    ${photos.map((photo) => `<button type="button" data-trip-photo="${photo.id}" aria-label="${esc(photo.caption || "Trip photo")}">
      <img src="${esc(photo.url)}" alt="${esc(photo.caption || "Trip photo")}" loading="lazy">
    </button>`).join("")}
  </div>`;
}

function isPhotoAlbumLink(link) {
  const url = String(link?.url || "");
  return link?.kind === "photos" || /photos\.google\.|photos\.app\.goo\.gl/i.test(url);
}

function isMapLink(link) {
  const url = String(link?.url || "");
  const title = String(link?.title || "");
  return /maps\.google\.|google\.com\/maps|maps\.app\.goo\.gl/i.test(url) || /\bmap\b/i.test(title);
}

function tripMapLinks(trip) {
  return (trip?.links || []).filter((link) => isMapLink(link) && !isPhotoAlbumLink(link));
}

function tripPlainLinksHtml(trip) {
  const rows = [];
  (trip?.links || []).filter(isPhotoAlbumLink).forEach((link) => {
    rows.push(`<a class="trip-album-link" href="${esc(link.url)}" target="_blank" rel="noopener">${esc(link.title || "Photo album")}</a>`);
  });
  if (trip?.itinerary_doc_url) {
    rows.push(`<a href="${esc(trip.itinerary_doc_url)}" target="_blank" rel="noopener">Itinerary</a>`);
  }
  (trip?.links || []).filter((link) => !isPhotoAlbumLink(link) && !isMapLink(link)).forEach((link) => {
    rows.push(`<a href="${esc(link.url)}" target="_blank" rel="noopener">${esc(link.title || link.url)}</a>`);
  });
  if (!rows.length) return "";
  return `<div class="trip-plain-links">${rows.map((row) => `<p>${row}</p>`).join("")}</div>`;
}

function stopMediaHtml(stop, { edit = false } = {}) {
  const media = pinMediaList(stop);
  if (!media.length) return "";
  const limit = edit ? 0 : 4;
  const shown = limit > 0 ? media.slice(0, limit) : media;
  const extra = media.length - shown.length;
  return `<div class="pin-media stop-thumbs" data-pin-media-strip="${stop.id}">
    ${shown.map((item) => `<button type="button" data-pin-media="${item.id}" data-pin-video="${item.is_video ? "1" : "0"}" aria-label="${esc(item.caption || (item.is_video ? "Play stop video" : "Open stop photo"))}">
      <img src="${esc(item.thumb_url)}" alt="${esc(item.caption || (item.is_video ? "Stop video" : "Stop photo"))}" loading="lazy">
      ${item.is_video ? `<span class="pin-media-play" aria-hidden="true">▶</span>` : ""}
    </button>`).join("")}
    ${extra > 0 ? `<button type="button" class="pin-media-more" data-expand-media="${stop.id}" aria-label="Show ${extra} more photos">+${extra}</button>` : ""}
  </div>`;
}

function tripDaysHtml(trip) {
  const days = trip?.days || [];
  if (!days.length) return "";
  return `<div class="section trip-quiet-section"><h3>Itinerary</h3>
    ${days.map((day) => `<div class="memory quiet"><b>Day ${day.day_number}${day.title ? " · " + esc(day.title) : ""}</b><p>${esc(day.notes || "")}</p></div>`).join("")}
  </div>`;
}

function tripMemoriesHtml(trip, { edit = false } = {}) {
  const memories = trip?.memories || [];
  if (!memories.length && !edit) return "";
  return `<div class="section trip-quiet-section"><h3>Memories</h3>
    ${memories.map((memory) => `<div class="memory quiet"><b>${esc(memory.author?.display_name || "Family")}</b><p>${esc(memory.body)}</p></div>`).join("")}
    ${edit ? `<textarea id="memoryBody" placeholder="A favorite moment from ${esc(state.me.display_name)}"></textarea>
      <button class="btn sm" id="saveMemory" type="button">Add my memory</button>` : ""}
  </div>`;
}

function tripCommentsHtml(trip, { edit = false } = {}) {
  if (trip?.status === "past") return "";
  const comments = trip?.comments || [];
  if (!comments.length && !edit) return "";
  return `<div class="section trip-quiet-section"><h3>Planning comments</h3>
    ${comments.map((comment) => `<div class="comment"><b>${esc(comment.author?.display_name || "")}</b><p>${esc(comment.body)}</p></div>`).join("")}
    ${edit ? `<textarea id="commentBody" placeholder="A thought about this trip"></textarea>
      <button class="btn sm" id="saveComment" type="button">Comment</button>` : ""}
  </div>`;
}

function tripStopCardHtml(trip, place, index, { edit = false } = {}) {
  const media = stopMediaHtml(place, { edit });
  if (!edit) {
    return `<div class="stop-card quiet" data-stop="${place.id}">
      <b>${index + 1}. ${esc(place.name)}</b>
      ${media}
    </div>`;
  }
  return `<div class="stop-card" data-stop="${place.id}">
    <b>${index + 1}. ${esc(place.name)}</b>
    <p class="hint">${esc(place.note || "No note")} · ${esc(place.source || "manual")} · ${Number(place.lat).toFixed(4)}, ${Number(place.lng).toFixed(4)}</p>
    ${media || `<p class="hint pin-media-empty">No photos or videos on this stop yet.</p>`}
    ${pinMediaFormHtml(place)}
    <div class="row">
      <button class="chip${visitStatus(place, trip) === "visited" ? " on" : ""}" data-stop-status="visited" data-id="${place.id}" type="button">Visited</button>
      <button class="chip${visitStatus(place, trip) === "favorite" ? " on" : ""}" data-stop-status="favorite" data-id="${place.id}" type="button">Favorite</button>
      <button class="chip${visitStatus(place, trip) === "planned" ? " on" : ""}" data-stop-status="planned" data-id="${place.id}" type="button">Want to Go</button>
      <button class="btn sm ghost" data-edit-stop="${place.id}" type="button">Edit</button>
      <button class="btn sm ghost" data-delete-stop="${place.id}" type="button">Remove</button>
    </div>
    <div class="hidden" data-stop-edit="${place.id}">
      <input data-stop-name="${place.id}" value="${esc(place.name)}">
      <textarea data-stop-note="${place.id}" placeholder="Note">${esc(place.note || "")}</textarea>
      <div class="grid2"><input data-stop-lat="${place.id}" value="${place.lat}"><input data-stop-lng="${place.id}" value="${place.lng}"></div>
      <button class="btn sm" data-save-stop="${place.id}" type="button">Save stop</button>
    </div>
  </div>`;
}

function tripStopsHtml(trip, { edit = false } = {}) {
  const places = trip?.places || [];
  if (!places.length && !edit) return "";
  return `<div class="section"><h3>Stops</h3>
    ${places.map((place, index) => tripStopCardHtml(trip, place, index, { edit })).join("") || `<p class="hint">No stop pins yet. Add the places from this trip.</p>`}
    ${edit ? `<input id="stopName" placeholder="Stop name">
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
      <button class="btn sm" id="saveStop" type="button">Add stop pin</button>` : ""}
  </div>`;
}

function tripEditFormsHtml(trip) {
  return `<div class="section trip-edit-forms">
    <h3>Add to this trip</h3>
    <div class="grid2"><input id="dayNum" placeholder="Day #" inputmode="numeric"><input id="dayTitle" placeholder="Day title"></div>
    <textarea id="dayNotes" placeholder="What happens this day"></textarea>
    <button class="btn sm" id="saveDay" type="button">Save day</button>
    <input id="photoFile" type="file" accept="image/*">
    <input id="photoCaption" placeholder="Caption">
    <button class="btn sm" id="savePhoto" type="button">Upload photo</button>
    <input id="linkUrl" placeholder="Google Photos, Drive, or YouTube link">
    <input id="linkTitle" placeholder="Title">
    <button class="btn sm" id="saveLink" type="button">Add link</button>
  </div>`;
}

function tripBrowseHtml(trip, { edit = false } = {}) {
  const photos = tripUploadedPhotosHtml(trip);
  const links = tripPlainLinksHtml(trip);
  return `${photos || links ? `<div class="trip-media-block">${links}${photos}</div>` : ""}
    ${tripStopsHtml(trip, { edit })}
    ${tripMemoriesHtml(trip, { edit })}
    ${tripDaysHtml(trip)}
    ${tripCommentsHtml(trip, { edit })}
    ${edit ? tripEditFormsHtml(trip) : ""}`;
}

function pinMediaFormHtml(stop) {
  return `<form class="pin-media-form" data-pin-media-form="${stop.id}">
    <input name="album_url" placeholder="Google Photos shared album link" inputmode="url">
    <input name="gphotos_id" placeholder="Album item id, if you have it">
    <div class="grid2">
      <input name="album_item" placeholder="Or album item #" inputmode="numeric">
      <label class="pin-media-video"><input name="is_video" type="checkbox"> Video</label>
    </div>
    <button class="btn sm" type="submit">Add to this stop</button>
  </form>`;
}

function stopPopup(trip, stop, index) {
  return `<b>${index ? index + ". " : ""}${esc(stop.name)}</b><br>${esc(stop.note || "No note yet.")}<br><span class="hint">${esc(VISIT_LABEL[visitStatus(stop, trip)] || "Visited")} · ${esc(stop.source || "manual")} · ${esc(trip.title)}</span>${pinMediaHtml(stop, { limit: 4 })}`;
}

function openPinMedia(id, isVideo) {
  const layer = $("pinMediaLayer");
  if (!layer) return;
  const media = findPinMedia(id);
  const title = media?.caption || (isVideo ? "Stop video" : "Stop photo");
  $("pinMediaTitle").textContent = title;
  $("pinMediaBody").innerHTML = isVideo
    ? `<video src="${esc(media?.video_url || `/api/adventures-place-media?id=${id}&size=video`)}" poster="${esc(media?.thumb_url || "")}" controls playsinline></video>`
    : `<img src="${esc(media?.url || `/api/adventures-place-media?id=${id}&size=full`)}" alt="${esc(title)}">`;
  layer.classList.remove("hidden");
}

function openTripPhoto(id) {
  const layer = $("pinMediaLayer");
  if (!layer) return;
  const photo = findTripPhoto(id);
  const title = photo?.caption || "Trip photo";
  $("pinMediaTitle").textContent = title;
  $("pinMediaBody").innerHTML = `<img src="${esc(photo?.url || `/api/adventures-photo?id=${id}`)}" alt="${esc(title)}">`;
  layer.classList.remove("hidden");
}

function findTripPhoto(id) {
  const trips = [state.trip, ...(state.trips || [])].filter(Boolean);
  for (const trip of trips) {
    const hit = (trip.photos || []).find((item) => Number(item.id) === Number(id));
    if (hit) return hit;
  }
  return null;
}

function closePinMedia() {
  const layer = $("pinMediaLayer");
  if (!layer) return;
  layer.classList.add("hidden");
  $("pinMediaBody").innerHTML = "";
}

function findPinMedia(id) {
  const trips = [state.trip, ...(state.trips || [])].filter(Boolean);
  for (const trip of trips) {
    for (const place of trip.places || []) {
      const hit = (place.media || []).find((item) => Number(item.id) === Number(id));
      if (hit) return hit;
    }
  }
  return null;
}

function syncMapChrome() {
  const expanded = !!state.expandedTripId;
  const trip = expanded ? (state.trips.find((t) => Number(t.id) === Number(state.expandedTripId)) || state.trip) : null;
  $("expandedChrome").classList.toggle("hidden", !expanded);
  $("resetMap").classList.toggle("hidden", !expanded);
  $("openExpandedTrip").classList.toggle("hidden", !expanded);
  $("resetMap").textContent = state.mapMode === "trips" ? "Back to all trips" : "Reset view";
  $("expandedTitle").textContent = trip ? trip.title : "";
  $("mapModes").classList.toggle("hidden", expanded && isPhone());
  $("crewPills").classList.toggle("hidden", expanded || state.mapMode === "parks");
  $("pinFilters").classList.toggle("hidden", state.mapMode !== "pins" || expanded);
}

function renderMap() {
  if (!state.map) return;
  state.map.invalidateSize();
  syncMinZoom();
  clearMapLayers();
  syncMapChrome();
  updateLegend();
  if (state.expandedTripId) return renderExpandedTrip();
  if (state.mapMode === "pins") return renderAllPins();
  if (state.mapMode === "parks") return renderParkPins();
  renderTripPins();
}

function updateLegend() {
  if (!$("mapLegend")) return;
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

function showPeek(html, onOpen) {
  if (!isPhone()) return;
  state.peek = { onOpen };
  $("peekBody").innerHTML = html;
  $("peekSheet").classList.add("on");
}
function hidePeek() {
  state.peek = null;
  $("peekSheet").classList.remove("on");
}

function storedAttendees(trip) {
  const raw = trip?.participants ?? trip?.attendees ?? trip?.travelers ?? trip?.who_went;
  if (raw == null || raw === "") return null;
  const list = Array.isArray(raw) ? raw : String(raw).split(/\s*(?:,|&|\/|\band\b)\s*/i);
  const names = [];
  for (const item of list) {
    const name = typeof item === "string" ? item.trim() : String(item?.display_name || item?.name || "").trim();
    if (name && !names.includes(name)) names.push(name);
  }
  return names.length ? names : null;
}

function formatAttendeeNames(names) {
  const list = (names || []).map((name) => String(name || "").trim()).filter(Boolean);
  if (!list.length) return "";
  if (list.length === 1) return list[0];
  if (list.length === 2) return `${list[0]} & ${list[1]}`;
  return `${list.slice(0, -1).join(", ")} & ${list[list.length - 1]}`;
}

function postcardAddressee(trip) {
  if (trip?.addressee?.label) return trip.addressee;
  const stored = storedAttendees(trip);
  if (stored) return { source: "participants", names: stored, label: formatAttendeeNames(stored) };
  const tripType = trip?.trip_type || "all_family";
  if (tripType === "couple") return { source: "trip_type", trip_type: tripType, names: [], label: "Sean & Tiffany" };
  if (tripType === "weekend_holiday") return { source: "trip_type", trip_type: tripType, names: [], label: "Weekend & Holiday" };
  if (tripType === "dad_son") return { source: "trip_type", trip_type: tripType, names: [], label: "Dad & Son" };
  if (tripType === "mom_son") return { source: "trip_type", trip_type: tripType, names: [], label: "Mom & Son" };
  if (tripType === "sean_only" || tripType === "solo") return { source: "trip_type", trip_type: "sean_only", names: [], label: "Sean Only" };
  return { source: "trip_type", trip_type: "all_family", names: [], label: "All Family" };
}

function postcardWhere(trip) {
  return trip?.place_name || trip?.title || "Place TBD";
}

function postcardStopsLine(trip) {
  const names = (trip?.places || []).map((place) => place.name).filter(Boolean);
  if (!names.length) return postcardWhere(trip);
  if (names.length <= 3) return names.join(" · ");
  return `${names.slice(0, 3).join(" · ")} · +${names.length - 3} more`;
}

function postcardDateLabel(trip) {
  if (trip?.start_date && trip?.end_date) return `${trip.start_date} – ${trip.end_date}`;
  if (trip?.start_date) return trip.start_date;
  if (trip?.year) return String(trip.year);
  if (trip?.target_season) return trip.target_season;
  return STATUS_LABEL[trip?.status] || "Adventure";
}

function postcardPostmarkPlace(trip) {
  return postcardWhere(trip).split(/,|&/)[0].trim();
}

function postcardPostmarkDate(trip) {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  if (trip?.start_date) {
    const [year, month] = String(trip.start_date).split("-");
    return month ? `${months[Number(month) - 1]} ${year}` : year;
  }
  if (trip?.year) return String(trip.year);
  return STATUS_LABEL[trip?.status] || "";
}

function postcardCover(trip) {
  if (trip?.cover_photo?.url) return trip.cover_photo;
  const photo = (trip?.photos || [])[0];
  if (!photo) return null;
  return { id: photo.id, caption: photo.caption || "", url: photo.url || `/api/adventures-photo?id=${photo.id}` };
}

function renderPostcardPhoto(trip, targetId = "postcardPhoto") {
  const target = $(targetId);
  if (!target) return;
  const cover = postcardCover(trip);
  if (cover?.url) {
    target.classList.remove("portrait");
    target.innerHTML = `<img src="${esc(cover.url)}" alt="${esc(cover.caption || trip.title || "Trip photo")}">`;
    const img = target.querySelector("img");
    const markShape = () => {
      target.classList.toggle("portrait", img.naturalHeight > img.naturalWidth);
    };
    img.onload = markShape;
    if (img.complete && img.naturalWidth > 0) markShape();
    img.onerror = () => {
      target.classList.remove("portrait");
      target.innerHTML = postcardPlaceholderHtml(trip);
    };
    return;
  }
  target.classList.remove("portrait");
  target.innerHTML = postcardPlaceholderHtml(trip);
}

function postcardPlaceholderHtml(trip) {
  return `<div class="postcard-placeholder"><div><b>${esc(postcardWhere(trip))}</b><span>No trip photo yet. Add one from the camera roll.</span></div></div>`;
}

function renderPostcard(trip) {
  if (!trip) return;
  const addressee = postcardAddressee(trip);
  const postmark = `${esc(postcardPostmarkPlace(trip))}<br>${esc(postcardPostmarkDate(trip))}`;
  const stopsLabel = (trip.places || []).length > 1 ? "Show stops on the map" : "Show this pin on the map";
  $("postcardMiniTitle").textContent = trip.title || "Adventure";
  $("postcardMiniWho").textContent = addressee.label;
  $("postcardMiniWhere").textContent = postcardWhere(trip);
  $("postcardPostmark").innerHTML = postmark;
  $("postcardStopsBtn").textContent = stopsLabel;
  renderPostcardPhoto(trip, "postcardPhoto");
  $("postcardTitle").textContent = trip.title || "Adventure";
  $("postcardNote").textContent = trip.summary || trip.highlights || "Wish you were here.";
  $("postcardMeta").textContent = [STATUS_LABEL[trip.status], CREW_LABEL[trip.trip_type] || CREW_LABEL.all_family, postcardDateLabel(trip)].filter(Boolean).join(" · ");
  $("postcardWho").textContent = addressee.label;
  $("postcardWhere").textContent = postcardWhere(trip);
  $("postcardStops").textContent = postcardStopsLine(trip);
  $("postcardFullPostmark").innerHTML = postmark;
  $("postcardFullStopsBtn").textContent = stopsLabel;
  renderPostcardPhoto(trip, "postcardFullPhoto");
  renderPostcardFullDetails(trip);
}

function renderPostcardFullDetails(trip) {
  $("postcardFullDetails").innerHTML = tripBrowseHtml(trip, { edit: false });
}

async function openPostcard(id) {
  const listed = state.trips.find((trip) => Number(trip.id) === Number(id));
  if (!listed) return;
  hidePeek();
  closeDrawer();
  state.postcardTripId = listed.id;
  renderPostcard(listed);
  $("postcardFull").classList.add("hidden");
  $("postcardLayer").classList.remove("hidden");
  document.body.classList.add("postcard-open");
  $("postcardClose").focus();
  try {
    const data = await api("/api/adventures?id=" + listed.id);
    if (Number(state.postcardTripId) !== Number(listed.id)) return;
    state.trip = data.trip;
    const merged = { ...listed, ...data.trip, cover_photo: postcardCover(data.trip) || listed.cover_photo };
    const index = state.trips.findIndex((trip) => Number(trip.id) === Number(listed.id));
    if (index >= 0) state.trips[index] = { ...state.trips[index], ...merged };
    renderPostcard(merged);
  } catch {
    // Keep the list payload on the postcard if the detail request fails.
  }
}

function closePostcard() {
  state.postcardTripId = null;
  const layer = $("postcardLayer");
  const full = $("postcardFull");
  if (layer) layer.classList.add("hidden");
  if (full) full.classList.add("hidden");
  document.body.classList.remove("postcard-open");
}

function openPostcardFull() {
  if (!state.postcardTripId) return;
  $("postcardLayer").classList.add("hidden");
  $("postcardFull").classList.remove("hidden");
  $("postcardFull").scrollTop = 0;
  $("postcardFullClose").focus();
}

$("postcardClose").onclick = (e) => {
  e.stopPropagation();
  closePostcard();
};
$("postcardScrim").onclick = closePostcard;
function showPostcardStops() {
  const id = state.postcardTripId;
  closePostcard();
  if (id) expandTrip(id);
}
$("postcardStopsBtn").onclick = (e) => {
  e.stopPropagation();
  showPostcardStops();
};
$("postcardFullStopsBtn").onclick = showPostcardStops;
$("postcardFullClose").onclick = closePostcard;
$("postcardCard").onclick = (e) => {
  if (e.target.closest("button, label, input, a")) return;
  openPostcardFull();
};
$("postcardCard").addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    openPostcardFull();
  }
});
$("postcardPhotoFile").onchange = async () => {
  const file = $("postcardPhotoFile").files[0];
  const tripId = state.postcardTripId;
  $("postcardPhotoFile").value = "";
  if (!file || !tripId) return;
  try {
    const compressed = await compressImage(file);
    await api("/api/adventures-photo", { method: "POST", body: JSON.stringify({
      trip_id: tripId, caption: "", content_type: compressed.type, data_base64: compressed.data,
    }) });
    await refresh();
    await openPostcard(tripId);
    openPostcardFull();
  } catch (err) {
    alert(err.message);
  }
};
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && $("pinMediaLayer") && !$("pinMediaLayer").classList.contains("hidden")) closePinMedia();
  else if (e.key === "Escape" && state.postcardTripId) closePostcard();
});
$("postcardFull").addEventListener("click", (e) => {
  if (e.target.id === "postcardFull") closePostcard();
});
$("peekHandle").onclick = () => { if (state.peek?.onOpen) state.peek.onOpen(); };
$("peekBody").onclick = (e) => {
  const mediaBtn = e.target.closest("[data-pin-media]");
  if (mediaBtn) {
    openPinMedia(mediaBtn.dataset.pinMedia, mediaBtn.dataset.pinVideo === "1");
    return;
  }
  const photoBtn = e.target.closest("[data-trip-photo]");
  if (photoBtn) {
    openTripPhoto(photoBtn.dataset.tripPhoto);
    return;
  }
  const open = e.target.closest("[data-peek-open]");
  const mapBtn = e.target.closest("[data-peek-map]");
  if (open && state.peek?.onOpen) state.peek.onOpen();
  if (mapBtn && state.expandedTripId) {
    hidePeek();
    expandTrip(state.expandedTripId);
  }
};
function expandStopMedia(stopId) {
  const trips = [state.trip, ...(state.trips || [])].filter(Boolean);
  let stop = null;
  for (const trip of trips) {
    stop = (trip.places || []).find((place) => String(place.id) === String(stopId));
    if (stop) break;
  }
  const strip = document.querySelector(`[data-pin-media-strip="${stopId}"]`);
  if (!stop || !strip) return;
  strip.outerHTML = stopMediaHtml(stop, { edit: true });
}

document.addEventListener("click", (e) => {
  const moreBtn = e.target.closest("[data-expand-media]");
  if (moreBtn) {
    expandStopMedia(moreBtn.dataset.expandMedia);
    return;
  }
  const mediaBtn = e.target.closest("[data-pin-media]");
  if (mediaBtn && !mediaBtn.closest("#peekBody")) {
    openPinMedia(mediaBtn.dataset.pinMedia, mediaBtn.dataset.pinVideo === "1");
    return;
  }
  const photoBtn = e.target.closest("[data-trip-photo]");
  if (photoBtn) openTripPhoto(photoBtn.dataset.tripPhoto);
});
document.addEventListener("submit", async (e) => {
  const form = e.target.closest("[data-pin-media-form]");
  if (!form) return;
  e.preventDefault();
  const tripId = state.trip?.id;
  try {
    await api("/api/adventures", { method: "POST", body: JSON.stringify({
      action: "place-media",
      place_id: form.dataset.pinMediaForm,
      album_url: form.album_url.value,
      gphotos_id: form.gphotos_id.value,
      album_item: form.album_item.value,
      is_video: form.is_video.checked,
    }) });
    if (tripId) openTrip(tripId, { edit: true });
    refresh();
  } catch (err) {
    alert(err.message);
  }
});
if ($("pinMediaClose")) $("pinMediaClose").onclick = closePinMedia;
if ($("pinMediaScrim")) $("pinMediaScrim").onclick = closePinMedia;

function tripPeekHtml(trip) {
  return `<span class="status ${trip.status}">${STATUS_LABEL[trip.status]}</span>
    <span class="crew ${trip.trip_type || "all_family"}">${CREW_LABEL[trip.trip_type] || CREW_LABEL.all_family}</span>
    <h2>${esc(trip.title)}</h2>
    <p class="hint">${esc(trip.place_name || "Place TBD")}${trip.start_date ? " · " + trip.start_date : trip.year ? " · " + trip.year : ""} · ${stopCountLabel(trip)}</p>
    <div class="row">
      <button class="btn sm" data-peek-open type="button">Trip details</button>
      <button class="btn sm ghost" data-peek-map type="button">View pins on map</button>
    </div>`;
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
    const html = crew === "couple" ? `<span data-trip="${trip.id}" style="color:${color}">♥</span>` : `<span data-trip="${trip.id}" style="background:${color}"></span>`;
    addMarker(lat, lng, L.divIcon({ className: `map-pin ${crew}`, html, iconSize: [22, 22], iconAnchor: [11, 11] }), `${trip.title} · ${CREW_LABEL[crew] || CREW_LABEL.all_family}`, () => {
      openPostcard(trip.id);
    });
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
      () => showPeek(`<h2>${i + 1}. ${esc(stop.name)}</h2><p class="hint">${esc(VISIT_LABEL[status])} · ${esc(trip.title)}</p><p>${esc(stop.note || "No note yet.")}</p>${pinMediaHtml(stop, { limit: 8 }) || `<p class="hint">No photos or videos on this stop yet.</p>`}<button class="btn sm" data-peek-open type="button">Trip details</button>`, () => openTrip(trip.id)),
      stopPopup(trip, stop, i + 1),
    );
    bounds.push([stop.lat, stop.lng]);
  });
  if (stops.length > 1) {
    state.route = L.polyline(stops.map((s) => [s.lat, s.lng]), { color: "#B0542F", weight: 2, dashArray: "6 8", opacity: 0.7 }).addTo(state.map);
  }
  if (bounds.length) fitPins(bounds, stops.length === 1 ? 10 : 12, true, state.map.getSize().x < 520 ? 36 : 30);
  showPeek(tripPeekHtml(trip), () => openTrip(trip.id));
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
        () => {
          openPostcard(trip.id);
        },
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
      () => openPark(park.id, { stayOnMap: true }),
    );
    bounds.push([park.lat, park.lng]);
  });
  state.map.fitBounds([[18.2, -161.0], [71.5, -66.0]], { padding: isPhone() ? [80, 80] : [18, 18], maxZoom: 4 });
}

function openPark(id, opts = {}) {
  const park = (state.parks.parks || []).find((p) => p.id === id);
  if (!park) return;
  const tripId = park.trip_ids?.[0];
  if (!opts.stayOnMap) {
    setTab("map");
    state.mapMode = "parks";
    state.expandedTripId = null;
    [...$("mapModes").children].forEach((b) => b.classList.toggle("on", b.dataset.mode === "parks"));
    renderAll();
  }
  setTimeout(() => {
    if (state.map) state.map.setView([park.lat, park.lng], 6);
    showPeek(`<h2>${esc(park.name)}</h2><p class="hint">${esc(park.full_name)} · ${esc(park.state)} · ${parkStatusLabel(park)}</p>
      ${tripId ? `<button class="btn sm" data-peek-open type="button">Open linked trip</button>` : `<p class="hint">No linked trip yet.</p>`}`,
    () => { if (tripId) openTrip(tripId, { expand: true }); });
    if (!isPhone() && tripId) openPostcard(tripId);
  }, 80);
}

function fitPins(bounds, maxZoom = 6, smooth = false, padOverride) {
  const narrow = state.map.getSize().x < 520;
  const pad = padOverride ?? (narrow ? 10 : 30);
  const opts = isPhone()
    ? { paddingTopLeft: [24, 118], paddingBottomRight: [24, state.expandedTripId ? 260 : 150], maxZoom }
    : { padding: [pad, pad], maxZoom };
  if (smooth && state.map.flyToBounds) state.map.flyToBounds(bounds, { ...opts, duration: 0.7 });
  else state.map.fitBounds(bounds, opts);
  if (maxZoom <= 6) {
    const view = state.map.getBounds().pad(-0.04);
    const clipped = bounds.some(([lat, lng]) => !view.contains([lat, lng]));
    if (clipped) {
      if (isPhone()) state.map.fitBounds([[-48, -170], [72, 180]], opts);
      else state.map.setView([18, 12], 0);
    }
  }
}

async function expandTrip(id) {
  state.expandedTripId = id;
  state.mapMode = "trips";
  [...$("mapModes").children].forEach((b) => b.classList.toggle("on", b.dataset.mode === "trips"));
  setTab("map");
  setTimeout(() => state.map && state.map.invalidateSize(), 50);
  try {
    const data = await api("/api/adventures?id=" + id);
    state.trip = data.trip;
    const index = state.trips.findIndex((trip) => Number(trip.id) === Number(id));
    if (index >= 0) state.trips[index] = { ...state.trips[index], ...data.trip };
  } catch {
    // Keep the list payload if the detail request fails.
  }
  renderMap();
}

function drawerDates(t) {
  if (t.start_date && t.end_date) return formatTripRange(t.start_date, t.end_date);
  if (t.start_date) return formatTripDay(t.start_date);
  return [t.target_season, t.year].filter(Boolean).join(" · ");
}

function formatTripDay(value) {
  const [year, month, day] = String(value || "").split("-");
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  if (!year || !month || !day) return String(value || "");
  return `${months[Number(month) - 1]} ${Number(day)}, ${year}`;
}

function formatTripRange(start, end) {
  const [startYear, startMonth, startDay] = String(start || "").split("-");
  const [endYear, endMonth, endDay] = String(end || "").split("-");
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  if (!startYear || !endYear) return `${start} – ${end}`;
  if (startYear === endYear && startMonth === endMonth) {
    return `${months[Number(startMonth) - 1]} ${Number(startDay)}–${Number(endDay)}, ${startYear}`;
  }
  if (startYear === endYear) {
    return `${months[Number(startMonth) - 1]} ${Number(startDay)} – ${months[Number(endMonth) - 1]} ${Number(endDay)}, ${startYear}`;
  }
  return `${formatTripDay(start)} – ${formatTripDay(end)}`;
}

function tripMenuHtml(trip, edit) {
  const planning = trip.status !== "past";
  const mapLinks = tripMapLinks(trip);
  return `<div class="trip-menu-wrap">
    <button class="btn sm ghost trip-menu-btn" id="tripMenuBtn" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="tripMenu" aria-label="Trip actions">⋯</button>
    <div id="tripMenu" class="apple-menu trip-menu hidden" role="menu" aria-label="Trip actions">
      <button class="apple-menu-item" id="viewPinsBtn" type="button" role="menuitem">View pins on map</button>
      ${mapLinks.map((link, index) => `<a class="apple-menu-item" href="${esc(link.url)}" target="_blank" rel="noopener" role="menuitem">${mapLinks.length > 1 ? esc(link.title || `Trip map ${index + 1}`) : "Trip map"}</a>`).join("")}
      <button class="apple-menu-item" id="editTrip" type="button" role="menuitem">${edit ? "Done editing" : "Edit"}</button>
      ${planning ? `<button class="apple-menu-item" id="gradTrip" type="button" role="menuitem">Graduate to Past</button>` : ""}
      ${planning ? `<button class="apple-menu-item${trip.voted ? " on" : ""}" id="voteTrip" type="button" role="menuitem">♥ ${trip.vote_count || 0}</button>` : ""}
      <button class="apple-menu-item" id="deleteTrip" type="button" role="menuitem">Delete</button>
    </div>
  </div>`;
}

function setTripMenuOpen(open) {
  const menu = $("tripMenu");
  const btn = $("tripMenuBtn");
  if (!menu || !btn) return;
  menu.classList.toggle("hidden", !open);
  btn.setAttribute("aria-expanded", open ? "true" : "false");
}

async function openTrip(id, opts = {}) {
  const previousId = state.trip?.id;
  const data = await api("/api/adventures?id=" + id);
  state.trip = data.trip;
  if (opts.expand) expandTrip(data.trip.id);
  hidePeek();
  closePostcard();
  const t = data.trip;
  const edit = opts.edit != null ? !!opts.edit : !!state.drawerEdit && Number(previousId) === Number(id);
  state.drawerEdit = edit;
  $("drawer").innerHTML = `
    <div class="drawer-head">
      <div>
        ${t.status !== "past" ? `<p class="trip-kicker">${esc(STATUS_LABEL[t.status] || "")}</p>` : ""}
        <h2>${esc(t.title)}</h2>
        ${tripMetaHtml(t)}
      </div>
      <div class="drawer-head-actions">
        ${tripMenuHtml(t, edit)}
        <button class="btn sm ghost close-x" id="closeDrawer" type="button" aria-label="Close trip">×</button>
      </div>
    </div>
    ${t.summary ? `<p class="trip-summary">${esc(t.summary)}</p>` : ""}
    ${edit && t.highlights ? `<p class="hint">${esc(t.highlights)}</p>` : ""}
    ${edit ? `<div class="trip-edit-banner">
      <p class="hint">Editing this trip. Forms stay here until you tap Done.</p>
      <div class="row">
        <button class="btn sm" id="editTripDetails" type="button">Edit trip details</button>
        <button class="btn sm ghost" id="doneEditTrip" type="button">Done</button>
      </div>
    </div>` : ""}
    ${tripBrowseHtml(t, { edit })}
  `;
  $("drawer").classList.add("on");
  $("backdrop").classList.add("on");
  $("closeDrawer").onclick = closeDrawer;
  $("tripMenuBtn").onclick = (e) => {
    e.stopPropagation();
    setTripMenuOpen($("tripMenu").classList.contains("hidden"));
  };
  $("viewPinsBtn").onclick = () => { closeDrawer(); expandTrip(t.id); };
  $("editTrip").onclick = () => openTrip(t.id, { edit: !edit });
  if ($("editTripDetails")) $("editTripDetails").onclick = () => openEditor(t);
  if ($("doneEditTrip")) $("doneEditTrip").onclick = () => openTrip(t.id, { edit: false });
  if ($("gradTrip")) $("gradTrip").onclick = async () => { await api("/api/adventures", { method: "POST", body: JSON.stringify({ action: "graduate", id: t.id }) }); await refresh(); openTrip(t.id); };
  if ($("voteTrip")) $("voteTrip").onclick = async () => { await api("/api/adventures", { method: "POST", body: JSON.stringify({ action: "vote", trip_id: t.id }) }); await refresh(); openTrip(t.id); };
  $("deleteTrip").onclick = async () => {
    if (!confirm("Delete this adventure?")) return;
    try { await api("/api/adventures", { method: "POST", body: JSON.stringify({ action: "delete", id: t.id }) }); closeDrawer(); refresh(); }
    catch (err) { alert(err.message); }
  };
  if ($("saveMemory")) $("saveMemory").onclick = async () => {
    await api("/api/adventures", { method: "POST", body: JSON.stringify({ action: "memory", trip_id: t.id, body: $("memoryBody").value }) });
    openTrip(t.id, { edit: true }); refresh();
  };
  if ($("saveDay")) $("saveDay").onclick = async () => {
    await api("/api/adventures", { method: "POST", body: JSON.stringify({ action: "day", trip_id: t.id, day_number: $("dayNum").value, title: $("dayTitle").value, notes: $("dayNotes").value }) });
    openTrip(t.id, { edit: true });
  };
  if ($("saveLink")) $("saveLink").onclick = async () => {
    await api("/api/adventures", { method: "POST", body: JSON.stringify({ action: "link", trip_id: t.id, url: $("linkUrl").value, title: $("linkTitle").value }) });
    openTrip(t.id, { edit: true });
  };
  if ($("saveComment")) $("saveComment").onclick = async () => {
    await api("/api/adventures", { method: "POST", body: JSON.stringify({ action: "comment", trip_id: t.id, body: $("commentBody").value }) });
    openTrip(t.id, { edit: true }); refresh();
  };
  if ($("savePhoto")) $("savePhoto").onclick = uploadPhoto;
  $("drawer").onclick = async (e) => {
    if (!e.target.closest(".trip-menu-wrap")) setTripMenuOpen(false);
    const statusBtn = e.target.closest("[data-stop-status]");
    const editBtn = e.target.closest("[data-edit-stop]");
    const saveBtn = e.target.closest("[data-save-stop]");
    const deleteBtn = e.target.closest("[data-delete-stop]");
    try {
      if (statusBtn) {
        await api("/api/adventures", { method: "POST", body: JSON.stringify({ action: "update-place", id: statusBtn.dataset.id, visit_status: statusBtn.dataset.stopStatus }) });
        await refresh();
        expandTrip(t.id);
        openTrip(t.id, { edit: true });
      } else if (editBtn) {
        document.querySelector(`[data-stop-edit="${editBtn.dataset.editStop}"]`)?.classList.toggle("hidden");
      } else if (saveBtn) {
        const stopId = saveBtn.dataset.saveStop;
        await api("/api/adventures", { method: "POST", body: JSON.stringify({
          action: "update-place", id: stopId,
          name: document.querySelector(`[data-stop-name="${stopId}"]`).value,
          note: document.querySelector(`[data-stop-note="${stopId}"]`).value,
          lat: document.querySelector(`[data-stop-lat="${stopId}"]`).value,
          lng: document.querySelector(`[data-stop-lng="${stopId}"]`).value,
        }) });
        await refresh();
        expandTrip(t.id);
        openTrip(t.id, { edit: true });
      } else if (deleteBtn) {
        if (!confirm("Remove this stop pin?")) return;
        await api("/api/adventures", { method: "POST", body: JSON.stringify({ action: "delete-place", id: deleteBtn.dataset.deleteStop }) });
        await refresh();
        expandTrip(t.id);
        openTrip(t.id, { edit: true });
      }
    } catch (err) { alert(err.message); }
  };
  if ($("searchStop")) $("searchStop").onclick = async () => {
    $("stopResults").innerHTML = `<p class="hint">Searching…</p>`;
    try {
      const data = await api("/api/adventures?geocode=" + encodeURIComponent($("stopPlace").value || $("stopName").value));
      $("stopResults").innerHTML = (data.results || []).map((r) => `<button class="chip" type="button" data-stop-lat="${r.lat}" data-stop-lng="${r.lng}" data-stop-name="${esc(r.name)}">${esc(r.name)}</button>`).join("") || `<p class="hint">No places found.</p>`;
    } catch (err) { $("stopResults").innerHTML = `<p class="err">${esc(err.message)}</p>`; }
  };
  if ($("stopResults")) $("stopResults").onclick = (e) => {
    const btn = e.target.closest("[data-stop-lat]");
    if (!btn) return;
    $("stopLat").value = btn.dataset.stopLat;
    $("stopLng").value = btn.dataset.stopLng;
    if (!$("stopName").value) $("stopName").value = btn.dataset.stopName;
  };
  if ($("saveStop")) $("saveStop").onclick = async () => {
    try {
      await api("/api/adventures", { method: "POST", body: JSON.stringify({
        action: "place", trip_id: t.id, name: $("stopName").value, note: $("stopNote").value,
        lat: $("stopLat").value, lng: $("stopLng").value, visit_status: $("stopStatus").value,
      }) });
      await refresh();
      expandTrip(t.id);
      openTrip(t.id, { edit: true });
    } catch (err) { alert(err.message); }
  };
}

function closeDrawer() {
  state.drawerEdit = false;
  $("drawer").classList.remove("on");
  $("backdrop").classList.remove("on");
}
$("backdrop").onclick = () => {
  closeDrawer();
  closePostcard();
};

let drawerTouchY = null;
$("drawer").addEventListener("touchstart", (e) => { drawerTouchY = e.changedTouches[0].clientY; }, { passive: true });
$("drawer").addEventListener("touchend", (e) => {
  if (drawerTouchY == null) return;
  const dy = e.changedTouches[0].clientY - drawerTouchY;
  if (dy > 80 && $("drawer").scrollTop <= 0) closeDrawer();
  drawerTouchY = null;
}, { passive: true });

async function uploadPhoto() {
  const file = $("photoFile").files[0];
  if (!file) return alert("Choose a photo first.");
  const compressed = await compressImage(file);
  await api("/api/adventures-photo", { method: "POST", body: JSON.stringify({
    trip_id: state.trip.id, caption: $("photoCaption").value, content_type: compressed.type, data_base64: compressed.data,
  }) });
  openTrip(state.trip.id, { edit: true }); refresh();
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

function openEditor(trip, preset = {}) {
  state.editingId = trip?.id || null;
  $("editTitle").textContent = trip ? "Edit adventure" : "New adventure";
  const form = $("editForm");
  form.title.value = trip?.title || "";
  form.place_name.value = trip?.place_name || "";
  form.lat.value = trip?.lat ?? "";
  form.lng.value = trip?.lng ?? "";
  form.status.value = trip?.status || preset.status || "idea";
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

document.querySelector(".add-grid").onclick = (e) => {
  const btn = e.target.closest("[data-add]");
  if (!btn) return;
  const mode = btn.dataset.add;
  state.addMode = mode;
  state.addTripId = null;
  $("addFollow").classList.add("hidden");
  $("quickPhotoFile").classList.add("hidden");
  $("quickPhotoCaption").classList.add("hidden");
  $("quickMemoryBody").classList.add("hidden");
  $("quickSaveBtn").classList.add("hidden");
  if (mode === "trip") return openEditor(null, { status: "upcoming" });
  if (mode === "dream") return openEditor(null, { status: "idea" });
  if (mode === "import") return setTab("import");
  if (mode === "family") return setTab("family");
  $("addFollow").classList.remove("hidden");
  $("addFollowHint").textContent = mode === "photo" ? "Choose a trip, then pick a photo from your camera roll." : "Choose a trip, then write the memory.";
  $("addTripPick").innerHTML = state.trips.map((t) => tripCard(t)).join("") || `<p class="hint">Add a trip first.</p>`;
  $("addTripPick").onclick = (ev) => {
    const card = ev.target.closest("[data-open]");
    if (!card) return;
    state.addTripId = card.dataset.open;
    [...$("addTripPick").children].forEach((c) => c.classList.toggle("on", c === card));
    if (mode === "photo") {
      $("quickPhotoFile").classList.remove("hidden");
      $("quickPhotoCaption").classList.remove("hidden");
    } else {
      $("quickMemoryBody").classList.remove("hidden");
    }
    $("quickSaveBtn").classList.remove("hidden");
  };
};

$("quickSaveBtn").onclick = async () => {
  if (!state.addTripId) return alert("Choose a trip first.");
  try {
    if (state.addMode === "photo") {
      const file = $("quickPhotoFile").files[0];
      if (!file) return alert("Choose a photo first.");
      const compressed = await compressImage(file);
      await api("/api/adventures-photo", { method: "POST", body: JSON.stringify({
        trip_id: state.addTripId, caption: $("quickPhotoCaption").value, content_type: compressed.type, data_base64: compressed.data,
      }) });
    } else {
      await api("/api/adventures", { method: "POST", body: JSON.stringify({ action: "memory", trip_id: state.addTripId, body: $("quickMemoryBody").value }) });
    }
    $("addFollow").classList.add("hidden");
    await refresh();
    openTrip(state.addTripId);
  } catch (err) { alert(err.message); }
};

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
    await refresh();
    if ($("drawer").classList.contains("on") && state.trip?.id) openTrip(state.trip.id, { edit: state.drawerEdit });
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
