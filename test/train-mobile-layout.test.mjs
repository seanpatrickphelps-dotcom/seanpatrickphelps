import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../train/index.html", import.meta.url), "utf8");
const head = html.slice(0, html.indexOf("</head>"));

test("viewport meta is in the head and uses the device width", () => {
  const tags = [...head.matchAll(/<meta\s+name="viewport"\s+content="([^"]*)"/g)].map((m) => m[1]);
  assert.equal(tags.length, 1, "one viewport meta, in the head");
  assert.match(tags[0], /(^|,)\s*width=device-width\s*(,|$)/);
  assert.match(tags[0], /initial-scale=1(?!\d)/);
  assert.doesNotMatch(tags[0], /width=\d/);
  assert.doesNotMatch(tags[0], /maximum-scale|user-scalable\s*=\s*no/);
});

test("daily rows stay stacked instead of stretching to fill the screen", () => {
  const rule = html.match(/\.metrics\{[^}]*\}/);
  assert.ok(rule, "metrics rule");
  assert.match(rule[0], /justify-content:flex-start/);
  assert.doesNotMatch(html, /space-evenly/);
  assert.match(html, /\.acts\{[^}]*margin-top:auto/);
});

test("a logged set opens an editor with a rust Save and a secondary Delete", () => {
  const sheet = html.slice(html.indexOf('id="setSheet"'), html.indexOf('id="swapShade"'));
  assert.match(sheet, /id="saveEdit"/);
  assert.match(sheet, /btn rust pill/);
  assert.match(html, /Delete this set\?/);
  assert.match(html, /data-edit-step="-1"/);
  assert.match(html, /data-edit-step="1"/);
  assert.match(html, /function openSetEditor/);
  assert.match(html, /action: "edit-set"/);
  assert.match(html, /action: "delete-set"/);
  assert.equal(sheet.includes("\u2014"), false);
  assert.equal(html.slice(html.indexOf("function editorHtml"), html.indexOf("function syncEditor")).includes("btn rust"), false);
  const danger = html.match(/#setSheet \.btn\.danger\{[^}]*\}/);
  assert.ok(danger, "delete button style");
  assert.match(danger[0], /background:transparent/);
  assert.doesNotMatch(danger[0], /background:var\(--rust\)/);
});

test("only an explicit complete writes a set", () => {
  const save = html.slice(html.indexOf("function saveSet"), html.indexOf("async function writeSet"));
  const write = html.slice(html.indexOf("async function writeSet"), html.indexOf("async function removeCurrentExercise"));
  const cap = html.slice(html.indexOf("function captureSets"), html.indexOf("async function chooseSwap"));
  assert.match(save, /classList\.contains\("checked"\)/);
  assert.match(write, /classList\.contains\("checked"\)/);
  assert.match(cap, /classList\.contains\("checked"\)/);
  assert.match(html, /function abandonDrafts/);
  assert.match(html, /data-jump=/);
  assert.match(html, /action: "delete-exercise"/);
});

test("the bench block offers cardio without starting prep", () => {
  const days = html.slice(html.indexOf("function renderUpperDays"), html.indexOf("function currentWeekIndex"));
  assert.match(days, /data-pick="cardio"/);
  const pick = html.slice(html.indexOf("function showSportPick"), html.indexOf("async function showCardioPreview"));
  assert.match(pick, /inPrep\(\)/);
  assert.match(pick, /_easy/);
  const choice = html.slice(html.indexOf("function showChoice"), html.indexOf("function liftQuery"));
  assert.match(choice, /does not start prep|Lifting stays on the five days/);
  assert.equal(choice.includes("\u2014"), false);
});

test("the prep picker fits the phone and groups each muscle", () => {
  assert.match(html, /grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\)/);
  assert.match(html, /const LIFT_ROWS = \["push_a", "push_b", "pull_a", "pull_b", "legs_a", "legs_b"\]/);
  const menu = html.slice(html.indexOf("function showLiftMenu"), html.indexOf("async function showLiftPick"));
  assert.match(menu, /LIFT_ROWS/);
  assert.match(menu, /markPick\("lift"\)/);
  const sport = html.slice(html.indexOf("function showSportPick"), html.indexOf("async function showCardioPreview"));
  assert.match(sport, /markPick\("cardio"\)/);
  assert.match(html, /\.choice button\.on,\.sportpick button\.on\{background:var\(--snow\)/);
  assert.doesNotMatch(html.slice(html.indexOf(".choice button.on"), html.indexOf(".planline")), /--rust/);
});

test("the today line stays the prescription instead of listing logged sets", () => {
  const fn = html.slice(html.indexOf("function syncToday"), html.indexOf("function spreadNextDefaults"));
  assert.match(fn, /dataset\.rx/);
  assert.doesNotMatch(fn, /join\(/);
  assert.match(html, /body\.focus \.ex\.on \.lt \.v\.today\{[^}]*white-space:nowrap/);
});

test("calendar and history name a split or a sport instead of a W number", () => {
  assert.match(html, /pull_a: "Pull A"/);
  assert.match(html, /function sessionTag/);
  assert.match(html, /shown\.map\(sessionTag\)/);
  assert.match(html, /sessionTitle\(s\)/);
  assert.match(html, /sessionMeta\(s\)/);
  assert.match(html, /function sessionFamily/);
  assert.match(html, /linear-gradient\(135deg, var\(--a\) 50%, var\(--b\) 50%\)/);
  assert.match(html, /FAMCOL = \{ push: "#164E78", pull: "#4C3C78", legs: "#1E5C38", cardio: "#0C5C62", early: "#6A4A27", f3: "#5A3D6B" \}/);
  assert.doesNotMatch(html, /FAMCOL = \{[^}]*#BC5E38/);
  assert.doesNotMatch(html, /\.cal \.c\.fill[^{]*\{[^}]*rust/);
  assert.match(html, /--rust:#BC5E38/);
  assert.match(html, /\.cal \.c\{[^}]*min-width:0/);
  assert.match(html, /\.cal \.c \.wd\{[^}]*white-space:nowrap/);
  assert.match(html, /\.cal \.c \.wd\{[^}]*font-size:9px/);
  const sw = readFileSync(new URL("../train/sw.js", import.meta.url), "utf8");
  assert.match(sw, /const VERSION = "train-v40"/);
  const api = readFileSync(new URL("../api/train-next.js", import.meta.url), "utf8");
  assert.match(api, /modality,sport,split_key/);
  assert.equal(html.includes("\u2014"), false);
});

test("the phone column is full width until the desktop breakpoint", () => {
  const main = html.match(/body\.in main\{[^}]*\}/);
  assert.ok(main, "main rule");
  assert.match(main[0], /max-width:none/);
  assert.doesNotMatch(main[0], /max-width:\s*520px/);
  const desktop = html.match(/@media \(min-width:\s*800px\)\{[^}]*\}/);
  assert.ok(desktop, "desktop breakpoint");
  assert.match(desktop[0], /max-width:720px/);
  assert.match(html, /-webkit-text-size-adjust:100%/);
});
