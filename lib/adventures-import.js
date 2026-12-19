// Parse Google Saved Maps exports: KML, KMZ, GeoJSON, and CSV.
// Coordinates in KML are lng,lat[,alt]. GeoJSON uses the same order.

import { inflateRawSync } from "node:zlib";

const MAX_PINS = 500;

export function parseImportFile({ filename = "", contentBase64, text, buffer } = {}) {
  const name = String(filename || "").toLowerCase();
  const buf = buffer
    ? Buffer.from(buffer)
    : contentBase64
      ? Buffer.from(String(contentBase64), "base64")
      : Buffer.from(String(text || ""), "utf8");
  if (!buf.length) throw Object.assign(new Error("That file is empty."), { status: 400 });

  if (name.endsWith(".kmz") || isZip(buf)) {
    const kml = extractKmlFromKmz(buf);
    return finish(parseKml(kml), "kmz");
  }
  const asText = buf.toString("utf8");
  if (name.endsWith(".geojson") || name.endsWith(".json") || looksLikeJson(asText)) {
    return finish(parseGeoJson(asText), "geojson");
  }
  if (name.endsWith(".csv") || looksLikeCsv(asText)) {
    return finish(parseCsv(asText), "csv");
  }
  if (name.endsWith(".kml") || /<kml[\s>]/i.test(asText) || /<Placemark[\s>]/i.test(asText)) {
    return finish(parseKml(asText), "kml");
  }
  throw Object.assign(new Error("Use a .kml, .kmz, .geojson, .json, or .csv export."), { status: 400 });
}

