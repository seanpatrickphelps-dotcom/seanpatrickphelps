// Resolve Google Photos shared-album items for /adventures pin media.
// Originals stay in Google Photos. This module never writes files to disk
// or to the adventures-photos bucket.
//
// Official Library API access to a user's existing albums ended in 2025.
// Shared album pages still include item ids and temporary display URLs.
// Those URLs expire, so the app stores item ids and resolves fresh URLs
// after a family login. This path is unofficial and can break if Google
// changes the shared-album page.

const ALBUM_HOSTS = new Set(["photos.app.goo.gl", "photos.google.com", "photos.google.com."]);
const CACHE_MS = 45 * 60 * 1000;
const MAX_PAGES = 20;
const FETCH_MS = 20000;
const albumCache = new Map();

export function isGooglePhotosAlbumUrl(value) {
  try {
    const url = new URL(String(value || ""));
    if (url.protocol !== "https:" && url.protocol !== "http:") return false;
    const host = url.hostname.replace(/^www\./, "").toLowerCase();
    if (host === "photos.app.goo.gl") return url.pathname.length > 1;
    if (host === "photos.google.com") return /\/(share|album)\//.test(url.pathname);
    return false;
  } catch {
    return false;
  }
}

export function cleanGphotosId(value) {
  const text = String(value || "").trim();
  if (!/^AF1Qip[A-Za-z0-9_-]{10,200}$/.test(text)) return null;
  return text;
}

export function cleanAlbumItem(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 20000) return null;
  return n;
}

export function googlePhotosMediaUrl(baseUrl, size = "thumb") {
  const base = String(baseUrl || "").split("=")[0];
  if (!/^https:\/\/lh3\.googleusercontent\.com\//.test(base)) return null;
  if (size === "video") return `${base}=m22`;
  if (size === "full") return `${base}=w1600-h1600`;
  if (size === "poster") return `${base}=w800-h800`;
  return `${base}=w480-h480`;
}

export function parseSharedAlbumHtml(html, pageUrl = "") {
  const text = String(html || "");
  const parsed = extractDs1(text);
  const items = [];
  const rawItems = Array.isArray(parsed?.[1]) ? parsed[1] : [];
  for (const raw of rawItems) {
    const item = normalizeAlbumItem(raw, items.length + 1);
    if (item) items.push(item);
  }
  if (!items.length) {
    for (const item of fallbackAlbumItems(text)) items.push(item);
  }
  const share = shareIdsFromUrl(pageUrl) || shareIdsFromHtml(text);
  return {
    items,
    nextToken: typeof parsed?.[2] === "string" && parsed[2] ? parsed[2] : null,
    albumId: share?.albumId || null,
    albumKey: share?.albumKey || null,
  };
}

export function parseBatchExecute(text) {
  let raw = String(text || "").trim();
  if (raw.startsWith(")]}'")) raw = raw.slice(4).trim();
  const rpc = JSON.parse(raw);
  const payload = rpc?.[0]?.[2];
  const inner = typeof payload === "string" ? JSON.parse(payload) : payload;
  const items = [];
  for (const rawItem of inner?.[1] || []) {
    const item = normalizeAlbumItem(rawItem, items.length + 1);
    if (item) items.push(item);
  }
  return {
    items,
    nextToken: typeof inner?.[2] === "string" && inner[2] ? inner[2] : null,
  };
}

export async function loadSharedAlbum(albumUrl, { fetchImpl = fetch } = {}) {
  const key = String(albumUrl || "").trim();
  if (!isGooglePhotosAlbumUrl(key)) {
    const err = new Error("Paste a Google Photos shared album link.");
    err.status = 400;
    throw err;
  }
  const cached = albumCache.get(key);
  if (cached && cached.expires > Date.now()) return cached.album;
  const album = await fetchSharedAlbum(key, fetchImpl);
  albumCache.set(key, { album, expires: Date.now() + CACHE_MS });
  return album;
}

export function findAlbumMedia(album, { gphotos_id, album_item } = {}) {
  const items = album?.items || [];
  const id = cleanGphotosId(gphotos_id);
  if (id) {
    const match = items.find((item) => item.id === id);
    if (match) return match;
  }
  const index = cleanAlbumItem(album_item);
  if (index) return items[index - 1] || null;
  return null;
}

export async function fetchGooglePhotosBytes(baseUrl, size, { fetchImpl = fetch, range } = {}) {
  const url = googlePhotosMediaUrl(baseUrl, size);
  if (!url) {
    const err = new Error("That Google Photos item cannot be displayed.");
    err.status = 502;
    throw err;
  }
  const headers = { "User-Agent": "PhelpsAdventures/1.0 (seanpatrickphelps.com/adventures)" };
  if (range) headers.Range = range;
  const response = await fetchWithTimeout(url, { headers }, fetchImpl);
  if (!response.ok && response.status !== 206) {
    const err = new Error("Google Photos did not return that item.");
    err.status = 502;
    throw err;
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  return {
    status: response.status,
    bytes,
    contentType: response.headers.get("content-type") || (size === "video" ? "video/mp4" : "image/jpeg"),
    contentRange: response.headers.get("content-range"),
    acceptRanges: response.headers.get("accept-ranges") || "bytes",
    contentLength: response.headers.get("content-length"),
  };
}

export function resetAlbumCache() {
  albumCache.clear();
}

async function fetchSharedAlbum(albumUrl, fetchImpl) {
  const page = await fetchWithTimeout(albumUrl, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; PhelpsAdventures/1.0)" },
    redirect: "follow",
  }, fetchImpl);
  if (!page.ok) {
    const err = new Error("That Google Photos album could not be opened.");
    err.status = 502;
    throw err;
  }
  const html = await page.text();
  const first = parseSharedAlbumHtml(html, page.url || albumUrl);
  const items = [...first.items];
  let token = first.nextToken;
  let pages = 1;
  while (token && first.albumId && first.albumKey && pages < MAX_PAGES) {
    const next = await fetchAlbumPage(first.albumId, first.albumKey, token, fetchImpl);
    const seen = new Set(items.map((item) => item.id));
    for (const item of next.items) {
      if (seen.has(item.id)) continue;
      items.push({ ...item, album_item: items.length + 1 });
      seen.add(item.id);
    }
    if (!next.nextToken || next.nextToken === token) break;
    token = next.nextToken;
    pages += 1;
  }
  return {
    albumUrl,
    items: items.map((item, index) => ({ ...item, album_item: index + 1 })),
  };
}

