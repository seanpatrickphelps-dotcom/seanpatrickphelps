// Training Log 3.0. Pure planning, progression, and the 70.3 estimate.
// The five-day upper block stays in place until a real 225 lb bench, or until
// he overrides it. Nothing here writes to the database.

import { suggest, normalizeName, schemaMissing } from "./train.js";

export const RACE_DATE = "2027-07-10";
export const RACE_NAME = "Ironman 70.3 Muncie";
export const BENCH_GOAL = 225;
export const SWIM_YD = 2112;
export const BIKE_MI = 56;
export const RUN_MI = 13.1;
export const T1_SEC = 4 * 60;
export const T2_SEC = 3 * 60;
export const RACE_FTP_FRACTION = 0.72;
export const V3_MIGRATION = "supabase/migrations/20261128_train_v3.sql";

export const ESTIMATE_DETAIL = "Estimate. Swim uses recent pace over 1.2 miles. The bike is 72% of FTP on a flat course, or recent long-ride speed when power is missing. The run is slower than threshold to leave room for the bike. Transitions are 4 minutes and 3 minutes.";

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const SPLIT_ORDER = ["push_a", "pull_a", "legs_a", "push_b", "pull_b", "legs_b"];

const CDA = 0.3;
const RHO = 1.18;
const CRR = 0.005;
const G = 9.80665;
const BIKE_KG = 10;

function lift(name, kind, sets, repLow, repHigh, extra = {}) {
  return {
    name, kind, sets, rep_low: repLow, rep_high: repHigh,
    increment: extra.increment ?? (kind === "bodyweight" ? null : 5),
    unilateral: !!extra.unilateral,
    start_load: extra.start_load ?? null,
    heavy_offset: extra.heavy_offset ?? null,
  };
}

// The earlier push, pull, and legs split is not in git history. These sessions
// use the lifts already on his log, shorter than the five-day block so a day
// can also hold cardio. Bulgarian split squat is the single-leg slot.
export const SPLITS = {
  push_a: {
    key: "push_a", label: "Push A", day: 11,
    title: "Bench",
    warm: ["Band pull-apart x 15", "Scapular push-up x 8", "Empty-bar bench x 10, smooth", "Light bench, two sets of 5"],
    exercises: [
      lift("Barbell Bench Press", "primary", 4, 4, 6, { increment: 5, start_load: 150, heavy_offset: 15 }),
      lift("Incline Dumbbell Press", "double", 3, 6, 10, { increment: 5, start_load: 35 }),
      lift("Seated DB Shoulder Press", "double", 3, 6, 10, { increment: 5, start_load: 40 }),
      lift("Triceps Pushdown", "double", 3, 8, 12, { increment: 5, start_load: 50 }),
      lift("Lateral Raise", "double", 2, 12, 15, { increment: 2.5, start_load: 10 }),
    ],
  },
  push_b: {
    key: "push_b", label: "Push B", day: 12,
    title: "Shoulders",
    warm: ["Band pull-apart x 15", "Wall slide x 8", "Light dumbbell press x 10"],
    exercises: [
      lift("Seated DB Shoulder Press", "double", 4, 6, 8, { increment: 5, start_load: 40 }),
      lift("Machine Chest Press", "double", 3, 8, 12, { increment: 5, start_load: 90 }),
      lift("Single-Arm Landmine Press", "double", 3, 8, 8, { increment: 5, start_load: 45, unilateral: true }),
      lift("Overhead Triceps Extension", "double", 3, 8, 12, { increment: 2.5, start_load: 25 }),
      lift("Lateral Raise", "double", 2, 12, 15, { increment: 2.5, start_load: 10 }),
    ],
  },
  pull_a: {
    key: "pull_a", label: "Pull A", day: 13,
    title: "Row",
    warm: ["Dead hang x 20 sec", "Band pull-apart x 15", "Light row x 10"],
    exercises: [
      lift("Barbell Row", "primary", 4, 6, 8, { increment: 5, start_load: 115 }),
      lift("Pull-Up", "bodyweight", 3, 5, 10),
      lift("Seated Cable Row", "double", 3, 8, 12, { increment: 5, start_load: 120 }),
      lift("Hammer Curl", "double", 2, 8, 12, { increment: 2.5, start_load: 20 }),
      lift("Farmer Carry", "carry", 3, 30, 40, { increment: 10, start_load: 100 }),
    ],
  },
  pull_b: {
    key: "pull_b", label: "Pull B", day: 14,
    title: "Pulldown",
    warm: ["Band pull-apart x 15", "Scapular pull-up x 8", "Light pulldown x 10"],
    exercises: [
      lift("Chest-Supported Row", "double", 4, 6, 8, { increment: 5, start_load: 90 }),
      lift("Neutral-Grip Pulldown", "double", 3, 8, 10, { increment: 5, start_load: 130 }),
      lift("Single-Arm DB Row", "double", 3, 8, 12, { increment: 5, start_load: 35, unilateral: true }),
      lift("Rear Delt Fly", "double", 3, 12, 15, { increment: 2.5, start_load: 15 }),
      lift("Incline Curl", "double", 2, 10, 12, { increment: 2.5, start_load: 15 }),
    ],
  },
  legs_a: {
    key: "legs_a", label: "Legs A", day: 15,
    title: "Hinge",
    warm: ["90/90 hip switch x 6", "Glute bridge x 12", "Bodyweight squat x 8"],
    exercises: [
      lift("Romanian Deadlift", "primary", 4, 5, 8, { increment: 5, start_load: 185 }),
      lift("Controlled Leg Press", "double", 3, 8, 10, { increment: 10, start_load: 180 }),
      lift("Seated Hamstring Curl", "double", 3, 8, 12, { increment: 5, start_load: 90 }),
      lift("Standing Calf Raise", "double", 3, 10, 15, { increment: 5, start_load: 135 }),
      lift("Pallof Press", "double", 2, 8, 10, { increment: 2.5, start_load: 25, unilateral: true }),
    ],
  },
  legs_b: {
    key: "legs_b", label: "Legs B", day: 16,
    title: "Hips",
    warm: ["Glute bridge x 12", "Bodyweight split squat x 6 a side", "Easy hip opener x 5 a side"],
    exercises: [
      lift("Barbell Hip Thrust", "double", 4, 6, 10, { increment: 5, start_load: 185 }),
      lift("Bulgarian Split Squat", "double", 3, 6, 10, { increment: 5, start_load: 25, unilateral: true }),
      lift("45 Degree Back Extension", "double", 3, 10, 15, { increment: 5, start_load: 0 }),
      lift("Standing Calf Raise", "double", 3, 12, 15, { increment: 5, start_load: 135 }),
      lift("Dead Bug", "bodyweight", 2, 6, 8, { unilateral: true }),
    ],
  },
};