function finish(pins, format) {
  const cleaned = [];
  const seen = new Set();
  for (const pin of pins) {
    const lat = Number(pin.lat);
    const lng = Number(pin.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) continue;
    const name = String(pin.name || "Saved place").trim().slice(0, 160) || "Saved place";
    const key = `${name.toLowerCase()}|${lat.toFixed(5)}|${lng.toFixed(5)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push({
      name,
      lat,
      lng,
      note: pin.note ? String(pin.note).trim().slice(0, 2000) : "",
      folder: pin.folder ? String(pin.folder).trim().slice(0, 120) : "",
      color: pin.color || "",
      color_name: pin.color_name || "",
      style_id: pin.style_id || "",
      group_key: pin.group_key || groupKey(pin.folder, pin.color, pin.color_name),
    });
    if (cleaned.length >= MAX_PINS) break;
  }
  return { format, count: cleaned.length, pins: cleaned, groups: groupPins(cleaned) };
}

function groupKey(folder, color, colorName) {
  const layer = String(folder || "").trim() || "Map";
  const paint = String(colorName || color || "default").trim() || "default";
  return `${layer} · ${paint}`;
}

export function suggestVisitStatus(folder, colorName) {
  const text = `${folder || ""} ${colorName || ""}`.toLowerCase();
  if (/favorit|favourite|best of|black/.test(text)) return "favorite";
  if (/plan|want|might|future|bucket|dream|wish|todo|to go|upcoming|silver|white/.test(text)) return "planned";
  if (/visit|been|past|done|went|have been/.test(text)) return "visited";
  return "visited";
}

export function groupPins(pins) {
  const groups = [];
  const index = new Map();
  for (const pin of pins) {
    const key = pin.group_key || groupKey(pin.folder, pin.color, pin.color_name);
    if (!index.has(key)) {
      const group = {
        key,
        label: key,
        folder: pin.folder || "",
        color: pin.color || "",
        color_name: pin.color_name || "",
        count: 0,
        suggested: suggestVisitStatus(pin.folder, pin.color_name || pin.color),
      };
      index.set(key, group);
      groups.push(group);
    }
    index.get(key).count += 1;
  }
  return groups;
}

function isZip(buf) {
  return buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07);
}

function looksLikeJson(text) {
  const t = text.trim();
  return t.startsWith("{") || t.startsWith("[");
}

function looksLikeCsv(text) {
  const first = text.split(/\r?\n/).find((line) => line.trim());
  if (!first) return false;
  return /lat|lon|lng|longitude|latitude|title|name/i.test(first) && first.includes(",");
}

export function parseKml(xml) {
  const text = String(xml || "");
  const styles = collectKmlStyles(text);
  const pins = [];
  const re = /<Placemark[\s>]/gi;
  let match;
  while ((match = re.exec(text))) {
    const start = match.index;
    const close = text.toLowerCase().indexOf("</placemark>", start);
    const body = text.slice(start, close === -1 ? text.length : close);
    const name = decodeXml(inner(body, "name")) || "Saved place";
    const note = decodeXml(stripTags(inner(body, "description") || inner(body, "Snippet") || ""));
    const folder = enclosingFolderName(text, start);
    const styleUrl = decodeXml(inner(body, "styleUrl")).replace(/^#/, "");
    const style = resolveKmlStyle(styleUrl, styles, body);
    const coords = extractKmlCoordinates(body);
    for (const pair of coords) {
      pins.push({
        name,
        lat: pair.lat,
        lng: pair.lng,
        note,
        folder,
        color: style.color,
        color_name: style.color_name,
        style_id: styleUrl,
        group_key: groupKey(folder, style.color, style.color_name),
      });
    }
  }
  return pins;
}

export function kmlColorToHex(value) {
  const raw = String(value || "").trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{6}$/.test(raw)) return `#${raw.toLowerCase()}`;
  if (!/^[0-9a-fA-F]{8}$/.test(raw)) return "";
  const bb = raw.slice(2, 4);
  const gg = raw.slice(4, 6);
  const rr = raw.slice(6, 8);
  return `#${rr}${gg}${bb}`.toLowerCase();
}

const COLOR_WORDS = [
  ["red", "#e53935"], ["blu", "#1e88e5"], ["blue", "#1e88e5"], ["grn", "#43a047"],
  ["green", "#43a047"], ["ylw", "#fdd835"], ["yellow", "#fdd835"], ["purple", "#8e24aa"],
  ["pink", "#d81b60"], ["orange", "#fb8c00"], ["wht", "#f5f5f5"], ["white", "#f5f5f5"],
  ["black", "#212121"], ["gray", "#9e9e9e"], ["grey", "#9e9e9e"], ["brown", "#6d4c41"],
];

function colorNameFromHex(hex) {
  const value = String(hex || "").toLowerCase();
  if (!value) return "";
  const named = COLOR_WORDS.find(([, sample]) => sample === value);
  if (named) return named[0] === "blu" ? "blue" : named[0] === "grn" ? "green" : named[0] === "ylw" ? "yellow" : named[0] === "wht" ? "white" : named[0];
  return value;
}

function colorFromHref(href) {
  const text = String(href || "").toLowerCase();
  for (const [word, hex] of COLOR_WORDS) {
    if (text.includes(`${word}-`) || text.includes(`-${word}`) || text.includes(`/${word}`) || text.includes(`_${word}`)) {
      return { color: hex, color_name: word === "blu" ? "blue" : word === "grn" ? "green" : word === "ylw" ? "yellow" : word === "wht" ? "white" : word };
    }
  }
  return null;
}

function collectKmlStyles(xml) {
  const styles = {};
  const styleRe = /<Style\b([^>]*)>([\s\S]*?)<\/Style>/gi;
  let match;
  while ((match = styleRe.exec(xml))) {
    const id = attr(match[1], "id");
    if (!id) continue;
    const body = match[2];
    const icon = inner(body, "IconStyle") || body;
    const color = kmlColorToHex(inner(icon, "color"));
    const href = decodeXml(inner(inner(icon, "Icon") || icon, "href"));
    const fromHref = colorFromHref(href);
    const idHex = (id.match(/([0-9a-fA-F]{6})/) || [])[1];
    styles[id] = {
      color: color || (idHex ? `#${idHex.toLowerCase()}` : "") || fromHref?.color || "",
      color_name: colorNameFromHex(color || (idHex ? `#${idHex.toLowerCase()}` : "")) || fromHref?.color_name || "",
      href,
    };
  }
  const mapRe = /<StyleMap\b([^>]*)>([\s\S]*?)<\/StyleMap>/gi;
  while ((match = mapRe.exec(xml))) {
    const id = attr(match[1], "id");
    if (!id) continue;
    const pairs = [...match[2].matchAll(/<Pair\b[^>]*>([\s\S]*?)<\/Pair>/gi)];
    const normal = pairs.find((pair) => /<key>\s*normal\s*<\/key>/i.test(pair[1])) || pairs[0];
    const styleUrl = normal ? decodeXml(inner(normal[1], "styleUrl")).replace(/^#/, "") : "";
    styles[id] = { styleUrl, ...(styles[styleUrl] || {}) };
    const idHex = (id.match(/([0-9a-fA-F]{6})/) || [])[1];
    if (!styles[id].color && idHex) {
      styles[id].color = `#${idHex.toLowerCase()}`;
      styles[id].color_name = colorNameFromHex(styles[id].color);
    }
  }
  return styles;
}

function resolveKmlStyle(styleUrl, styles, placemarkBody) {
  const seen = new Set();
  let current = styleUrl;
  while (current && styles[current] && !seen.has(current)) {
    seen.add(current);
    const entry = styles[current];
    if (entry.color || entry.color_name) {
      return { color: entry.color || "", color_name: entry.color_name || colorNameFromHex(entry.color) };
    }
    current = entry.styleUrl;
  }
  const inline = inner(placemarkBody, "Style");
  if (inline) {
    const color = kmlColorToHex(inner(inner(inline, "IconStyle") || inline, "color"));
    if (color) return { color, color_name: colorNameFromHex(color) };
  }
  const idHex = (String(styleUrl || "").match(/([0-9a-fA-F]{6})/) || [])[1];
  if (idHex) return { color: `#${idHex.toLowerCase()}`, color_name: colorNameFromHex(`#${idHex.toLowerCase()}`) };
  return { color: "", color_name: "" };
}

function enclosingFolderName(xml, index) {
  const before = xml.slice(0, index);
  const open = Math.max(before.toLowerCase().lastIndexOf("<folder"), before.toLowerCase().lastIndexOf("<folder "));
  const close = before.toLowerCase().lastIndexOf("</folder>");
  if (open === -1 || open < close) {
    const doc = before.match(/<Document\b[\s\S]*?<name>([\s\S]*?)<\/name>/i);
    return doc ? decodeXml(doc[1]) : "";
  }
  const slice = xml.slice(open, index);
  return decodeXml(inner(slice, "name"));
}

function attr(source, name) {
  const match = String(source || "").match(new RegExp(`${name}\\s*=\\s*["']([^"']+)["']`, "i"));
  return match ? match[1] : "";
}

function extractKmlCoordinates(block) {
  const pairs = [];
  const point = block.match(/<Point[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/i);
  const source = point ? point[1] : (block.match(/<coordinates>([\s\S]*?)<\/coordinates>/i) || [])[1];
  if (!source) return pairs;
  const tokens = source.trim().split(/\s+/);
  for (const token of tokens) {
    const bits = token.split(",");
    if (bits.length < 2) continue;
    const lng = Number(bits[0]);
    const lat = Number(bits[1]);
    if (Number.isFinite(lat) && Number.isFinite(lng)) pairs.push({ lat, lng });
    if (point) break;
  }
  return pairs;
}

export function parseGeoJson(text) {
  let data;
  try { data = JSON.parse(text); } catch {
    throw Object.assign(new Error("That GeoJSON file could not be read."), { status: 400 });
  }
  const features = [];
  if (data?.type === "FeatureCollection") features.push(...(data.features || []));
  else if (data?.type === "Feature") features.push(data);
  else if (Array.isArray(data)) {
    for (const item of data) {
      if (item?.type === "Feature") features.push(item);
      else if (item?.geometry || item?.lat || item?.latitude) features.push({ type: "Feature", properties: item, geometry: item.geometry });
    }
  } else if (data?.geometry || data?.coordinates) {
    features.push({ type: "Feature", properties: data.properties || data, geometry: data.geometry || data });
  }
  const pins = [];
  for (const feature of features) {
    const props = feature.properties || {};
    const name = props.name || props.Name || props.title || props.Title || props.location?.name || "Saved place";
    const note = props.description || props.Description || props.note || props.Note || props.comment || props.Comment || props.location?.address || "";
    const geom = feature.geometry || {};
    const coords = [];
    collectGeoCoords(geom, coords);
    if (!coords.length) {
      const lat = Number(props.latitude ?? props.lat ?? props.Latitude);
      const lng = Number(props.longitude ?? props.lng ?? props.lon ?? props.Longitude);
      if (Number.isFinite(lat) && Number.isFinite(lng)) coords.push({ lat, lng });
    }
    for (const pair of coords) pins.push({ name, lat: pair.lat, lng: pair.lng, note });
  }
  return pins;
}

function collectGeoCoords(geom, out) {
  if (!geom) return;
  const type = geom.type;
  const c = geom.coordinates;
  if (type === "Point" && Array.isArray(c)) out.push({ lng: Number(c[0]), lat: Number(c[1]) });
  else if (type === "MultiPoint" && Array.isArray(c)) c.forEach((pt) => out.push({ lng: Number(pt[0]), lat: Number(pt[1]) }));
  else if (type === "LineString" && Array.isArray(c) && c[0]) out.push({ lng: Number(c[0][0]), lat: Number(c[0][1]) });
  else if (type === "Polygon" && Array.isArray(c) && c[0]?.[0]) out.push({ lng: Number(c[0][0][0]), lat: Number(c[0][0][1]) });
  else if (type === "GeometryCollection") (geom.geometries || []).forEach((g) => collectGeoCoords(g, out));
}

export function parseCsv(text) {
  const rows = parseCsvRows(String(text || ""));
  if (!rows.length) return [];
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const hasHeader = header.some((h) => /title|name|lat|lon|url|comment|note/.test(h));
  const idx = (names) => header.findIndex((h) => names.includes(h));
  const nameI = hasHeader ? idx(["title", "name", "place", "location"]) : 0;
  const noteI = hasHeader ? idx(["note", "notes", "comment", "description", "desc"]) : 1;
  const urlI = hasHeader ? idx(["url", "google maps url", "maps url", "link"]) : 2;
  const latI = hasHeader ? idx(["latitude", "lat"]) : -1;
  const lngI = hasHeader ? idx(["longitude", "lng", "lon", "long"]) : -1;
  const pins = [];
  for (const row of rows.slice(hasHeader ? 1 : 0)) {
    if (!row.length || row.every((c) => !String(c).trim())) continue;
    const name = (nameI >= 0 ? row[nameI] : row[0]) || "Saved place";
    const note = noteI >= 0 ? row[noteI] || "" : "";
    let lat = latI >= 0 ? Number(row[latI]) : NaN;
    let lng = lngI >= 0 ? Number(row[lngI]) : NaN;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      const fromUrl = coordsFromMapsUrl((urlI >= 0 ? row[urlI] : "") + " " + row.join(" "));
      if (fromUrl) { lat = fromUrl.lat; lng = fromUrl.lng; }
    }
    pins.push({ name, lat, lng, note });
  }
  return pins;
}

export function coordsFromMapsUrl(url) {
  const text = String(url || "");
  const at = text.match(/@(-?\d+\.?\d*),\s*(-?\d+\.?\d*)/);
  if (at) return { lat: Number(at[1]), lng: Number(at[2]) };
  const q = text.match(/[?&](?:q|ll|query)=(-?\d+\.?\d*),\s*(-?\d+\.?\d*)/i);
  if (q) return { lat: Number(q[1]), lng: Number(q[2]) };
  const d = text.match(/!3d(-?\d+\.?\d*)!4d(-?\d+\.?\d*)/);
  if (d) return { lat: Number(d[1]), lng: Number(d[2]) };
  const bang = text.match(/3d(-?\d+\.?\d*).*?4d(-?\d+\.?\d*)/);
  if (bang) return { lat: Number(bang[1]), lng: Number(bang[2]) };
  return null;
}

function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; }
        else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (ch !== "\r") cell += ch;
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

export function extractKmlFromKmz(buf) {
  const files = unzip(buf);
  const kmlName = Object.keys(files).find((n) => n.toLowerCase().endsWith(".kml"))
    || Object.keys(files).find((n) => n.toLowerCase().includes("doc.kml"));
  if (!kmlName) throw Object.assign(new Error("That KMZ file does not contain a KML document."), { status: 400 });
  return files[kmlName].toString("utf8");
}

export function unzip(buf) {
  const files = {};
  let offset = 0;
  while (offset + 30 <= buf.length) {
    const sig = buf.readUInt32LE(offset);
    if (sig === 0x02014b50 || sig === 0x06054b50) break;
    if (sig !== 0x04034b50) break;
    const method = buf.readUInt16LE(offset + 8);
    const flags = buf.readUInt16LE(offset + 6);
    let compSize = buf.readUInt32LE(offset + 18);
    let uncompSize = buf.readUInt32LE(offset + 22);
    const nameLen = buf.readUInt16LE(offset + 26);
    const extraLen = buf.readUInt16LE(offset + 28);
    const name = buf.slice(offset + 30, offset + 30 + nameLen).toString("utf8");
    let dataStart = offset + 30 + nameLen + extraLen;
    if (flags & 0x8) {
      const next = findNextSig(buf, dataStart);
      const dataEnd = next === -1 ? buf.length : next;
      // Data descriptor may precede the next signature. Fall back to scanning.
      const descriptor = dataEnd - dataStart;
      compSize = descriptor;
      const slice = buf.slice(dataStart, dataEnd);
      files[name] = inflateEntry(method, slice, uncompSize);
      offset = dataEnd;
      continue;
    }
    const data = buf.slice(dataStart, dataStart + compSize);
    files[name] = inflateEntry(method, data, uncompSize);
    offset = dataStart + compSize;
  }
  if (!Object.keys(files).length) {
    // Some KMZ writers put the central directory first. Walk it.
    const fromCentral = unzipFromCentral(buf);
    if (fromCentral) return fromCentral;
    throw Object.assign(new Error("That KMZ file could not be unzipped."), { status: 400 });
  }
  return files;
}

function unzipFromCentral(buf) {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) return null;
  const count = buf.readUInt16LE(eocd + 10);
  let offset = buf.readUInt32LE(eocd + 16);
  const files = {};
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(offset) !== 0x02014b50) break;
    const method = buf.readUInt16LE(offset + 10);
    const compSize = buf.readUInt32LE(offset + 20);
    const uncompSize = buf.readUInt32LE(offset + 24);
    const nameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    const localOff = buf.readUInt32LE(offset + 42);
    const name = buf.slice(offset + 46, offset + 46 + nameLen).toString("utf8");
    const localNameLen = buf.readUInt16LE(localOff + 26);
    const localExtra = buf.readUInt16LE(localOff + 28);
    const dataStart = localOff + 30 + localNameLen + localExtra;
    files[name] = inflateEntry(method, buf.slice(dataStart, dataStart + compSize), uncompSize);
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return Object.keys(files).length ? files : null;
}

