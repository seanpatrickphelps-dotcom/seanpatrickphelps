// Local preview server for /adventures. Uses an in-memory store and demo trips.
// Passwords for every family member: preview-pass
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { hashPassword } from "../lib/adventures.js";
import { seedMemoryDemo, store } from "../lib/adventures-store.js";
import { handleAuth } from "../lib/adventures-auth.js";
import adventures from "../api/adventures.js";
import photo from "../api/adventures-photo.js";
import importHandler from "../api/adventures-import.js";

process.env.ADVENTURES_MEMORY = "1";
process.env.ADVENTURES_BOOTSTRAP_SECRET = process.env.ADVENTURES_BOOTSTRAP_SECRET || "preview-bootstrap";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const PORT = Number(process.env.PORT || 4173);

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml",
  ".woff2": "font/woff2",
};

seedMemoryDemo();
const hash = await hashPassword("preview-pass");
for (const member of await store.members()) await store.setPassword(member.id, hash);

function mockRes(nodeRes) {
  return {
    statusCode: 200,
    headers: {},
    setHeader(k, v) { this.headers[k] = v; nodeRes.setHeader(k, v); },
    status(code) { this.statusCode = code; nodeRes.statusCode = code; return this; },
    send(body) {
      for (const [k, v] of Object.entries(this.headers)) nodeRes.setHeader(k, v);
      nodeRes.statusCode = this.statusCode;
      nodeRes.end(body);
    },
    end(body) {
      nodeRes.statusCode = this.statusCode;
      nodeRes.end(body);
    },
  };
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { return {}; }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (url.pathname.startsWith("/api/adventures")) {
    const body = req.method === "POST" ? await readBody(req) : {};
    const fakeReq = {
      method: req.method,
      headers: req.headers,
      body,
      query: Object.fromEntries(url.searchParams.entries()),
    };
    const fakeRes = mockRes(res);
    if (url.pathname === "/api/adventures-auth") return handleAuth(fakeReq, fakeRes);
    if (url.pathname === "/api/adventures-photo") return photo(fakeReq, fakeRes);
    if (url.pathname === "/api/adventures-import") return importHandler(fakeReq, fakeRes);
    if (url.pathname === "/api/adventures") return adventures(fakeReq, fakeRes);
    res.statusCode = 404;
    return res.end("Not found");
  }

  let path = url.pathname === "/" ? "/index.html" : url.pathname;
  if (path === "/adventures" || path === "/adventures/") path = "/adventures/index.html";
  const file = normalize(join(root, path));
  if (!file.startsWith(root) || !existsSync(file) || !statSync(file).isFile()) {
    res.statusCode = 404;
    return res.end("Not found");
  }
  res.setHeader("Content-Type", TYPES[extname(file)] || "application/octet-stream");
  if (path.startsWith("/adventures")) res.setHeader("X-Robots-Tag", "noindex, nofollow");
  if (path === "/adventures/sw.js") {
    res.setHeader("Service-Worker-Allowed", "/adventures");
    res.setHeader("Cache-Control", "no-cache");
  }
  res.end(readFileSync(file));
});

server.listen(PORT, () => {
  console.log(`Adventures preview: http://127.0.0.1:${PORT}/adventures`);
  console.log("Family login password for this preview: preview-pass");
});