const SPORT_DAY = { swim: 21, bike: 22, run: 23, brick: 24 };

const PATTERNS = {
  base: [
    ["push_a", "swim_easy"],
    [null, "bike_endurance"],
    ["pull_a", "run_easy"],
    [null, "swim_drill"],
    ["legs_a", null],
    [null, "bike_long"],
    [null, "run_long"],
  ],
  build: [
    ["push_a", "swim_tempo"],
    [null, "bike_tempo"],
    ["pull_a", "run_tempo"],
    [null, "swim_easy"],
    ["legs_a", null],
    [null, "brick_long"],
    [null, "run_long"],
  ],
  peak: [
    ["push_a", null],
    [null, "swim_race"],
    ["pull_a", "bike_race"],
    [null, "run_race"],
    ["legs_a", null],
    [null, "brick_race"],
    [null, null],
  ],
  taper: [
    ["push_a", "swim_easy"],
    [null, "bike_easy"],
    ["pull_a", "run_easy"],
    [null, null],
    ["legs_a", null],
    [null, "brick_easy"],
    [null, null],
  ],
  race: [
    ["push_a", "swim_open"],
    [null, "bike_open"],
    [null, "run_open"],
    [null, null],
    [null, "race_openers"],
    ["race", null],
    [null, null],
  ],
};

const SESSION_META = {
  swim_easy: { sport: "swim", title: "Easy swim" },
  swim_drill: { sport: "swim", title: "Swim drills" },
  swim_tempo: { sport: "swim", title: "Swim tempo" },
  swim_race: { sport: "swim", title: "Race-pace swim" },
  swim_open: { sport: "swim", title: "Open the swim" },
  bike_endurance: { sport: "bike", title: "Steady bike" },
  bike_long: { sport: "bike", title: "Long bike" },
  bike_tempo: { sport: "bike", title: "Bike tempo" },
  bike_race: { sport: "bike", title: "Race-pace bike" },
  bike_easy: { sport: "bike", title: "Easy bike" },
  bike_open: { sport: "bike", title: "Open the bike" },
  run_easy: { sport: "run", title: "Easy run" },
  run_long: { sport: "run", title: "Long run" },
  run_tempo: { sport: "run", title: "Run tempo" },
  run_race: { sport: "run", title: "Race-pace run" },
  run_open: { sport: "run", title: "Open the run" },
  brick_long: { sport: "brick", title: "Brick" },
  brick_race: { sport: "brick", title: "Race brick" },
  brick_easy: { sport: "brick", title: "Easy brick" },
  race_openers: { sport: "brick", title: "Openers" },
};

export function parseISODate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
  if (!m) return null;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const check = new Date(ms);
  if (check.getUTCFullYear() !== Number(m[1]) || check.getUTCMonth() !== Number(m[2]) - 1 || check.getUTCDate() !== Number(m[3])) return null;
  return ms;
}