function inflateEntry(method, data, uncompSize) {
  if (method === 0) return data;
  if (method === 8) {
    try { return inflateRawSync(data); } catch {
      // If a data descriptor confused the size, try anyway.
      return inflateRawSync(data.subarray(0, uncompSize || data.length));
    }
  }
  throw Object.assign(new Error("That KMZ uses an unsupported compression method."), { status: 400 });
}

function findNextSig(buf, start) {
  for (let i = start; i + 4 <= buf.length; i++) {
    if (buf[i] === 0x50 && buf[i + 1] === 0x4b && (buf[i + 2] === 0x03 || buf[i + 2] === 0x01 || buf[i + 2] === 0x05 || buf[i + 2] === 0x07)) return i;
  }
  return -1;
}

function inner(xml, tag) {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i");
  const m = xml.match(re);
  return m ? m[1] : "";
}

function stripTags(text) {
  return String(text || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function decodeXml(text) {
  return String(text || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();
}

export function buildStoredZip(filename, content) {
  const name = Buffer.from(filename, "utf8");
  const data = Buffer.from(content);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0, 6);
  local.writeUInt16LE(0, 8);
  local.writeUInt32LE(0, 10);
  local.writeUInt32LE(crc32(data), 14);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(name.length, 26);
  local.writeUInt16LE(0, 28);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0, 8);
  central.writeUInt16LE(0, 10);
  central.writeUInt32LE(0, 12);
  central.writeUInt32LE(crc32(data), 16);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(name.length, 28);
  central.writeUInt32LE(0, 42);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(46 + name.length, 12);
  eocd.writeUInt32LE(30 + name.length + data.length, 16);
  return Buffer.concat([local, name, data, central, name, eocd]);
}

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
