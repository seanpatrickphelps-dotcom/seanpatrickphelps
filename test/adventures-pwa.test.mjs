import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(join(root, "adventures/index.html"), "utf8");
const css = readFileSync(join(root, "adventures/adventures.css"), "utf8");
const js = readFileSync(join(root, "adventures/adventures.js"), "utf8");
const sw = readFileSync(join(root, "adventures/sw.js"), "utf8");
const manifest = JSON.parse(readFileSync(join(root, "adventures/manifest.webmanifest"), "utf8"));
const robots = readFileSync(join(root, "robots.txt"), "utf8");
const sitemap = readFileSync(join(root, "sitemap.xml"), "utf8");
const home = readFileSync(join(root, "index.html"), "utf8");

test("adventures stays private and installable as a scoped PWA", () => {
  assert.match(robots, /Disallow: \/adventures/);
  assert.equal(sitemap.includes("/adventures"), false);
  assert.equal(home.includes("/adventures"), false);
  assert.equal(manifest.name, "Phelps Adventures");
  assert.equal(manifest.short_name, "Adventures");
  assert.equal(manifest.start_url, "/adventures");
  assert.equal(manifest.scope, "/adventures");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.theme_color, "#17211F");
  assert.equal(manifest.background_color, "#F3F1EA");
  assert.match(html, /rel="manifest" href="\/adventures\/manifest.webmanifest"/);
  assert.match(html, /apple-touch-icon/);
  assert.match(html, /apple-mobile-web-app-capable" content="yes"/);
  assert.match(html, /apple-mobile-web-app-status-bar-style" content="black-translucent"/);
  assert.match(html, /viewport-fit=cover/);
  assert.match(html, /name="theme-color" content="#17211F"/);
  assert.equal(existsSync(join(root, "adventures/icon-192.png")), true);
  assert.equal(existsSync(join(root, "adventures/icon-512.png")), true);
  assert.equal(existsSync(join(root, "adventures/apple-touch-icon.png")), true);
});

test("service worker caches the shell and never caches private API data", () => {
  assert.match(sw, /\/adventures\/index.html/);
  assert.match(sw, /isPrivateApi/);
  assert.match(sw, /url.pathname.startsWith\("\/api\/"\)/);
  assert.doesNotMatch(sw, /cache\.put\(.*\/api\/adventures/);
  assert.match(js, /serviceWorker\.register\("\/adventures\/sw.js"/);
});

test("mobile app shell has map, trips, parks, add, and a 16px login field", () => {
  assert.match(html, /id="bottomNav"/);
  assert.match(html, /data-nav="map"/);
  assert.match(html, /data-nav="trips"/);
  assert.match(html, /data-nav="parks"/);
  assert.match(html, /data-nav="add"/);
  assert.match(html, /Back to all trips/);
  assert.match(html, /id="peekSheet"/);
  assert.match(html, /accept="image\/\*"/);
  assert.match(html, /To adventure together/);
  assert.match(css, /100dvh/);
  assert.match(css, /safe-area-inset-top/);
  assert.match(css, /safe-area-inset-bottom/);
  assert.match(css, /font-size:16px/);
  assert.match(css, /min-height:48px/);
  assert.match(js, /View pins on map/);
  assert.match(html, /Not Yet/);
  assert.match(html, /id="postcardLayer"/);
  assert.match(js, /openPostcard/);
});