export function isoDate(ms) {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

export function addDays(iso, n) {
  const ms = parseISODate(iso);
  if (ms == null) return null;
  return isoDate(ms + n * 86400000);
}

export function mondayOf(iso) {
  const ms = parseISODate(iso);
  if (ms == null) return null;
  const day = new Date(ms).getUTCDay();
  const delta = day === 0 ? -6 : 1 - day;
  return addDays(iso, delta);
}

export function formatClock(seconds) {
  if (seconds == null || !Number.isFinite(Number(seconds)) || Number(seconds) < 0) return "";
  const s = Math.round(Number(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  return `${m}:${String(sec).padStart(2, "0")}`;
}

export function formatPace(seconds, unit) {
  const clock = formatClock(seconds);
  if (!clock) return "";
  if (unit === "100") return `${clock} /100 yd`;
  if (unit === "mi") return `${clock} /mi`;
  return clock;
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

export function isStrengthBenchName(name) {
  const n = String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  if (!/\bbench press\b/.test(n)) return false;
  if (/\bdumbbell\b|\bdb\b|\bvolume\b|\bclose grip\b|\bfloor\b|\bmachine\b|\bincline\b/.test(n)) return false;
  return true;
}

export function benchUnlockFromSet(set) {
  if (!set || set.completed === false) return false;
  const kind = set.set_kind || set.setKind || "work";
  if (kind !== "work" && kind !== "heavy") return false;
  if (!isStrengthBenchName(set.name)) return false;
  const load = Number(set.load);
  const reps = Number(set.reps);
  return Number.isFinite(load) && load >= BENCH_GOAL && Number.isFinite(reps) && reps >= 1;
}

export function benchMilestone(sets) {
  let best = null;
  let first = null;
  for (const set of sets || []) {
    if (set.completed === false) continue;
    const kind = set.set_kind || "work";
    if (kind !== "work" && kind !== "heavy") continue;
    if (!isStrengthBenchName(set.name)) continue;
    const load = Number(set.load);
    const reps = Number(set.reps);
    if (!Number.isFinite(load) || !Number.isFinite(reps) || reps < 1) continue;
    const row = { load, reps, date: set.session_date || set.date || null, id: set.id ?? null };
    if (!best || load > best.load || (load === best.load && reps > best.reps)) best = row;
    if (load >= BENCH_GOAL && (!first || String(row.date || "") < String(first.date || "9999") || (row.date === first.date && (row.id ?? 0) < (first.id ?? 0)))) first = row;
  }
  const bestLoad = best ? best.load : 0;
  return {
    goal: BENCH_GOAL,
    best,
    remaining: Math.max(0, BENCH_GOAL - bestLoad),
    pct: Math.round(Math.max(0, Math.min(100, (bestLoad / BENCH_GOAL) * 100)) * 10) / 10,
    hit: !!first,
    first,
  };
}

export function resolvePhase({ override, switchedOn, milestone, today }) {
  const manual = override === "upper" || override === "ironman" ? override : null;
  const hit = milestone?.hit ? milestone : benchMilestone([]);
  if (manual === "upper") {
    return { phase: "upper", source: "override", switchedOn: null, milestone: hit };
  }
  if (manual === "ironman") {
    return { phase: "ironman", source: "override", switchedOn: switchedOn || today, milestone: hit };
  }
  if (hit?.hit && hit.first?.date) {
    return { phase: "ironman", source: "bench", switchedOn: hit.first.date, milestone: hit };
  }
  return { phase: "upper", source: "auto", switchedOn: null, milestone: hit };
}

function variantKey(key, weekIndex) {
  if (!key || key === "race") return key;
  if (weekIndex % 2 === 0) return key;
  return key.endsWith("_a") ? key.replace("_a", "_b") : key;
}

function phaseCounts(labels) {
  const counts = {};
  for (const label of labels) counts[label] = (counts[label] || 0) + 1;
  return counts;
}

export function buildPlan(startISO, raceISO = RACE_DATE) {
  const start = parseISODate(startISO) != null ? startISO : null;
  const race = parseISODate(raceISO) != null ? raceISO : RACE_DATE;
  if (!start) return { start: null, race, weeks: [] };
  const first = mondayOf(start);
  const last = mondayOf(race);
  const mondays = [];
  for (let cursor = first; cursor && cursor <= last; cursor = addDays(cursor, 7)) mondays.push(cursor);
  const n = mondays.length;
  const labels = new Array(n).fill("base");
  if (n === 1) labels[0] = "taper";
  else if (n === 2) { labels[0] = "peak"; labels[1] = "taper"; }
  else if (n <= 4) {
    labels[n - 1] = "taper";
    for (let i = 0; i < n - 1; i++) labels[i] = "peak";
  } else {
    let i = n - 1;
    const take = (count, name) => { for (let k = 0; k < count && i >= 0; k++, i--) labels[i] = name; };
    take(2, "taper");
    take(Math.min(3, i + 1), "peak");
    take(Math.min(10, i + 1), "build");
  }
  const totals = phaseCounts(labels);
  const seen = {};
  const weeks = mondays.map((monday, index) => {
    const phase = labels[index];
    seen[phase] = (seen[phase] || 0) + 1;
    const raceWeek = addDays(monday, 6) >= race && monday <= race;
    const patternName = phase === "taper" && raceWeek ? "race" : phase;
    const days = PATTERNS[patternName].map((pair, dow) => {
      const date = addDays(monday, dow);
      const before = date < start;
      const isRace = date === race;
      const liftKey = isRace ? null : variantKey(pair[0], index);
      const cardioKey = isRace ? null : pair[1];
      const meta = cardioKey ? SESSION_META[cardioKey] : null;
      const split = liftKey && liftKey !== "race" ? SPLITS[liftKey] : null;
      return {
        date,
        weekday: DAY_NAMES[dow],
        before,
        off: !isRace && !liftKey && !cardioKey,
        race: isRace,
        lift: split ? split.key : null,
        lift_label: split ? split.label : null,
        cardio: meta ? meta.sport : null,
        cardio_key: cardioKey,
        cardio_title: meta ? meta.title : null,
      };
    });
    if (raceWeek) {
      const raceDay = days.find((d) => d.date === race);
      if (raceDay) {
        raceDay.race = true;
        raceDay.off = false;
        raceDay.lift = null;
        raceDay.lift_label = null;
        raceDay.cardio = null;
        raceDay.cardio_key = null;
        raceDay.cardio_title = "Muncie 70.3";
      }
    }
    return {
      week: index + 1,
      start: monday,
      phase,
      week_in_phase: seen[phase],
      weeks_in_phase: totals[phase],
      race_week: raceWeek,
      days,
    };
  });
  return { start, race, name: RACE_NAME, weeks };
}

export function weekOn(plan, date) {
  const weeks = plan?.weeks || [];
  return weeks.find((week) => date >= week.start && date <= addDays(week.start, 6)) || null;
}

export function dayOn(plan, date) {
  const week = weekOn(plan, date);
  if (!week) return null;
  return { week, day: week.days.find((d) => d.date === date) || null };
}

export function nextSplitKey(recent) {
  const last = (recent || []).find((key) => SPLIT_ORDER.includes(key));
  if (!last) return "push_a";
  return SPLIT_ORDER[(SPLIT_ORDER.indexOf(last) + 1) % SPLIT_ORDER.length];
}

export function splitByKey(key) {
  return SPLITS[key] || null;
}

export function matchSplit(all, split) {
  return (split?.exercises || []).map((blueprint) => {
    const want = normalizeName(blueprint.name);
    const matches = (all || []).filter((row) => normalizeName(row.name) === want);
    return { blueprint, exercise: matches.find((row) => !row.is_library) || matches[0] || null };
  });
}

export function v3MigrationMessage(err) {
  if (!schemaMissing(err)) return null;
  return `70.3 prep needs ${V3_MIGRATION} in the Supabase SQL editor for the accountability project. Existing workouts, food, and scans stay as they are.`;
}

export function splitByDay(day) {
  return Object.values(SPLITS).find((split) => split.day === Number(day)) || null;
}

export function sportByDay(day) {
  const found = Object.entries(SPORT_DAY).find(([, value]) => value === Number(day));
  return found ? found[0] : null;
}

export function workoutDayFor(kind, key) {
  if (kind === "lift") return SPLITS[key]?.day || null;
  if (kind === "cardio") return SPORT_DAY[key] || null;
  return null;
}

function grow(lo, hi, t) {
  return Math.round(lo + (hi - lo) * Math.max(0, Math.min(1, t)));
}

export function cardioPrescription(key, ctx = {}) {
  const meta = SESSION_META[key];
  if (!meta) return null;
  const weeks = Math.max(1, Number(ctx.weeksInPhase) || 1);
  const at = Math.max(1, Number(ctx.weekInPhase) || 1);
  const t = weeks <= 1 ? 0.5 : (at - 1) / (weeks - 1);
  const phase = ctx.phase || "base";
  const month = Number(String(ctx.date || "").slice(5, 7));
  const cold = month >= 11 || month <= 2;
  const ftp = Number(ctx.ftp);
  const hasFtp = Number.isFinite(ftp) && ftp > 0;
  const watts = (pct) => (hasFtp ? Math.round(ftp * pct) : null);
  const powerLine = (lo, hi) => {
    const a = watts(lo);
    const b = watts(hi);
    return a && b ? ` About ${a} to ${b} watts.` : "";
  };
  const bikeWhere = cold ? " Trainer is fine." : " Outside when the roads are clear.";
  const band = {
    swim_easy: [30, 45], swim_drill: [30, 30], swim_tempo: [35, 50], swim_race: [40, 40], swim_open: [20, 20],
    bike_endurance: [50, 80], bike_long: [90, 180], bike_tempo: [60, 90], bike_race: [70, 100], bike_easy: [45, 45], bike_open: [30, 30],
    run_easy: [30, 50], run_long: [70, 120], run_tempo: [35, 50], run_race: [45, 45], run_open: [20, 20],
    brick_easy: [55, 55], race_openers: [30, 30],
  };
  let minutes = band[key] ? grow(band[key][0], band[key][1], t) : 30;
  let blocks = null;
  let detail = "";
  if (key === "swim_easy") detail = "Steady and smooth. You should be able to talk between lengths.";
  else if (key === "swim_drill") detail = "Mostly drills and easy swimming. Count lengths, not courage.";
  else if (key === "swim_tempo") detail = "Warm up easy, then 8 x 100 strong with easy swimming between. The strong lengths are the work.";
  else if (key === "swim_race") detail = "8 x 100 at the effort you could hold for the 1.2 miles, with full rest.";
  else if (key === "swim_open") detail = "Easy swim. A few lengths at race effort, then stop.";
  else if (key === "bike_endurance") detail = `Steady, conversational.${powerLine(0.6, 0.7)}${bikeWhere}`;
  else if (key === "bike_long") detail = `Long and even. Fuel before you are hungry.${powerLine(0.62, 0.72)}${bikeWhere}`;
  else if (key === "bike_tempo") detail = `Include 3 x 10 minutes a little harder than steady.${powerLine(0.75, 0.85)}${bikeWhere}`;
  else if (key === "bike_race") detail = `Settle at 70.3 effort and hold it.${powerLine(0.68, 0.76)}${bikeWhere}`;
  else if (key === "bike_easy") detail = `Easy spin.${powerLine(0.55, 0.65)}${bikeWhere}`;
  else if (key === "bike_open") detail = "Easy, with three short pickups of about one minute. Stop while it still feels easy.";
  else if (key === "run_easy") detail = "Easy enough to talk. Shorter strides, quiet landing.";
  else if (key === "run_long") detail = "Long and easy. This is time on feet, not a test.";
  else if (key === "run_tempo") detail = "Easy warm-up, then about 20 minutes at a hard but even effort, then easy.";
  else if (key === "run_race") detail = "Three miles at 70.3 effort inside an otherwise easy run.";
  else if (key === "run_open") detail = "Easy jog, then four short strides. Walk back between them.";
  else if (key === "brick_long") {
    const bike = grow(70, 120, t);
    const run = grow(15, 35, t);
    blocks = [{ sport: "bike", minutes: bike }, { sport: "run", minutes: run }];
    minutes = bike + run;
    detail = `Bike ${bike} min steady, then run ${run} min easy off the bike.${powerLine(0.65, 0.75)}`;
  } else if (key === "brick_race") {
    blocks = [{ sport: "bike", minutes: 70 }, { sport: "run", minutes: 30 }];
    minutes = 100;
    detail = `Bike 70 min at 70.3 effort, then run 30 min at the effort you want on race day.${powerLine(0.7, 0.76)}`;
  } else if (key === "brick_easy") {
    blocks = [{ sport: "bike", minutes: 40 }, { sport: "run", minutes: 15 }];
    minutes = 55;
    detail = "Bike 40 min easy, then run 15 min easy. Practice the change, not the pace.";
  } else if (key === "race_openers") {
    blocks = [{ sport: "swim", minutes: 10 }, { sport: "bike", minutes: 10 }, { sport: "run", minutes: 10 }];
    minutes = 30;
    detail = "Ten easy minutes of each. A few race-pace strokes, pedals, and strides. Then stop.";
  }
  if (phase === "taper" && !key.endsWith("_open") && key !== "race_openers" && key !== "brick_easy") {
    if (blocks) {
      blocks = blocks.map((block) => ({ ...block, minutes: Math.max(10, Math.round(block.minutes * 0.65)) }));
      minutes = blocks.reduce((sum, block) => sum + block.minutes, 0);
    } else minutes = Math.max(15, Math.round(minutes * 0.65));
  }
  const sport = meta.sport;
  const inputs = sport === "swim"
    ? ["distance_yd", "duration", "hr", "rpe", "notes"]
    : sport === "bike"
      ? ["distance_mi", "duration", "power", "hr", "rpe", "notes"]
      : sport === "run"
        ? ["distance_mi", "duration", "hr", "rpe", "notes"]
        : ["blocks", "hr", "rpe", "notes"];
  return {
    key,
    sport,
    title: meta.title,
    minutes,
    detail,
    blocks,
    inputs,
    warm: sport === "swim"
      ? ["200 easy", "4 x 50 drill, easy between"]
      : sport === "bike"
        ? ["8 min easy spin", "Check the bike, then start the work"]
        : sport === "run"
          ? ["5 min easy", "Then the session"]
          : ["8 min easy spin", "Shoes ready for the run"],
  };
}

export function progressStrength(ex, hist, ctx = {}) {
  const suggestion = suggest(ex, hist || [], ctx);
  const phase = ctx.phase === "peak" || ctx.phase === "taper" ? ctx.phase : null;
  if (!phase) return suggestion;
  if (suggestion.sets > 2 && phase === "taper") suggestion.sets = 2;
  const lastLoad = suggestion.last && suggestion.last.load != null ? Number(suggestion.last.load) : null;
  if (suggestion.status === "progress" && lastLoad != null && suggestion.load != null && Number(suggestion.load) > lastLoad) {
    suggestion.load = lastLoad;
    if (suggestion.heavy && ex.heavy_offset) suggestion.heavy.load = lastLoad + Number(ex.heavy_offset);
    const reps = Array.isArray(suggestion.last.reps) ? suggestion.last.reps.map(Number).filter((n) => Number.isFinite(n)) : [];
    const minRep = reps.length ? Math.min(...reps) : null;
    const rir = suggestion.last.avg_rir;
    if (rir != null && rir >= 2 && minRep != null && minRep < Number(ex.rep_high)) {
      suggestion.reps = Math.min(Number(ex.rep_high), minRep + 1);
      suggestion.status = "reps";
      suggestion.why = `Holding ${lastLoad} lb through the ${phase}. RIR ${round1(rir)} earns ${suggestion.reps} reps.`;
    } else {
      suggestion.reps = ex.rep_low;
      suggestion.status = "hold";
      suggestion.why = `Holding ${lastLoad} lb. The ${phase} keeps the strength you have.`;
    }
  }
  return suggestion;
}

function median(values) {
  const nums = values.map(Number).filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (!nums.length) return null;
  return nums[Math.floor(nums.length / 2)];
}

function within(date, today, days) {
  if (!date || !today) return false;
  const span = (parseISODate(today) - parseISODate(date)) / 86400000;
  return span >= 0 && span <= days;
}

function pickRecent(rows, today) {
  const fresh = (rows || []).filter((row) => within(row.log_date || row.date, today, 56));
  return { rows: fresh.length ? fresh : (rows || []), stale: !fresh.length && (rows || []).length > 0 };
}

export function bikeSpeedMps(powerWatts, bodyLb) {
  const power = Number(powerWatts);
  const body = Number(bodyLb);
  if (!(power > 0) || !(body > 0)) return null;
  const mass = body * 0.45359237 + BIKE_KG;
  const drag = (v) => 0.5 * CDA * RHO * v ** 3 + CRR * mass * G * v;
  let lo = 0.5;
  let hi = 30;
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2;
    if (drag(mid) < power) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export function inferFtp(bikes, manual) {
  const set = Number(manual);
  if (Number.isFinite(set) && set > 0) return { ftp: Math.round(set), source: "set" };
  const tests = (bikes || []).filter((b) => Number(b.avg_power) > 0 && Number(b.duration_sec) >= 16 * 60 && Number(b.duration_sec) <= 30 * 60);
  if (tests.length) return { ftp: Math.round(Math.max(...tests.map((b) => Number(b.avg_power))) * 0.95), source: "20min" };
  const longs = (bikes || []).filter((b) => Number(b.avg_power) > 0 && Number(b.duration_sec) >= 45 * 60);
  if (longs.length) return { ftp: Math.round(Math.max(...longs.map((b) => Number(b.avg_power))) / 0.75), source: "endurance" };
  return null;
}

function leg(seconds, note) {
  return seconds == null ? null : { seconds: Math.round(seconds), clock: formatClock(seconds), note: note || "" };
}

export function flattenCardio(logs) {
  const swims = [];
  const bikes = [];
  const runs = [];
  for (const log of logs || []) {
    if (log.sport === "brick") {
      for (const block of log.blocks || []) {
        const row = { ...block, log_date: log.log_date || block.log_date };
        if (block.sport === "bike") bikes.push(row);
        else if (block.sport === "run") runs.push(row);
        else if (block.sport === "swim") swims.push(row);
      }
    } else if (log.sport === "swim") swims.push(log);
    else if (log.sport === "bike") bikes.push(log);
    else if (log.sport === "run") runs.push(log);
  }
  return { swims, bikes, runs };
}

export function estimate703({ swims, bikes, runs, bodyLb, ftp, goalSeconds, today } = {}) {
  const missing = [];
  const swimPick = pickRecent(swims, today);
  const swimUsable = swimPick.rows.filter((s) => Number(s.distance_yd) >= 500 && Number(s.duration_sec) > 0);
  const swimFallback = swimPick.rows.filter((s) => Number(s.distance_yd) >= 100 && Number(s.duration_sec) > 0);
  let swim = null;
  let swimNote = "";
  if (swimUsable.length || swimFallback.length) {
    const source = swimUsable.length ? swimUsable : swimFallback;
    const pace = median(source.map((s) => (Number(s.duration_sec) / Number(s.distance_yd)) * 100));
    const racePace = swimUsable.length ? pace : pace * 1.08;
    swim = (SWIM_YD / 100) * racePace;
    swimNote = `${formatPace(racePace, "100")}${swimUsable.length ? "" : ", from a short swim"}`;
  } else missing.push("swim");

  const bikePick = pickRecent(bikes, today);
  const ftpInfo = inferFtp(bikePick.rows, ftp);
  let bike = null;
  let bikeNote = "";
  if (ftpInfo && Number(bodyLb) > 0) {
    const power = ftpInfo.ftp * RACE_FTP_FRACTION;
    const mps = bikeSpeedMps(power, bodyLb);
    if (mps) {
      const mph = mps * 2.2369362921;
      bike = (BIKE_MI / mph) * 3600;
      const source = ftpInfo.source === "set" ? "FTP you set" : ftpInfo.source === "20min" ? "FTP from a short hard ride" : "FTP from a long ride";
      bikeNote = `${Math.round(power)} W, 72% of ${ftpInfo.ftp} W ${source}, flat course, ${round1(mph)} mph`;
    }
  }
  if (bike == null) {
    const longs = bikePick.rows.filter((b) => Number(b.distance_mi) >= 20 && Number(b.duration_sec) > 0);
    const mids = bikePick.rows.filter((b) => Number(b.distance_mi) >= 8 && Number(b.duration_sec) > 0);
    const source = longs.length ? longs : mids;
    if (source.length) {
      const mph = median(source.map((b) => Number(b.distance_mi) / (Number(b.duration_sec) / 3600)));
      const raceMph = longs.length ? mph : mph * 0.92;
      bike = (BIKE_MI / raceMph) * 3600;
      bikeNote = longs.length ? `${round1(raceMph)} mph from long rides` : `${round1(raceMph)} mph, slowed from shorter rides`;
    } else missing.push("bike");
  }

  const runPick = pickRecent(runs, today);
  const hard = runPick.rows.filter((r) => Number(r.distance_mi) >= 2 && Number(r.duration_sec) > 0 && Number(r.rpe) >= 7 && Number(r.duration_sec) <= 50 * 60);
  const any = runPick.rows.filter((r) => Number(r.distance_mi) >= 3 && Number(r.duration_sec) > 0);
  let run = null;
  let runNote = "";
  if (hard.length || any.length) {
    const source = hard.length ? hard : any;
    const pace = median(source.map((r) => Number(r.duration_sec) / Number(r.distance_mi)));
    const racePace = hard.length ? pace * 1.12 : pace * 0.95;
    run = racePace * RUN_MI;
    runNote = `${formatPace(racePace, "mi")}${hard.length ? ", slower than threshold" : ", from easy runs"}`;
  } else missing.push("run");

  const stale = !!(swim && swimPick.stale) || !!(bike && bikePick.stale) || !!(run && runPick.stale);
  const ready = missing.length === 0 && swim != null && bike != null && run != null;
  const move = ready ? swim + bike + run : null;
  const total = ready ? move + T1_SEC + T2_SEC : null;
  const goal = Number(goalSeconds);
  const hasGoal = Number.isFinite(goal) && goal > 0;
  let delta = null;
  let deltaLabel = "";
  if (ready && hasGoal) {
    delta = Math.round(total - goal);
    const abs = Math.abs(delta);
    const min = Math.max(1, Math.round(abs / 60));
    if (Math.abs(delta) < 30) deltaLabel = "On the goal";
    else if (delta < 0) deltaLabel = `${min} min inside the goal`;
    else deltaLabel = `${min} min over the goal`;
  }
  return {
    ready,
    seconds: total == null ? null : Math.round(total),
    clock: formatClock(total),
    goal_seconds: hasGoal ? Math.round(goal) : null,
    goal_clock: hasGoal ? formatClock(goal) : "",
    delta_seconds: delta,
    delta_label: deltaLabel,
    missing,
    stale,
    detail: ESTIMATE_DETAIL,
    parts: {
      swim: leg(swim, swimNote),
      t1: leg(T1_SEC, "Transition"),
      bike: leg(bike, bikeNote),
      t2: leg(T2_SEC, "Transition"),
      run: leg(run, runNote),
    },
    ftp: ftpInfo ? ftpInfo.ftp : null,
    ftp_source: ftpInfo ? ftpInfo.source : null,
  };
}

export function cleanCardio(input) {
  const sport = String(input?.sport || "");
  if (!["swim", "bike", "run", "brick"].includes(sport)) return { error: "Pick swim, bike, run, or a brick." };
  const num = (value) => {
    if (value == null || value === "") return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : NaN;
  };
  const optional = (value, label, min, max) => {
    const n = num(value);
    if (n == null) return { value: null };
    if (!Number.isFinite(n) || n < min || n > max) return { error: `${label} is out of range.` };
    return { value: n };
  };
  const block = (raw, fallbackSport) => {
    const src = raw || {};
    const part = String(src.sport || fallbackSport);
    if (!["swim", "bike", "run"].includes(part)) return { error: "A brick needs a swim, bike, or run block." };
    const duration = optional(src.duration_sec, "Duration", 0, 24 * 3600);
    if (duration.error) return duration;
    const miles = optional(src.distance_mi, "Distance", 0, 300);
    if (miles.error) return miles;
    const yards = optional(src.distance_yd, "Distance", 0, 20000);
    if (yards.error) return yards;
    const power = optional(src.avg_power, "Power", 0, 2500);
    if (power.error) return power;
    const hr = optional(src.avg_hr, "Heart rate", 30, 230);
    if (hr.error) return hr;
    const rpe = optional(src.rpe, "RPE", 0, 10);
    if (rpe.error) return rpe;
    if (duration.value == null && miles.value == null && yards.value == null) return { error: "Add a distance or a time." };
    return {
      value: {
        sport: part,
        duration_sec: duration.value == null ? null : Math.round(duration.value),
        distance_mi: miles.value,
        distance_yd: yards.value == null ? null : Math.round(yards.value),
        avg_power: power.value,
        avg_hr: hr.value == null ? null : Math.round(hr.value),
        rpe: rpe.value,
      },
    };
  };
  const notes = String(input.notes || "").trim().slice(0, 500);
  const date = String(input.log_date || input.date || "");
  if (date && !parseISODate(date)) return { error: "Date must be YYYY-MM-DD." };
  if (sport === "brick") {
    const rawBlocks = Array.isArray(input.blocks) ? input.blocks : [input.bike, input.run].filter(Boolean);
    if (rawBlocks.length < 2) return { error: "A brick needs both parts." };
    const blocks = [];
    for (const raw of rawBlocks) {
      const cleaned = block(raw, raw?.sport);
      if (cleaned.error) return cleaned;
      blocks.push(cleaned.value);
    }
    const duration = blocks.reduce((sum, b) => sum + (b.duration_sec || 0), 0);
    const miles = blocks.reduce((sum, b) => sum + (b.distance_mi || 0), 0);
    return {
      value: {
        sport,
        log_date: date || null,
        duration_sec: duration || null,
        distance_mi: miles || null,
        distance_yd: null,
        avg_power: null,
        avg_hr: null,
        rpe: null,
        notes,
        blocks,
        planned_key: input.planned_key || input.key || null,
        session_id: input.session_id ? Number(input.session_id) : null,
      },
    };
  }
  const cleaned = block(input, sport);
  if (cleaned.error) return cleaned;
  return {
    value: {
      ...cleaned.value,
      sport,
      log_date: date || null,
      notes,
      blocks: null,
      planned_key: input.planned_key || input.key || null,
      session_id: input.session_id ? Number(input.session_id) : null,
    },
  };
}

export function weekVolume(cardioLogs, liftSets, weekStart) {
  const start = mondayOf(weekStart) || weekStart;
  const end = addDays(start, 7);
  const inside = (date) => date && date >= start && date < end;
  const bucket = () => ({ seconds: 0, miles: 0, yards: 0 });
  const sports = { swim: bucket(), bike: bucket(), run: bucket() };
  const add = (sport, row) => {
    if (!sports[sport]) return;
    sports[sport].seconds += Number(row.duration_sec) || 0;
    sports[sport].miles += Number(row.distance_mi) || 0;
    sports[sport].yards += Number(row.distance_yd) || 0;
  };
  for (const log of cardioLogs || []) {
    if (!inside(log.log_date)) continue;
    if (log.sport === "brick") {
      for (const block of log.blocks || []) add(block.sport, block);
    } else add(log.sport, log);
  }
  const lifts = (liftSets || []).filter((set) => inside(set.session_date || set.date) && set.completed !== false);
  const sessions = new Set(lifts.map((set) => set.session_id).filter((id) => id != null));
  const volume = lifts.reduce((sum, set) => sum + (Number(set.load) || 0) * (Number(set.reps) || 0), 0);
  const pack = (sport) => ({
    hours: round1(sports[sport].seconds / 3600),
    miles: round1(sports[sport].miles),
    yards: Math.round(sports[sport].yards),
  });
  return {
    start,
    end,
    swim: pack("swim"),
    bike: pack("bike"),
    run: pack("run"),
    lift: { sessions: sessions.size, volume: Math.round(volume) },
  };
}

export function recentWeeks(cardioLogs, liftSets, today, count = 8) {
  const start = mondayOf(today);
  if (!start) return [];
  const weeks = [];
  for (let i = 0; i < count; i++) {
    const week = weekVolume(cardioLogs, liftSets, addDays(start, -7 * i));
    week.label = i === 0 ? "This week" : `Week of ${week.start.slice(5)}`;
    weeks.push(week);
  }
  return weeks;
}

export function publicBench(milestone) {
  const m = milestone || benchMilestone([]);
  return {
    goal: BENCH_GOAL,
    best: m.best ? { load: m.best.load, reps: m.best.reps, date: m.best.date } : null,
    remaining: m.remaining,
    pct: m.pct,
    hit: m.hit,
    first: m.first ? { load: m.first.load, reps: m.first.reps, date: m.first.date } : null,
  };
}

export function assembleV3({ profile, benchSets, cardioLogs, today, bodyLb, recentSplits }) {
  const milestone = benchMilestone(benchSets);
  const phase = resolvePhase({
    override: profile?.phase_override ?? null,
    switchedOn: profile?.phase_switched_on ?? null,
    milestone,
    today,
  });
  const planStart = phase.phase === "ironman" ? phase.switchedOn : today;
  const plan = buildPlan(planStart);
  const located = dayOn(plan, today);
  const flat = flattenCardio(cardioLogs);
  const projection = estimate703({
    ...flat,
    bodyLb,
    ftp: profile?.ftp_watts,
    goalSeconds: profile?.goal_703_seconds,
    today,
  });
  const todayPlan = located?.day || null;
  let suggestion = null;
  if (phase.phase === "ironman") {
    if (todayPlan?.race) suggestion = { kind: "race", label: "Muncie 70.3" };
    else if (todayPlan && !todayPlan.before && (todayPlan.lift || todayPlan.cardio)) {
      suggestion = {
        kind: "plan",
        lift: todayPlan.lift,
        lift_label: todayPlan.lift_label,
        cardio: todayPlan.cardio,
        cardio_key: todayPlan.cardio_key,
        cardio_title: todayPlan.cardio_title,
      };
    } else {
      const key = nextSplitKey(recentSplits);
      suggestion = { kind: "free", lift: key, lift_label: SPLITS[key].label, cardio: "bike", cardio_key: "bike_easy", cardio_title: "Easy bike" };
    }
  }
  return {
    active: phase.phase === "ironman",
    phase: phase.phase,
    source: phase.source,
    switched_on: phase.switchedOn,
    bench: publicBench(milestone),
    projection,
    race: { name: RACE_NAME, date: RACE_DATE, label: "Jul 10, 2027" },
    plan,
    today: todayPlan,
    suggestion,
    goal_seconds: profile?.goal_703_seconds ?? null,
    ftp_watts: profile?.ftp_watts ?? null,
  };
}
