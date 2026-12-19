// Training Log 3.0. Pure planning, progression, and the 70.3 estimate.
// The five-day upper block stays in place until a real 225 lb bench, or until
// he overrides it. Nothing here writes to the database.

import { suggest, normalizeName, schemaMissing, isCalendarDate } from "./train.js";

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

export const ESTIMATE_DETAIL = "Estimate. Each leg is the race distance at the pace of the latest swim, bike, or run that has both a distance and a time. A newer log replaces that leg. Transitions are 4 minutes and 3 minutes.";

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const SPLIT_ORDER = ["push_a", "pull_a", "legs_a", "push_b", "pull_b", "legs_b"];

const CDA = 0.3;
const RHO = 1.18;
const CRR = 0.005;
const G = 9.80665;
const BIKE_KG = 10;

function lift(name, kind, sets, repLow, repHigh, extra = {}) {
  const scheme = extra.scheme || `${sets} x ${repLow}${repHigh !== repLow ? "-" + repHigh : ""}`;
  const technique = extra.technique || "";
  const note = [technique, scheme, extra.rest ? `Rest ${extra.rest}` : "", extra.rir ? `Leave ${extra.rir} reps` : ""].filter(Boolean).join(". ");
  return {
    name, kind, sets, rep_low: repLow, rep_high: repHigh,
    increment: extra.increment ?? (kind === "bodyweight" ? null : kind === "carry" ? 10 : 5),
    unilateral: !!extra.unilateral,
    start_load: extra.start_load ?? null,
    heavy_offset: extra.heavy_offset ?? null,
    technique, scheme, rest: extra.rest || "", rir: extra.rir || "1-2",
    road: extra.road || [],
    region: extra.region || "",
    anchor: !!extra.anchor,
    note,
  };
}

const road = (...names) => names.map((name) => ({ name, note: "On the road, from the playbook." }));

