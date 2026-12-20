import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(join(root, "adventures/index.html"), "utf8");
const css = readFileSync(join(root, "adventures/adventures.css"), "utf8");
const js = readFileSync(join(root, "adventures/adventures.js"), "utf8");
const preview = readFileSync(join(root, "scripts/adventures-preview.mjs"), "utf8");

test("trip details keep a calm layout with photos, stops, and a small menu", () => {
  assert.match(js, /function tripBrowseHtml/);
  assert.match(js, /function tripPhotoStripHtml/);
  assert.match(js, /function tripPlainLinksHtml/);
  assert.match(js, /function tripMenuHtml/);
  assert.match(js, /trip-values/);
  assert.match(js, /Open itinerary doc/);
  assert.match(js, /View pins on map/);
  assert.match(js, /Graduate to Past/);
  assert.match(js, /Done editing/);
  assert.match(js, /postcardAddressee/);
  assert.doesNotMatch(js, /data-drawer-tab="stops"/);
  assert.doesNotMatch(js, /data-drawer-tab="links"/);
  assert.doesNotMatch(js, /id="drawerTabs"/);
  assert.match(js, /opts\.edit/);
  assert.match(js, /tripBrowseHtml\(trip, \{ edit: false \}\)/);
  assert.match(css, /\.trip-photo-row/);
  assert.match(css, /\.trip-plain-links/);
  assert.match(css, /\.trip-menu/);
  assert.match(css, /\.stop-card\.quiet/);
  assert.match(html, /id="postcardFullDetails"/);
  assert.match(html, /Who went/);
});

test("edit-only forms stay out of the normal trip view markup helpers", () => {
  assert.match(js, /if \(!memories\.length && !edit\) return ""/);
  assert.match(js, /if \(!places\.length && !edit\) return ""/);
  assert.match(js, /\$\{edit \? tripEditFormsHtml\(trip\) : ""\}/);
  assert.match(js, /id="saveDay"/);
  assert.match(js, /id="saveLink"/);
  assert.match(js, /id="saveStop"/);
  assert.match(js, /id="saveMemory"/);
  assert.match(js, /id="savePhoto"/);
  assert.match(js, /pinMediaFormHtml/);
  assert.match(js, /function tripStopCardHtml/);
  assert.match(js, /if \(!edit\) \{/);
});

test("preview sample trip uses fictional South Florida data only", () => {
  assert.match(preview, /seedPreviewSouthFloridaSample/);
  assert.match(preview, /sample-south-florida-itinerary/);
  assert.match(preview, /Sample Miami album/);
  assert.match(preview, /preview-sample/);
  assert.doesNotMatch(preview, /photos\.app\.goo\.gl/);
  assert.doesNotMatch(preview, /AF1Qip/);
});