async function fetchAlbumPage(albumId, albumKey, token, fetchImpl) {
  const rpcArgs = JSON.stringify([albumId, token, null, albumKey]);
  const body = new URLSearchParams({
    "f.req": JSON.stringify([[["snAcKc", rpcArgs, null, "generic"]]]),
  });
  const response = await fetchWithTimeout("https://photos.google.com/_/PhotosUi/data/batchexecute", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
      "User-Agent": "Mozilla/5.0 (compatible; PhelpsAdventures/1.0)",
    },
    body,
  }, fetchImpl);
  if (!response.ok) {
    const err = new Error("Google Photos album paging failed.");
    err.status = 502;
    throw err;
  }
  return parseBatchExecute(await response.text());
}

async function fetchWithTimeout(url, options, fetchImpl) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_MS);
  try {
    return await fetchImpl(url, { ...options, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

function extractDs1(html) {
  const marker = html.indexOf("AF_initDataCallback({key: 'ds:1'");
  const alt = marker === -1 ? html.indexOf('AF_initDataCallback({key: "ds:1"') : marker;
  if (alt === -1) return null;
  const dataAt = html.indexOf("data:", alt);
  if (dataAt === -1) return null;
  const start = html.indexOf("[", dataAt);
  if (start === -1) return null;
  const json = sliceJsonArray(html, start);
  if (!json) return null;
  try { return JSON.parse(json); } catch { return null; }
}

function sliceJsonArray(text, start) {
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escape) escape = false;
      else if (ch === "\\") escape = true;
      else if (ch === "\"") inString = false;
      continue;
    }
    if (ch === "\"") inString = true;
    else if (ch === "[") depth += 1;
    else if (ch === "]") {
      depth -= 1;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

function normalizeAlbumItem(raw, albumItem) {
  if (!Array.isArray(raw) || typeof raw[0] !== "string") return null;
  const id = cleanGphotosId(raw[0]);
  const baseUrl = Array.isArray(raw[1]) && typeof raw[1][0] === "string" ? raw[1][0] : null;
  if (!id || !baseUrl || !baseUrl.startsWith("https://lh3.googleusercontent.com/")) return null;
  return {
    id,
    baseUrl: baseUrl.split("=")[0],
    album_item: albumItem,
    is_video: albumItemLooksLikeVideo(raw),
    width: Number(raw[1]?.[1]) || null,
    height: Number(raw[1]?.[2]) || null,
  };
}

function albumItemLooksLikeVideo(raw) {
  const blob = JSON.stringify(raw);
  return /"video"|video\/|,\s*\[\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*null\s*,\s*null\s*,\s*\[/.test(blob)
    || (Array.isArray(raw[9]) && raw[9].length > 0);
}

function fallbackAlbumItems(html) {
  const items = [];
  const seen = new Set();
  const re = /"(AF1Qip[A-Za-z0-9_-]{10,200})"[\s\S]{0,400}?(https:\/\/lh3\.googleusercontent\.com\/[^"\\]+)/g;
  let match;
  while ((match = re.exec(html))) {
    const id = cleanGphotosId(match[1]);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    items.push({
      id,
      baseUrl: match[2].split("=")[0],
      album_item: items.length + 1,
      is_video: false,
    });
  }
  return items;
}

function shareIdsFromUrl(value) {
  try {
    const url = new URL(value);
    const parts = url.pathname.split("/").filter(Boolean);
    const shareAt = parts.indexOf("share");
    const albumId = shareAt >= 0 ? parts[shareAt + 1] : parts[parts.length - 1];
    const albumKey = url.searchParams.get("key");
    if (albumId && albumKey) return { albumId, albumKey };
    return null;
  } catch {
    return null;
  }
}

function shareIdsFromHtml(html) {
  const canonical = html.match(/<link[^>]+rel="canonical"[^>]+href="([^"]+)"/i);
  if (canonical) {
    const fromCanonical = shareIdsFromUrl(canonical[1].replace(/&amp;/g, "&"));
    if (fromCanonical) return fromCanonical;
  }
  const key = html.match(/[?&]key=([A-Za-z0-9_-]{8,80})/);
  const share = html.match(/\/share\/([A-Za-z0-9_-]{20,120})/);
  if (share && key) return { albumId: share[1], albumKey: key[1] };
  return null;
}

export { ALBUM_HOSTS };