// Seeded from Sean's Personal Playbook, The Training Block, days 1 to 6.
// Warm-up is the first card. On-the-road lines are the swap list. A later pass
// can rotate an accessory or aim one slot at a lagging StarFit region.
export const SPLITS = {
  push_a: {
    key: "push_a", label: "Push A", day: 11, title: "Chest",
    warm: ["Band pull-aparts, 20", "Arm circles and shoulder cuff, 1 min", "Scap push-ups, 10", "Empty bar bench, ramp 2 sets", "Thoracic openers, 5 a side"],
    finisher: "Push-up burnout, two sets to failure, 30 seconds rest between.",
    exercises: [
      lift("Barbell Bench Press", "primary", 4, 6, 10, { scheme: "4 x 10, 8, 6, 6", technique: "Top set", rest: "120s", rir: "1-2", anchor: true, region: "arms", increment: 5, start_load: 150, road: road("Dumbbell Floor Press", "Deep Push-Up") }),
      lift("Incline Dumbbell Press", "double", 4, 10, 12, { technique: "Straight sets", rest: "90s", rir: "1-2", region: "arms", increment: 5, start_load: 35, road: road("Pike Push-Up") }),
      lift("Machine Chest Press", "double", 3, 10, 12, { technique: "Rest-pause", rest: "75s", rir: "1", region: "arms", increment: 5, start_load: 90, road: road("Weighted Dip", "Bench Dip") }),
      lift("Cable Fly", "double", 3, 12, 15, { technique: "Drop set", rest: "60s", rir: "0-1", region: "arms", increment: 2.5, start_load: 15, road: road("Band Fly") }),
      lift("Overhead Triceps Extension", "double", 3, 12, 15, { technique: "Superset", rest: "45s", rir: "1", region: "arms", increment: 2.5, start_load: 25, road: road("Close-Grip Push-Up") }),
      lift("Triceps Pushdown", "double", 3, 15, 20, { technique: "Superset", rest: "45s", rir: "0-1", region: "arms", increment: 5, start_load: 50, road: road("Band Pushdown") }),
    ],
  },
  pull_a: {
    key: "pull_a", label: "Pull A", day: 13, title: "Back width",
    warm: ["Cat-cow, 1 min", "Band pull-aparts, 20", "Light RDL, 2 ramp sets", "Scap pull-ups, 8", "Thoracic rotation, 5 a side"],
    finisher: "Dead hang, two sets to max time.",
    exercises: [
      lift("Deadlift", "primary", 4, 5, 5, { scheme: "4 x 5", technique: "Top set", rest: "150s", rir: "2", anchor: true, region: "trunk", increment: 5, start_load: 185, road: road("Dumbbell Romanian Deadlift", "Single-Leg Romanian Deadlift") }),
      lift("Pull-Up", "bodyweight", 4, 8, 12, { technique: "Straight sets", rest: "90s", rir: "1-2", region: "trunk", road: road("Lat Pulldown", "Backpack Row") }),
      lift("Chest-Supported Row", "double", 3, 10, 12, { technique: "Rest-pause", rest: "75s", rir: "1", region: "trunk", increment: 5, start_load: 90, road: road("Bent-Over Dumbbell Row") }),
      lift("Straight-Arm Pulldown", "double", 3, 12, 15, { technique: "Drop set", rest: "60s", rir: "0-1", region: "trunk", increment: 5, start_load: 30, road: road("Band Pulldown") }),
      lift("Face Pull", "double", 3, 15, 20, { technique: "Superset", rest: "45s", rir: "1", region: "trunk", increment: 2.5, start_load: 20, road: road("Band Pull-Apart") }),
      lift("Barbell Curl", "double", 3, 10, 12, { technique: "Superset", rest: "45s", rir: "0-1", region: "arms", increment: 2.5, start_load: 45, road: road("Dumbbell Curl", "Band Curl") }),
    ],
  },
  legs_a: {
    key: "legs_a", label: "Legs A", day: 15, title: "Quads",
    warm: ["Hip openers and leg swings, 2 min", "Bodyweight squats, 15", "Glute bridges, 15", "Empty bar squat, ramp 2 sets", "90/90 hip switches, 5 a side"],
    finisher: "Bodyweight squat burnout, two sets to failure.",
    exercises: [
      lift("Back Squat", "primary", 4, 5, 8, { scheme: "4 x 8, 6, 6, 5", technique: "Top set", rest: "150s", rir: "2", anchor: true, region: "legs", increment: 5, start_load: 185, road: road("Goblet Squat", "Bulgarian Split Squat") }),
      lift("Leg Press", "double", 4, 12, 15, { technique: "Drop set", rest: "90s", rir: "1", region: "legs", increment: 10, start_load: 180, road: road("Split Squat") }),
      lift("Walking Lunge", "double", 3, 10, 12, { technique: "Straight sets", rest: "75s", rir: "1-2", region: "legs", unilateral: true, increment: 5, start_load: 25, road: road("Bodyweight Walking Lunge") }),
      lift("Leg Extension", "double", 3, 15, 20, { technique: "Rest-pause", rest: "60s", rir: "0-1", region: "legs", increment: 5, start_load: 60, road: road("Wall Sit") }),
      lift("Standing Calf Raise", "double", 4, 12, 15, { technique: "Straight sets", rest: "45s", rir: "1", region: "legs", increment: 5, start_load: 135, road: road("Single-Leg Calf Raise") }),
      lift("Hanging Leg Raise", "bodyweight", 3, 12, 15, { technique: "Straight sets", rest: "45s", rir: "1", region: "trunk", road: road("Dead Bug") }),
    ],
  },
  push_b: {
    key: "push_b", label: "Push B", day: 12, title: "Shoulders",
    warm: ["Band dislocates, 15", "Shoulder cuff rotations, 1 min", "Scap push-ups, 10", "Empty bar press, ramp 2 sets", "Thoracic openers, 5 a side"],
    finisher: "Lateral raise twenty-ones, two rounds.",
    exercises: [
      lift("Standing Overhead Press", "primary", 4, 6, 8, { scheme: "4 x 8, 8, 6, 6", technique: "Top set", rest: "120s", rir: "1-2", anchor: true, region: "arms", increment: 5, start_load: 75, road: road("Dumbbell Overhead Press", "Backpack Press") }),
      lift("Seated Dumbbell Shoulder Press", "double", 3, 10, 12, { technique: "Straight sets", rest: "90s", rir: "1-2", region: "arms", increment: 5, start_load: 40, road: road("Pike Push-Up") }),
      lift("Incline Bench Press", "double", 3, 10, 12, { technique: "Rest-pause", rest: "75s", rir: "1", region: "arms", increment: 5, start_load: 95, road: road("Hands-Elevated Push-Up") }),
      lift("Lateral Raise", "double", 4, 15, 20, { technique: "Drop set", rest: "45s", rir: "0-1", region: "arms", increment: 2.5, start_load: 10, road: road("Water-Jug Raise") }),
      lift("Rear Delt Fly", "double", 3, 15, 20, { technique: "Superset", rest: "45s", rir: "1", region: "trunk", increment: 2.5, start_load: 15, road: road("Band Pull-Apart") }),
      lift("Triceps Dip", "double", 3, 12, 15, { technique: "Superset", rest: "45s", rir: "0-1", region: "arms", increment: 5, start_load: 0, road: road("Triceps Pushdown", "Bench Dip") }),
    ],
  },
  pull_b: {
    key: "pull_b", label: "Pull B", day: 14, title: "Back thickness",
    warm: ["Cat-cow, 1 min", "Band rows, 20", "Light barbell row, 2 ramp sets", "Scap pulls, 10", "Thoracic rotation, 5 a side"],
    finisher: "Curl twenty-ones, two rounds.",
    exercises: [
      lift("Barbell Row", "primary", 4, 8, 10, { scheme: "4 x 8-10", technique: "Top set", rest: "120s", rir: "1-2", anchor: true, region: "trunk", increment: 5, start_load: 115, road: road("Dumbbell Row", "Backpack Row") }),
      lift("Close-Grip Lat Pulldown", "double", 3, 10, 12, { technique: "Straight sets", rest: "90s", rir: "1-2", region: "trunk", increment: 5, start_load: 130, road: road("Band Pulldown") }),
      lift("Seated Cable Row", "double", 3, 10, 12, { technique: "Rest-pause", rest: "75s", rir: "1", region: "trunk", increment: 5, start_load: 120, road: road("Band Seated Row") }),
      lift("Single-Arm Dumbbell Row", "double", 3, 10, 12, { technique: "Drop set", rest: "60s", rir: "0-1", region: "trunk", unilateral: true, increment: 5, start_load: 35, road: road("Backpack Single-Arm Row") }),
      lift("Hammer Curl", "double", 3, 12, 15, { technique: "Superset", rest: "45s", rir: "1", region: "arms", increment: 2.5, start_load: 20, road: road("Band Curl") }),
      lift("Incline Dumbbell Curl", "double", 3, 12, 15, { technique: "Superset", rest: "45s", rir: "0-1", region: "arms", increment: 2.5, start_load: 15, road: road("Backpack Curl") }),
    ],
  },
  legs_b: {
    key: "legs_b", label: "Legs B", day: 16, title: "Posterior chain",
    warm: ["Hip hinges, 15", "Band good mornings, 15", "Glute bridges, 20", "Leg swings, 1 min", "Hip airplanes, 5 a side"],
    finisher: "Glute bridge hold, two sets to max time.",
    exercises: [
      lift("Romanian Deadlift", "primary", 4, 8, 8, { scheme: "4 x 8", technique: "Top set", rest: "150s", rir: "2", anchor: true, region: "legs", increment: 5, start_load: 185, road: road("Dumbbell Romanian Deadlift", "Single-Leg Romanian Deadlift") }),
      lift("Barbell Hip Thrust", "double", 4, 10, 12, { technique: "Drop set", rest: "90s", rir: "1", region: "legs", increment: 10, start_load: 185, road: road("Single-Leg Hip Thrust") }),
      lift("Bulgarian Split Squat", "double", 3, 10, 12, { technique: "Straight sets", rest: "75s", rir: "1-2", region: "legs", unilateral: true, increment: 5, start_load: 25, road: road("Bodyweight Bulgarian Split Squat") }),
      lift("Lying Leg Curl", "double", 3, 12, 15, { technique: "Rest-pause", rest: "60s", rir: "0-1", region: "legs", increment: 5, start_load: 60, road: road("Nordic Curl") }),
      lift("Seated Calf Raise", "double", 4, 15, 20, { technique: "Straight sets", rest: "45s", rir: "1", region: "legs", increment: 5, start_load: 90, road: road("Single-Leg Calf Raise") }),
      lift("Cable Crunch", "double", 3, 12, 15, { technique: "Straight sets", rest: "45s", rir: "1", region: "trunk", increment: 5, start_load: 40, road: road("Dead Bug") }),
    ],
  },
};

