import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../train/index.html", import.meta.url), "utf8");
const start = html.indexOf("/* cardio-pad */");
const end = html.indexOf("/* /cardio-pad */");
const src = html.slice(start, end);
const { formatCardioFig, parseCardioPad, appendPadBuffer } = new Function(`${src}; return { formatCardioFig, parseCardioPad, appendPadBuffer };`)();

test("the cardio pad source has no dash characters and keeps the steppers", () => {
  assert.equal(src.includes("\u2014"), false);
  assert.equal(src.includes("\u2013"), false);
  assert.match(html, /data-cfig/);
  assert.match(html, /aria-label="Edit \$\{label\}"/);
  assert.match(html, /openCardioPad\(cardioFig\)/);
  assert.match(html, /data-cstep/);
  assert.match(html, /bumpCardio\(cardioStep\)/);
  assert.match(html, /action: "edit-cardio"/);
  assert.match(html, /Minutes, 45:30, or 1:10:00\./);
});

test("tapping in a number accepts decimals for distance and a clock for time", () => {
  assert.equal(parseCardioPad("distance_mi", "18.25").value, 18.25);
  assert.equal(parseCardioPad("distance_mi", "0").value, 0);
  assert.equal(formatCardioFig("distance_mi", 18), "18.0");
  assert.equal(formatCardioFig("distance_mi", 18.25), "18.25");
  assert.equal(formatCardioFig("distance_mi", 0), "0");
  assert.equal(parseCardioPad("minutes", "70").value, 70);
  assert.equal(parseCardioPad("minutes", "45:30").value, 45.5);
  assert.equal(parseCardioPad("minutes", "1:10:00").value, 70);
  assert.equal(parseCardioPad("minutes", "45.5").value, 45.5);
  assert.equal(formatCardioFig("minutes", 70), "70");
  assert.equal(formatCardioFig("minutes", 45.5), "45:30");
  assert.equal(formatCardioFig("minutes", 70.5), "1:10:30");
  assert.equal(parseCardioPad("avg_hr", "142").value, 142);
  assert.equal(parseCardioPad("avg_hr", "0").value, 0);
  assert.equal(parseCardioPad("avg_hr", "30").value, 30);
  assert.equal(parseCardioPad("avg_hr", "230").value, 230);
  assert.equal(parseCardioPad("distance_yd", "1650").value, 1650);
  assert.equal(parseCardioPad("avg_power", "175").value, 175);
});

test("the pad rejects negatives, partial junk, and absurd values", () => {
  assert.equal(parseCardioPad("distance_mi", "-2").ok, false);
  assert.equal(parseCardioPad("avg_hr", "12").ok, false);
  assert.match(parseCardioPad("avg_hr", "12").error, /Heart rate/);
  assert.equal(parseCardioPad("avg_hr", "231").ok, false);
  assert.equal(parseCardioPad("distance_mi", "300").ok, true);
  assert.equal(parseCardioPad("distance_mi", "300.1").ok, false);
  assert.equal(parseCardioPad("distance_mi", "18.256").ok, false);
  assert.equal(parseCardioPad("distance_yd", "12.5").ok, false);
  assert.equal(parseCardioPad("distance_yd", "20001").ok, false);
  assert.equal(parseCardioPad("avg_power", "2501").ok, false);
  assert.equal(parseCardioPad("minutes", "1:61").ok, false);
  assert.match(parseCardioPad("minutes", "1:61").error, /Seconds/);
  assert.equal(parseCardioPad("minutes", "25:00:00").ok, false);
  assert.equal(parseCardioPad("minutes", "301", { maxMin: 300 }).ok, false);
  assert.equal(parseCardioPad("minutes", "300", { maxMin: 300 }).value, 300);
  assert.equal(parseCardioPad("minutes", "45:").incomplete, true);
  assert.equal(appendPadBuffer("0", "1", "int"), "1");
  assert.equal(appendPadBuffer("18.2", "5", "decimal"), "18.25");
  assert.equal(appendPadBuffer("18.25", "6", "decimal"), "18.25");
  assert.equal(appendPadBuffer("138", ".", "int"), "138");
  assert.equal(appendPadBuffer("45", ":", "time"), "45:");
  assert.equal(appendPadBuffer("45:", "3", "time"), "45:3");
  assert.equal(appendPadBuffer("45:30", "9", "time"), "45:30");
  assert.equal(appendPadBuffer("", "-", "decimal"), "");
});