const CYCLE = {
  "Cable Fly": ["Cable Fly", "Dumbbell Fly", "Band Fly"],
  "Incline Dumbbell Press": ["Incline Dumbbell Press", "Pike Push-Up"],
  "Walking Lunge": ["Walking Lunge", "Step-Up", "Bodyweight Walking Lunge"],
  "Leg Extension": ["Leg Extension", "Wall Sit"],
  "Straight-Arm Pulldown": ["Straight-Arm Pulldown", "Band Pulldown"],
  "Lateral Raise": ["Lateral Raise", "Water-Jug Raise"],
  "Rear Delt Fly": ["Rear Delt Fly", "Band Pull-Apart"],
  "Single-Arm Dumbbell Row": ["Single-Arm Dumbbell Row", "Backpack Single-Arm Row"],
  "Lying Leg Curl": ["Lying Leg Curl", "Nordic Curl"],
  "Seated Calf Raise": ["Seated Calf Raise", "Single-Leg Calf Raise"],
  "Standing Calf Raise": ["Standing Calf Raise", "Single-Leg Calf Raise"],
  "Machine Chest Press": ["Machine Chest Press", "Weighted Dip", "Bench Dip"],
  "Hanging Leg Raise": ["Hanging Leg Raise", "Dead Bug", "Pallof Press"],
  "Cable Crunch": ["Cable Crunch", "Pallof Press", "Farmer Carry"],
};

const LAG_SWAP = {
  arms: {
    "Cable Fly": "Close-Grip Bench Press",
    "Rear Delt Fly": "Overhead Triceps Extension",
    "Hanging Leg Raise": "Farmer Carry",
    "Cable Crunch": "Farmer Carry",
    "Face Pull": "Hammer Curl",
  },
  trunk: {
    "Cable Fly": "Pallof Press",
    "Barbell Curl": "Face Pull",
    "Incline Dumbbell Curl": "Face Pull",
    "Leg Extension": "Pallof Press",
    "Lateral Raise": "Pallof Press",
  },
  legs: {
    "Cable Fly": "Step-Up",
    "Face Pull": "Walking Lunge",
    "Incline Dumbbell Curl": "Walking Lunge",
    "Triceps Pushdown": "Farmer Carry",
    "Overhead Triceps Extension": "Step-Up",
  },
};

const MOVE_KIND = {
  "Deep Push-Up": "bodyweight", "Pike Push-Up": "bodyweight", "Bench Dip": "bodyweight",
  "Close-Grip Push-Up": "bodyweight", "Hands-Elevated Push-Up": "bodyweight",
  "Bodyweight Walking Lunge": "bodyweight", "Bodyweight Bulgarian Split Squat": "bodyweight",
  "Wall Sit": "bodyweight", "Dead Bug": "bodyweight", "Nordic Curl": "bodyweight",
  "Pull-Up": "bodyweight", "Hanging Leg Raise": "bodyweight",
  "Farmer Carry": "carry",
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

// One movement can live on more than one exercise row. The five-day plan says
// "Controlled Leg Press". The 70.3 day says "Leg Press". These are the same
// lift. A deadlift is not a Romanian deadlift, and a seated curl is not a
// standing one, so only these names share history.
const MOVEMENT_ALIASES = [
  ["Leg Press", "Controlled Leg Press"],
  ["Seated Dumbbell Shoulder Press", "Seated DB Shoulder Press"],
  ["Single-Arm Dumbbell Row", "Single-Arm DB Row"],
  ["Incline Dumbbell Curl", "Incline DB Curl", "Incline Curl"],
];

export function movementNames(name) {
  const key = normalizeName(name);
  const group = MOVEMENT_ALIASES.find((names) => names.some((item) => normalizeName(item) === key));
  return (group || [name || ""]).map((item) => normalizeName(item)).filter(Boolean);
}

function sessionHasWork(row) {
  return (row?.sets || []).some((set) => set.completed !== false && (set.set_kind || "work") === "work");
}

// Every finished session that has a completed work set, newest first.
// The phase and the split do not matter. A later Push A does not hide the
// lifting block, and a lifting block does not hide a later Push A.
export function historyForWorkout(rows) {
  return (rows || []).filter(sessionHasWork).sort((a, b) => {
    const ad = String(a.session_date || "");
    const bd = String(b.session_date || "");
    if (ad !== bd) return ad < bd ? 1 : -1;
    return (Number(b.session_id) || 0) - (Number(a.session_id) || 0);
  });
}

export function historyForExercise(hist, exercises, name) {
  const names = new Set(movementNames(name));
  const ids = [];
  for (const row of exercises || []) {
    if (row && names.has(normalizeName(row.name)) && !ids.includes(row.id)) ids.push(row.id);
  }
  const merged = [];
  for (const id of ids) merged.push(...((hist && hist[id]) || []));
  const usable = historyForWorkout(merged);
  usable.sort((a, b) => {
    const ad = String(a.session_date || "");
    const bd = String(b.session_date || "");
    if (ad !== bd) return ad < bd ? 1 : -1;
    return (Number(b.session_id) || 0) - (Number(a.session_id) || 0);
  });
  return usable;
}

export function liftWeekProgress(sessions, today) {
  const start = mondayOf(today);
  if (!start) return { goal: 3, done: 0, met: false };
  const end = addDays(start, 6);
  const done = (sessions || []).filter((session) => {
    if (!session || !session.finished) return false;
    const date = String(session.session_date || "").slice(0, 10);
    if (date < start || date > end) return false;
    if (session.modality === "cardio" || session.modality === "f3") return false;
    if (Number(session.workout_day) >= 21) return false;
    return true;
  }).length;
  return { goal: 3, done, met: done >= 3 };
}

export function nextSplitKey(recent) {
  const last = (recent || []).find((key) => SPLIT_ORDER.includes(key));
  if (!last) return "push_a";
  return SPLIT_ORDER[(SPLIT_ORDER.indexOf(last) + 1) % SPLIT_ORDER.length];
}

export function splitByKey(key) {
  return SPLITS[key] || null;
}

export function laggingRegion(rings) {
  const ready = ["arms", "trunk", "legs"].filter((key) => {
    const row = rings?.[key];
    return row && row.ready !== false && Number.isFinite(Number(row.pct));
  });
  if (ready.length < 2) return null;
  ready.sort((a, b) => Number(rings[a].pct) - Number(rings[b].pct));
  const low = ready[0];
  const high = ready[ready.length - 1];
  if (Number(rings[high].pct) - Number(rings[low].pct) < 8) return null;
  return low;
}

function withName(blueprint, name, why) {
  if (!name || normalizeName(name) === normalizeName(blueprint.name)) return { ...blueprint, adapted: null };
  const kind = MOVE_KIND[name] || (blueprint.kind === "primary" ? "double" : blueprint.kind);
  return {
    ...blueprint,
    name,
    kind,
    anchor: false,
    unilateral: blueprint.unilateral || /single-leg|split squat|lunge|step-up|pallof/i.test(name),
    note: `${blueprint.note} ${why}`.trim(),
    adapted: why,
  };
}

export function adaptSplit(split, ctx = {}) {
  if (!split) return null;
  const weekIndex = Math.max(0, Number(ctx.weekIndex) || 0);
  const lag = laggingRegion(ctx.rings);
  const taken = new Set(split.exercises.map((ex) => normalizeName(ex.name)));
  const exercises = split.exercises.map((ex) => {
    if (ex.anchor) return { ...ex, adapted: null };
    const lagName = lag && LAG_SWAP[lag] ? LAG_SWAP[lag][ex.name] : null;
    if (lagName && !taken.has(normalizeName(lagName)) && normalizeName(lagName) !== normalizeName(ex.name)) {
      const region = lag === "arms" ? "Arms" : lag === "trunk" ? "Trunk" : "Legs";
      taken.add(normalizeName(lagName));
      return withName(ex, lagName, `${region} is the furthest scan region from its goal, so this slot moves that way.`);
    }
    const cycle = CYCLE[ex.name];
    if (cycle && cycle.length > 1) {
      const slot = Math.floor(weekIndex / 4) % cycle.length;
      const next = cycle[slot];
      if (next && !taken.has(normalizeName(next))) {
        taken.add(normalizeName(next));
        const why = slot === 0 ? null : "A new variation this block, so the pattern keeps changing.";
        return why ? withName(ex, next, why) : { ...ex, adapted: null };
      }
    }
    return { ...ex, adapted: null };
  });
  return { ...split, exercises, lag };
}

export function playbookSwap(name) {
  const key = normalizeName(name);
  const options = [];
  const seen = new Set([key]);
  const add = (entry) => {
    const label = typeof entry === "string" ? entry : entry?.name;
    const id = normalizeName(label);
    if (!label || seen.has(id)) return;
    seen.add(id);
    options.push({ name: label, note: (entry && entry.note) || "Same pattern. On the road, or a playbook variation.", kind: MOVE_KIND[label] || null, unilateral: /single-leg|split|lunge|step-up|pallof/i.test(label) });
  };
  for (const split of Object.values(SPLITS)) {
    for (const ex of split.exercises) {
      const names = [ex.name, ...(CYCLE[ex.name] || []), ...Object.values(LAG_SWAP).map((row) => row[ex.name]).filter(Boolean)];
      if (!names.some((item) => normalizeName(item) === key)) continue;
      for (const roadOption of ex.road || []) add(roadOption);
      for (const item of names) add(item);
    }
  }
  return { options: options.slice(0, 3), note: options.length ? "" : "" };
}

export function namesForSplit(key) {
  const split = splitByKey(key);
  const names = new Set();
  if (!split) return names;
  for (const ex of split.exercises) {
    names.add(normalizeName(ex.name));
    for (const item of CYCLE[ex.name] || []) names.add(normalizeName(item));
    for (const roadOption of ex.road || []) names.add(normalizeName(roadOption.name));
    for (const row of Object.values(LAG_SWAP)) if (row[ex.name]) names.add(normalizeName(row[ex.name]));
  }
  return names;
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
  else if (key === "run_easy") detail = "Easy enough to talk, near 125 to 140 if you know the zone. Do not run hard before a leg day.";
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
  if (!phase) {
    const reps = Array.isArray(suggestion.last?.reps) ? suggestion.last.reps.map(Number).filter((n) => Number.isFinite(n)) : [];
    const prescribed = Number(ex.sets) || Number(suggestion.sets) || 0;
    const rir = suggestion.last?.avg_rir;
    if (suggestion.status === "progress" && reps.length >= prescribed && rir != null && rir >= 3 && prescribed > 0 && prescribed < 5 && suggestion.last?.load != null) {
      suggestion.sets = prescribed + 1;
      suggestion.load = Number(suggestion.last.load);
      suggestion.status = "sets";
      suggestion.why = `RIR ${round1(rir)} on every set. Same ${suggestion.load} lb, one more set.`;
    } else if (reps.length >= prescribed && rir != null && rir < 1 && prescribed > 2 && suggestion.status !== "pain_hold") {
      suggestion.sets = prescribed - 1;
      suggestion.why = `${suggestion.why} RIR was under 1, so one set comes off.`.trim();
    }
    return suggestion;
  }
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

function within(date, today, days) {
  if (!date || !today) return false;
  const span = (parseISODate(today) - parseISODate(date)) / 86400000;
  return span >= 0 && span <= days;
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

function leg(seconds, note, source) {
  if (seconds == null) return null;
  return { seconds: Math.round(seconds), clock: formatClock(seconds), note: note || "", source: source || null };
}

const LOG_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function shortLogDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
  if (!m) return "Undated";
  return `${LOG_MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}`;
}

function formatCount(n) {
  const x = Math.round(Number(n) * 10) / 10;
  const [w, f] = String(x).split(".");
  return w.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (f ? "." + f : "");
}

function latestSession(rows, ok) {
  let best = null;
  let bestKey = "";
  for (const row of rows || []) {
    if (!ok(row)) continue;
    const date = String(row.log_date || row.date || "");
    const id = Number(row.id) || 0;
    const key = `${date}#${String(id).padStart(12, "0")}`;
    if (!best || key > bestKey) { best = row; bestKey = key; }
  }
  return best;
}

function sessionSource(row) {
  if (!row) return null;
  return {
    date: String(row.log_date || row.date || "").slice(0, 10) || null,
    id: row.id == null ? null : Number(row.id),
    distance_yd: Number(row.distance_yd) > 0 ? Number(row.distance_yd) : null,
    distance_mi: Number(row.distance_mi) > 0 ? Number(row.distance_mi) : null,
    duration_sec: Math.round(Number(row.duration_sec) || 0),
  };
}

function sourceLine(row, pace, today, extra) {
  const date = shortLogDate(row.log_date || row.date);
  const dist = Number(row.distance_yd) > 0 ? `${formatCount(row.distance_yd)} yd` : `${formatCount(row.distance_mi)} mi`;
  const time = formatClock(row.duration_sec);
  const bits = [pace, extra, within(row.log_date || row.date, today, 56) ? "" : "older than 8 weeks"].filter(Boolean);
  return `${date}, ${dist} in ${time}, ${bits.join(", ")}`;
}

export function flattenCardio(logs) {
  const swims = [];
  const bikes = [];
  const runs = [];
  for (const log of logs || []) {
    if (log.sport === "brick") {
      for (const block of log.blocks || []) {
        const row = { ...block, log_date: log.log_date || block.log_date, id: block.id == null ? log.id : block.id };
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

export function estimate703({ swims, bikes, runs, goalSeconds, today } = {}) {
  const missing = [];
  const swimRow = latestSession(swims, (s) => Number(s.distance_yd) >= 100 && Number(s.duration_sec) > 0);
  let swim = null;
  let swimNote = "";
  if (swimRow) {
    const pace = (Number(swimRow.duration_sec) / Number(swimRow.distance_yd)) * 100;
    swim = (SWIM_YD / 100) * pace;
    swimNote = sourceLine(swimRow, formatPace(pace, "100"), today, Number(swimRow.distance_yd) < 500 ? "short swim" : "");
  } else missing.push("swim");

  const bikeRow = latestSession(bikes, (b) => Number(b.distance_mi) > 0 && Number(b.duration_sec) > 0);
  let bike = null;
  let bikeNote = "";
  if (bikeRow) {
    const mph = Number(bikeRow.distance_mi) / (Number(bikeRow.duration_sec) / 3600);
    bike = (BIKE_MI / mph) * 3600;
    bikeNote = sourceLine(bikeRow, `${round1(mph)} mph`, today);
  } else missing.push("bike");

  const runRow = latestSession(runs, (r) => Number(r.distance_mi) > 0 && Number(r.duration_sec) > 0);
  let run = null;
  let runNote = "";
  if (runRow) {
    const pace = Number(runRow.duration_sec) / Number(runRow.distance_mi);
    run = pace * RUN_MI;
    runNote = sourceLine(runRow, formatPace(pace, "mi"), today);
  } else missing.push("run");

  const stale = [swimRow, bikeRow, runRow].some((row) => row && !within(row.log_date || row.date, today, 56));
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
      swim: leg(swim, swimNote, sessionSource(swimRow)),
      t1: leg(T1_SEC, "Transition"),
      bike: leg(bike, bikeNote, sessionSource(bikeRow)),
      t2: leg(T2_SEC, "Transition"),
      run: leg(run, runNote, sessionSource(runRow)),
    },
    ftp: null,
    ftp_source: null,
  };
}

export const F3_DAY = 31;

export function isF3Session(session) {
  return !!session && (session.modality === "f3" || session.sport === "f3");
}

function clipText(value, max) {
  const text = String(value || "").trim();
  return text ? text.slice(0, max) : null;
}

export function cleanF3(input = {}) {
  const date = String(input.session_date || input.log_date || "");
  if (!isCalendarDate(date)) return { error: "Date must be YYYY-MM-DD." };
  const rawMin = input.duration_min;
  const minutes = rawMin === "" || rawMin == null ? null : Number(rawMin);
  if (minutes != null && (!Number.isFinite(minutes) || minutes < 0 || minutes > 300)) return { error: "Minutes look off." };
  const rawRpe = input.rpe;
  const rpe = rawRpe === "" || rawRpe == null ? null : Number(rawRpe);
  if (rpe != null && (!Number.isFinite(rpe) || rpe < 1 || rpe > 10)) return { error: "RPE is 1 to 10." };
  return {
    value: {
      log_date: date,
      duration_min: minutes == null || minutes === 0 ? null : Math.round(minutes),
      ao: clipText(input.ao, 80),
      q: clipText(input.q, 80),
      rpe,
      notes: clipText(input.notes, 1000),
    },
  };
}

export function trainedDates(setDays, extraDates, today, startDay = "2026-09-01") {
  const out = new Set(setDays || []);
  for (const raw of extraDates || []) {
    const day = String(raw || "").slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(day) && day >= startDay && day <= today) out.add(day);
  }
  return [...out].sort();
}

// Finished cardio sessions and cardio_logs both mark a trained day.
// The calendar reads sessions; volume and history also read cardio_logs.
export function cardioDates(sessions, logs) {
  const days = [];
  for (const session of sessions || []) {
    if (!session?.finished) continue;
    if (session.modality === "cardio" || ["swim", "bike", "run", "brick"].includes(session.sport)) {
      days.push(session.session_date);
    }
  }
  for (const row of logs || []) {
    if (row?.log_date) days.push(row.log_date);
  }
  return days;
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

export function mergeCardioEdit(existing, input = {}) {
  if (!existing || existing.id == null) return { error: "Missing cardio log." };
  const sport = existing.sport;
  const date = String(existing.log_date || "").slice(0, 10);
  const pick = (key) => Object.prototype.hasOwnProperty.call(input, key) ? input[key] : existing[key];
  const body = {
    sport,
    log_date: date,
    session_id: existing.session_id || null,
    planned_key: existing.planned_key || null,
    notes: input.notes != null ? input.notes : existing.notes,
  };
  if (sport === "brick") body.blocks = Array.isArray(input.blocks) ? input.blocks : existing.blocks;
  else {
    body.duration_sec = pick("duration_sec");
    body.distance_mi = pick("distance_mi");
    body.distance_yd = pick("distance_yd");
    body.avg_power = pick("avg_power");
    body.avg_hr = pick("avg_hr");
    body.rpe = pick("rpe");
  }
  return cleanCardio(body);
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

export function assembleV3({ profile, benchSets, cardioLogs, today, bodyLb, recentSplits, sessions }) {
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
    lift_week: phase.phase === "ironman" ? liftWeekProgress(sessions, today) : null,
  };
}
