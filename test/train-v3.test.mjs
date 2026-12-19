import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { suggest, summarizeLiftingMonths } from "../lib/train.js";
import {
  addDays, mondayOf, isStrengthBenchName, benchUnlockFromSet, benchMilestone, resolvePhase,
  buildPlan, weekOn, dayOn, nextSplitKey, cardioPrescription, progressStrength, historyForWorkout, historyForExercise, movementNames, liftWeekProgress,
  estimate703, cleanCardio, cleanF3, mergeCardioEdit, trainedDates, cardioDates, weekVolume, recentWeeks, assembleV3,
  flattenCardio, SPLITS, BENCH_GOAL, RACE_DATE, T1_SEC, T2_SEC, SWIM_YD, BIKE_MI, RUN_MI,
  V3_MIGRATION, adaptSplit, playbookSwap, laggingRegion,
} from "../lib/train-v3.js";

function work(load, reps, extra = {}) {
  return { set_kind: "work", load, reps, rir: 2, pain: 0, completed: true, ...extra };
}

test("a workout progresses from its own last session, and the week counts lifts", () => {
  const carried = [
    { session_date: "2026-12-01", split_key: null, sets: [work(195, 4)] },
    { session_date: "2026-12-08", split_key: "push_b", sets: [work(250, 4)] },
  ];
  assert.equal(historyForWorkout(carried)[0].session_date, "2026-12-08");
  assert.equal(historyForWorkout(carried).length, 2);
  const own = [
    { session_date: "2026-12-01", split_key: null, sets: [work(195, 4)] },
    { session_date: "2026-12-15", split_key: "push_a", sets: [work(205, 4)] },
  ];
  assert.equal(historyForWorkout(own)[0].split_key, "push_a");
  assert.equal(historyForWorkout(own).length, 2);
  assert.equal(historyForWorkout([{ session_date: "2026-12-01", sets: [{ set_kind: "work", load: 100, reps: 5, completed: false }] }]).length, 0);
  const week = liftWeekProgress([
    { finished: true, session_date: "2026-12-07", modality: "lift", workout_day: 11, split_key: "push_a" },
    { finished: true, session_date: "2026-12-08", modality: "lift", workout_day: 13, split_key: "pull_a" },
    { finished: true, session_date: "2026-12-09", modality: "cardio", workout_day: 22, sport: "bike" },
    { finished: false, session_date: "2026-12-10", modality: "lift", workout_day: 15 },
  ], "2026-12-09");
  assert.equal(week.goal, 3);
  assert.equal(week.done, 2);
  assert.equal(week.met, false);
});

test("a later phase uses the latest work sets of the same lift, including an older name", () => {
  assert.deepEqual(movementNames("Leg Press"), ["leg press", "controlled leg press"]);
  assert.deepEqual(movementNames("Deadlift"), ["deadlift"]);
  const hist = {
    20: [{ session_id: 58, session_date: "2026-12-04", split_key: null, sets: [work(595, 9, { rir: 1 }), work(595, 9, { rir: 1 }), work(595, 9, { rir: 1 })] }],
    91: [],
  };
  const exercises = [
    { id: 20, name: "Controlled Leg Press" },
    { id: 91, name: "Leg Press" },
  ];
  const prior = historyForExercise(hist, exercises, "Leg Press");
  assert.equal(prior[0].session_date, "2026-12-04");
  const leg = { id: 91, name: "Leg Press", kind: "double", sets: 4, rep_low: 12, rep_high: 15, increment: 10, start_load: 180 };
  const seeded = progressStrength(leg, prior.slice(0, 3), { phase: "base" });
  assert.equal(seeded.load, 595);
  assert.equal(seeded.reps, 10);
  assert.notEqual(seeded.status, "start");
  const fresh = progressStrength(leg, [], { phase: "base" });
  assert.equal(fresh.load, 180);
  assert.equal(fresh.status, "start");
  const later = historyForExercise({
    20: hist[20],
    91: [{ session_id: 70, session_date: "2026-12-15", split_key: "legs_a", sets: [work(605, 12, { rir: 1 }), work(605, 12, { rir: 1 }), work(605, 12, { rir: 1 }), work(605, 12, { rir: 1 })] }],
  }, exercises, "Leg Press");
  assert.equal(later[0].split_key, "legs_a");
  assert.equal(later.length, 2);
});

test("an F3 log is an extra session and still counts as a trained day", () => {
  const bare = cleanF3({ session_date: "2026-12-07" });
  assert.equal(bare.error, undefined);
  assert.equal(bare.value.log_date, "2026-12-07");
  assert.equal(bare.value.duration_min, null);
  assert.equal(bare.value.ao, null);
  const full = cleanF3({ session_date: "2026-12-07", duration_min: 50, ao: "The Dump", q: "Hawkeye", rpe: 7, notes: "Burpees and a coupon carry." });
  assert.equal(full.value.duration_min, 50);
  assert.equal(full.value.ao, "The Dump");
  assert.equal(full.value.q, "Hawkeye");
  assert.equal(full.value.rpe, 7);
  assert.equal(cleanF3({ session_date: "" }).error, "Date must be YYYY-MM-DD.");
  assert.equal(cleanF3({ session_date: "2026-12-07", rpe: 11 }).error, "RPE is 1 to 10.");
  const week = liftWeekProgress([
    { finished: true, session_date: "2026-12-07", modality: "f3", workout_day: 31 },
    { finished: true, session_date: "2026-12-08", modality: "lift", workout_day: 11, split_key: "push_a" },
  ], "2026-12-08");
  assert.equal(week.done, 1);
  const days = trainedDates(["2026-12-08"], ["2026-12-07"], "2026-12-08");
  assert.deepEqual(days, ["2026-12-07", "2026-12-08"]);
});

test("cardio days count in the monthly summary, and a lift plus cardio on the same day counts once", () => {
  const liftDays = [
    "2026-12-01", "2026-12-02", "2026-12-04", "2026-12-05", "2026-12-06",
    "2026-12-07", "2026-12-10", "2026-12-11", "2026-12-13", "2026-12-14",
    "2026-12-15", "2026-12-17", "2026-12-19",
  ];
  const extra = cardioDates([
    { finished: true, session_date: "2026-12-09", modality: "cardio", sport: "run" },
    { finished: true, session_date: "2026-12-15", modality: "cardio", sport: "bike" },
    { finished: true, session_date: "2026-12-18", modality: "cardio", sport: "run" },
    { finished: false, session_date: "2026-12-16", modality: "cardio", sport: "swim" },
    { finished: true, session_date: "2026-12-08", modality: "f3" },
  ], [
    { log_date: "2026-12-09", sport: "run" },
    { log_date: "2026-12-15", sport: "bike" },
    { log_date: "2026-12-18", sport: "run" },
  ]);
  extra.push("2026-12-08");
  const dates = trainedDates(liftDays, extra, "2026-12-19");
  assert.equal(dates.includes("2026-12-09"), true);
  assert.equal(dates.includes("2026-12-18"), true);
  assert.equal(dates.includes("2026-12-16"), false);
  assert.equal(dates.filter((day) => day === "2026-12-15").length, 1);
  assert.equal(dates.length, 16);
  const months = summarizeLiftingMonths({ dates, today: "2026-12-19" });
  const december = months.find((row) => row.month === "2026-12");
  assert.equal(december.lifted, 16);
  assert.equal(december.daysInMonth, 31);
  const week = liftWeekProgress([
    { finished: true, session_date: "2026-12-15", modality: "lift", workout_day: 13, split_key: "pull_a" },
    { finished: true, session_date: "2026-12-15", modality: "cardio", workout_day: 22, sport: "bike" },
    { finished: true, session_date: "2026-12-18", modality: "cardio", workout_day: 23, sport: "run" },
    { finished: true, session_date: "2026-12-19", modality: "lift", workout_day: 11, split_key: "push_a" },
  ], "2026-12-19");
  assert.equal(week.goal, 3);
  assert.equal(week.done, 2);
  const api = readFileSync(new URL("../api/train-next.js", import.meta.url), "utf8");
  assert.match(api, /modality=eq\.cardio&finished=eq\.true/);
  assert.match(api, /cardio_logs\?user_id=eq\.\$\{uid\}&select=log_date/);
  assert.match(api, /cardioDates\(cardioSessions, cardioLogs\)/);
});

test("dates stay on the calendar, and the race week starts on Monday", () => {
  assert.equal(addDays("2027-07-10", 1), "2027-07-11");
  assert.equal(mondayOf("2027-07-10"), "2027-07-05");
  assert.equal(mondayOf("2027-01-04"), "2027-01-04");
  assert.equal(mondayOf("2027-01-03"), "2026-12-28");
});

test("only a completed barbell bench at 225 or more opens the next phase", () => {
  assert.equal(isStrengthBenchName("Barbell Bench Press"), true);
  assert.equal(isStrengthBenchName("Barbell Bench Press, Volume"), false);
  assert.equal(isStrengthBenchName("Dumbbell Bench Press"), false);
  assert.equal(isStrengthBenchName("Close-Grip Bench Press"), false);
  assert.equal(benchUnlockFromSet({ name: "Barbell Bench Press", load: 225, reps: 1, completed: true }), true);
  assert.equal(benchUnlockFromSet({ name: "Barbell Bench Press", load: 230, reps: 1, completed: true, set_kind: "heavy" }), true);
  assert.equal(benchUnlockFromSet({ name: "Barbell Bench Press", load: 225, reps: 0, completed: true }), false);
  assert.equal(benchUnlockFromSet({ name: "Barbell Bench Press", load: 224.5, reps: 3, completed: true }), false);
  assert.equal(benchUnlockFromSet({ name: "Barbell Bench Press", load: 225, reps: 1, completed: false }), false);
  assert.equal(benchUnlockFromSet({ name: "Barbell Bench Press, Volume", load: 225, reps: 5, completed: true }), false);
  const early = benchMilestone([
    { name: "Barbell Bench Press", load: 205, reps: 4, completed: true, session_date: "2026-11-20" },
    { name: "Barbell Bench Press, Volume", load: 225, reps: 1, completed: true, session_date: "2026-11-22" },
  ]);
  assert.equal(early.hit, false);
  assert.equal(early.best.load, 205);
  assert.equal(early.remaining, 20);
  assert.equal(early.goal, BENCH_GOAL);
  const hit = benchMilestone([
    { id: 2, name: "Barbell Bench Press", load: 225, reps: 1, completed: true, session_date: "2027-02-02" },
    { id: 1, name: "Barbell Bench Press", load: 230, reps: 1, completed: true, session_date: "2027-03-01" },
  ]);
  assert.equal(hit.hit, true);
  assert.equal(hit.first.date, "2027-02-02");
  assert.equal(hit.best.load, 230);
});

test("the phase follows the bench unless he overrides it", () => {
  const shy = benchMilestone([{ name: "Barbell Bench Press", load: 205, reps: 3, completed: true, session_date: "2026-11-20" }]);
  const made = benchMilestone([{ name: "Barbell Bench Press", load: 225, reps: 1, completed: true, session_date: "2027-02-14" }]);
  assert.equal(resolvePhase({ milestone: shy, today: "2026-11-28" }).phase, "upper");
  const auto = resolvePhase({ milestone: made, today: "2027-02-20" });
  assert.equal(auto.phase, "ironman");
  assert.equal(auto.source, "bench");
  assert.equal(auto.switchedOn, "2027-02-14");
  const stay = resolvePhase({ override: "upper", milestone: made, today: "2027-02-20" });
  assert.equal(stay.phase, "upper");
  assert.equal(stay.source, "override");
  const early = resolvePhase({ override: "ironman", switchedOn: "2026-12-15", milestone: shy, today: "2026-12-20" });
  assert.equal(early.phase, "ironman");
  assert.equal(early.switchedOn, "2026-12-15");
  const earlyToday = resolvePhase({ override: "ironman", milestone: shy, today: "2026-12-01" });
  assert.equal(earlyToday.switchedOn, "2026-12-01");
});

test("the week is built backward from Muncie and mixes lift days with cardio", () => {
  const plan = buildPlan("2027-01-04");
  assert.equal(plan.race, RACE_DATE);
  assert.equal(plan.weeks[0].start, "2027-01-04");
  assert.equal(plan.weeks[0].phase, "base");
  assert.equal(plan.weeks.at(-1).race_week, true);
  assert.equal(plan.weeks.at(-1).phase, "taper");
  assert.equal(plan.weeks.at(-2).phase, "taper");
  assert.equal(plan.weeks.at(-3).phase, "peak");
  const phases = new Set(plan.weeks.map((week) => week.phase));
  assert.deepEqual([...phases].sort(), ["base", "build", "peak", "taper"]);
  const base = plan.weeks[0];
  const lifts = base.days.filter((day) => day.lift);
  assert.ok(lifts.length >= 3);
  assert.ok(base.days.some((day) => day.lift && day.cardio));
  assert.ok(base.days.some((day) => day.cardio === "swim"));
  assert.ok(base.days.some((day) => day.cardio === "bike"));
  assert.ok(base.days.some((day) => day.cardio === "run"));
  assert.equal(base.days[0].lift, "push_a");
  assert.equal(base.days[0].lift_label, "Push A");
  const odd = plan.weeks[1];
  assert.equal(odd.days[0].lift, "push_b");
  const race = plan.weeks.at(-1).days.find((day) => day.date === RACE_DATE);
  assert.equal(race.race, true);
  assert.equal(race.weekday, "Sat");
  assert.equal(race.lift, null);
  const late = buildPlan("2027-06-01");
  assert.ok(late.weeks.length < plan.weeks.length);
  assert.equal(late.weeks.at(-1).phase, "taper");
  assert.equal(late.weeks[0].phase !== "base" || late.weeks.length > 8, true);
  const midweek = buildPlan("2027-01-06");
  const firstDays = midweek.weeks[0].days.filter((day) => day.before);
  assert.equal(firstDays.length, 2);
  assert.equal(dayOn(plan, "2027-01-04").day.lift, "push_a");
  assert.equal(weekOn(plan, "2027-07-10").race_week, true);
});

test("normal weeks keep at least three lifts, and race week does not", () => {
  const plan = buildPlan("2027-01-04");
  for (const week of plan.weeks) {
    if (week.race_week) continue;
    assert.ok(week.days.filter((day) => day.lift).length >= 3, week.phase + " " + week.start);
  }
  const raceWeek = plan.weeks.at(-1);
  assert.ok(raceWeek.days.filter((day) => day.lift).length < 3);
});

test("the six days are the playbook block, with warm-ups and road swaps", () => {
  const push = SPLITS.push_a;
  assert.equal(push.exercises[0].name, "Barbell Bench Press");
  assert.equal(push.exercises[0].kind, "primary");
  assert.equal(push.exercises[0].scheme, "4 x 10, 8, 6, 6");
  assert.match(push.warm[0], /Band pull-aparts/);
  assert.match(push.finisher, /Push-up burnout/);
  assert.equal(push.exercises.length, 6);
  assert.equal(SPLITS.pull_a.exercises[0].name, "Deadlift");
  assert.equal(SPLITS.legs_a.exercises[0].name, "Back Squat");
  assert.equal(SPLITS.push_b.exercises[0].name, "Standing Overhead Press");
  assert.equal(SPLITS.pull_b.exercises[0].name, "Barbell Row");
  assert.equal(SPLITS.legs_b.exercises[0].name, "Romanian Deadlift");
  assert.equal(SPLITS.legs_b.exercises.some((ex) => ex.name === "Bulgarian Split Squat"), true);
  const road = playbookSwap("Barbell Bench Press").options.map((o) => o.name);
  assert.ok(road.includes("Dumbbell Floor Press"));
  assert.ok(road.includes("Deep Push-Up"));
  assert.equal(nextSplitKey([]), "push_a");
  assert.equal(nextSplitKey(["legs_a", "push_a"]), "push_b");
  assert.equal(nextSplitKey(["legs_b"]), "push_a");
});

test("a lagging scan region moves one accessory, and variations rotate without touching the anchor", () => {
  const seed = adaptSplit(SPLITS.push_a, { weekIndex: 0 });
  assert.equal(seed.exercises.map((ex) => ex.name).join("|"), SPLITS.push_a.exercises.map((ex) => ex.name).join("|"));
  const arms = adaptSplit(SPLITS.push_a, { weekIndex: 0, rings: { arms: { ready: true, pct: 20 }, trunk: { ready: true, pct: 80 }, legs: { ready: true, pct: 70 } } });
  assert.equal(arms.lag, "arms");
  assert.equal(arms.exercises[0].name, "Barbell Bench Press");
  assert.equal(arms.exercises.find((ex) => ex.name === "Close-Grip Bench Press") != null, true);
  assert.equal(arms.exercises.some((ex) => ex.name === "Cable Fly"), false);
  const later = adaptSplit(SPLITS.push_a, { weekIndex: 4 });
  assert.equal(later.exercises.find((ex) => ex.name === "Dumbbell Fly") != null, true);
  assert.equal(laggingRegion({ arms: { pct: 40 }, trunk: { pct: 44 }, legs: { pct: 42 } }), null);
});

test("an easy session adds a set instead of jumping the weight", () => {
  const ex = { id: 1, name: "Barbell Bench Press", kind: "primary", sets: 4, rep_low: 6, rep_high: 10, increment: 5, start_load: 185 };
  const easy = [{ session_date: "2027-03-01", sets: [work(185, 6, { rir: 3 }), work(185, 6, { rir: 3 }), work(185, 6, { rir: 3 }), work(185, 6, { rir: 3 })] }];
  const out = progressStrength(ex, easy, { phase: "build" });
  assert.equal(out.load, 185);
  assert.equal(out.sets, 5);
  assert.equal(out.status, "sets");
});

test("a bike prescription names the inputs and the watts when FTP is known", () => {
  const easy = cardioPrescription("bike_endurance", { phase: "base", weekInPhase: 1, weeksInPhase: 8, date: "2027-01-12" });
  assert.equal(easy.sport, "bike");
  assert.ok(easy.minutes >= 45);
  assert.ok(easy.inputs.includes("power"));
  assert.ok(easy.inputs.includes("distance_mi"));
  assert.match(easy.detail, /Trainer is fine/);
  assert.equal(easy.detail.includes("\u2014"), false);
  const powered = cardioPrescription("bike_race", { phase: "peak", weekInPhase: 2, weeksInPhase: 3, ftp: 250, date: "2027-06-16" });
  assert.match(powered.detail, /watts/);
  assert.match(powered.detail, /Outside/);
  const brick = cardioPrescription("brick_long", { phase: "build", weekInPhase: 5, weeksInPhase: 10, date: "2027-04-10" });
  assert.equal(brick.sport, "brick");
  assert.equal(brick.blocks.length, 2);
  assert.equal(brick.blocks[0].sport, "bike");
  assert.equal(brick.blocks[1].sport, "run");
});

test("base and build add weight, peak and taper hold it and may add a rep", () => {
  const ex = { id: 1, name: "Barbell Bench Press", kind: "primary", sets: 4, rep_low: 4, rep_high: 6, increment: 5, start_load: 185 };
  const hist = [{ session_date: "2027-03-01", sets: [work(185, 4), work(185, 4), work(185, 4), work(185, 4, { rir: 3 })] }];
  const grown = progressStrength(ex, hist, { phase: "build" });
  assert.equal(grown.load, suggest(ex, hist, {}).load);
  assert.equal(grown.load, 190);
  const held = progressStrength(ex, hist, { phase: "peak" });
  assert.equal(held.load, 185);
  assert.equal(held.status, "reps");
  assert.equal(held.reps, 5);
  const taper = progressStrength(ex, hist, { phase: "taper" });
  assert.equal(taper.sets, 2);
  assert.equal(taper.load, 185);
  const grind = [{ session_date: "2027-03-01", sets: [work(185, 4, { rir: 1 }), work(185, 4, { rir: 1 }), work(185, 4, { rir: 1 }), work(185, 4, { rir: 1 })] }];
  const stay = progressStrength(ex, grind, { phase: "peak" });
  assert.equal(stay.status, "hold");
  assert.equal(stay.load, 185);
});

test("the 70.3 estimate is the three legs plus seven minutes of transitions", () => {
  const swims = [{ id: 1, log_date: "2027-04-01", distance_yd: 2000, duration_sec: 2000 * 1.2 }];
  const bikes = [{ id: 2, log_date: "2027-04-02", duration_sec: 20 * 60, avg_power: 250, distance_mi: 8 }];
  const runs = [{ id: 3, log_date: "2027-04-03", distance_mi: 4, duration_sec: 4 * 450, rpe: 8 }];
  const out = estimate703({ swims, bikes, runs, bodyLb: 210, goalSeconds: 5.5 * 3600, today: "2027-04-10" });
  assert.equal(out.ready, true);
  assert.deepEqual(out.missing, []);
  const swim = (SWIM_YD / 2000) * (2000 * 1.2);
  const bike = (BIKE_MI / 8) * (20 * 60);
  const run = (RUN_MI / 4) * (4 * 450);
  assert.equal(out.seconds, Math.round(swim + bike + run + T1_SEC + T2_SEC));
  assert.equal(T1_SEC + T2_SEC, 7 * 60);
  assert.match(out.detail, /latest swim, bike, or run/);
  assert.match(out.parts.bike.note, /Apr 2, 2027, 8 mi in 20:00, 24 mph/);
  assert.match(out.parts.run.note, /Apr 3, 2027/);
  assert.equal(out.parts.bike.source.date, "2027-04-02");
  assert.equal(out.clock.includes("\u2014"), false);
  assert.ok(out.delta_label.length > 0);
  const partial = estimate703({ swims, bikes: [], runs: [], bodyLb: 210, today: "2027-04-10" });
  assert.equal(partial.ready, false);
  assert.equal(partial.seconds, null);
  assert.ok(partial.missing.includes("bike"));
  assert.ok(partial.missing.includes("run"));
});

test("the latest qualifying session replaces an older one", () => {
  const out = estimate703({
    today: "2026-12-15",
    swims: [{ id: 9, log_date: "2025-03-16", distance_yd: 2292, duration_sec: 58 * 60 + 19, avg_hr: 159 }],
    bikes: [{ id: 3, log_date: "2026-12-15", distance_mi: 14, duration_sec: 3600, avg_power: 107, avg_hr: 138 }],
    runs: [
      { id: 2, log_date: "2026-12-09", duration_sec: 0, notes: "Ruck around Meadowbrook" },
      { id: 1, log_date: "2026-12-09", distance_mi: 3.1, duration_sec: 3180, avg_hr: 104 },
      { id: 8, log_date: "2026-12-01", distance_mi: 6, duration_sec: 3600 },
    ],
  });
  const swim = (SWIM_YD / 2292) * (58 * 60 + 19);
  const bike = (BIKE_MI / 14) * 3600;
  const run = (RUN_MI / 3.1) * 3180;
  assert.equal(out.ready, true);
  assert.equal(out.parts.swim.seconds, Math.round(swim));
  assert.equal(out.parts.bike.seconds, Math.round(bike));
  assert.equal(out.parts.run.seconds, Math.round(run));
  assert.equal(out.seconds, Math.round(swim + bike + run + T1_SEC + T2_SEC));
  assert.equal(out.parts.swim.source.date, "2025-03-16");
  assert.equal(out.parts.swim.source.distance_yd, 2292);
  assert.equal(out.parts.swim.source.duration_sec, 3499);
  assert.match(out.parts.swim.note, /Mar 16, 2025, 2,292 yd in 58:19/);
  assert.match(out.parts.swim.note, /older than 8 weeks/);
  assert.equal(out.parts.bike.source.id, 3);
  assert.match(out.parts.bike.note, /Dec 15, 2026, 14 mi in 1:00:00, 14 mph/);
  assert.equal(out.parts.run.source.id, 1);
  assert.match(out.parts.run.note, /Dec 9, 2026, 3.1 mi in 53:00/);
  assert.equal(out.stale, true);
  const replaced = estimate703({
    today: "2026-12-16",
    swims: [{ id: 9, log_date: "2025-03-16", distance_yd: 2292, duration_sec: 3499 }],
    bikes: [{ id: 3, log_date: "2026-12-15", distance_mi: 14, duration_sec: 3600 }],
    runs: [
      { id: 1, log_date: "2026-12-09", distance_mi: 3.1, duration_sec: 3180 },
      { id: 10, log_date: "2026-12-16", distance_mi: 5, duration_sec: 2700 },
    ],
  });
  assert.equal(replaced.parts.run.source.id, 10);
  assert.equal(replaced.parts.run.seconds, Math.round((RUN_MI / 5) * 2700));
});

test("a brick counts toward bike and run, and weeks start on Monday", () => {
  const logs = [
    { log_date: "2027-01-04", sport: "swim", duration_sec: 1800, distance_yd: 1500 },
    { log_date: "2027-01-05", sport: "brick", blocks: [{ sport: "bike", duration_sec: 3600, distance_mi: 18 }, { sport: "run", duration_sec: 1200, distance_mi: 3 }] },
    { log_date: "2026-12-31", sport: "run", duration_sec: 600, distance_mi: 1 },
  ];
  const lifts = [
    { session_id: 1, session_date: "2027-01-04", load: 185, reps: 4, completed: true },
    { session_id: 1, session_date: "2027-01-04", load: 185, reps: 4, completed: true },
    { session_id: 2, session_date: "2027-01-06", load: 100, reps: 8, completed: true },
  ];
  const week = weekVolume(logs, lifts, "2027-01-06");
  assert.equal(week.start, "2027-01-04");
  assert.equal(week.swim.yards, 1500);
  assert.equal(week.bike.miles, 18);
  assert.equal(week.run.miles, 3);
  assert.equal(week.lift.sessions, 2);
  assert.equal(week.lift.volume, 185 * 8 + 100 * 8);
  const flat = flattenCardio(logs);
  assert.equal(flat.bikes.length, 1);
  assert.equal(flat.runs.filter((row) => row.distance_mi === 3).length, 1);
  assert.equal(flat.runs.length, 2);
  const rows = recentWeeks(logs, lifts, "2027-01-06", 2);
  assert.equal(rows[0].label, "This week");
  assert.equal(rows[1].run.miles, 1);
});

test("cardio input is rejected when the sport or the effort is missing", () => {
  assert.equal(cleanCardio({ sport: "row" }).error.includes("Pick"), true);
  assert.match(cleanCardio({ sport: "bike" }).error, /distance or a time/);
  const bike = cleanCardio({ sport: "bike", log_date: "2027-03-01", distance_mi: 20, duration_sec: 3600, avg_power: 180, avg_hr: 140, rpe: 4, notes: "Trainer." });
  assert.equal(bike.value.sport, "bike");
  assert.equal(bike.value.avg_power, 180);
  const brick = cleanCardio({
    sport: "brick",
    log_date: "2027-03-02",
    blocks: [
      { sport: "bike", distance_mi: 20, duration_sec: 3600 },
      { sport: "run", distance_mi: 3, duration_sec: 1500 },
    ],
  });
  assert.equal(brick.value.blocks.length, 2);
  assert.equal(brick.value.duration_sec, 5100);
  assert.match(cleanCardio({ sport: "bike", avg_hr: 10, duration_sec: 60 }).error, /Heart rate/);
});

test("editing a cardio log updates the numbers and leaves the row in place", () => {
  const existing = { id: 4, sport: "bike", log_date: "2026-12-04", session_id: 8, planned_key: "bike_endurance", duration_sec: 3600, distance_mi: 18, avg_power: 168, avg_hr: 138, rpe: 4, notes: "Trainer.", blocks: null };
  const edited = mergeCardioEdit(existing, { duration_sec: 4200, distance_mi: 18.25, avg_hr: 142, notes: "Trainer, seated." });
  assert.equal(edited.error, undefined);
  assert.equal(edited.value.sport, "bike");
  assert.equal(edited.value.log_date, "2026-12-04");
  assert.equal(edited.value.session_id, 8);
  assert.equal(edited.value.planned_key, "bike_endurance");
  assert.equal(edited.value.duration_sec, 4200);
  assert.equal(edited.value.distance_mi, 18.25);
  assert.equal(edited.value.avg_power, 168);
  assert.equal(edited.value.avg_hr, 142);
  assert.equal(edited.value.notes, "Trainer, seated.");
  assert.equal(mergeCardioEdit(existing, { sport: "run", avg_hr: 10, duration_sec: 60 }).error.includes("Heart rate"), true);
  assert.equal(mergeCardioEdit(existing, { avg_hr: null, distance_mi: 18, duration_sec: 3600 }).value.avg_hr, null);
  const brick = mergeCardioEdit(
    { id: 9, sport: "brick", log_date: "2026-12-05", blocks: [{ sport: "bike", duration_sec: 3600, distance_mi: 18 }, { sport: "run", duration_sec: 1200, distance_mi: 3 }] },
    { blocks: [{ sport: "bike", duration_sec: 3000, distance_mi: 16, avg_hr: 140, avg_power: 170 }, { sport: "run", duration_sec: 900, distance_mi: 2, avg_hr: 150 }] },
  );
  assert.equal(brick.value.sport, "brick");
  assert.equal(brick.value.duration_sec, 3900);
  assert.equal(brick.value.blocks[0].avg_power, 170);
  assert.equal(brick.value.blocks[1].avg_hr, 150);
});

test("baseline cardio feeds the estimate and leaves the bench block alone", () => {
  const view = assembleV3({
    profile: { goal_703_seconds: 5.5 * 3600 },
    benchSets: [{ name: "Barbell Bench Press", load: 205, reps: 4, completed: true, session_date: "2026-11-20" }],
    cardioLogs: [
      { log_date: "2026-11-21", sport: "swim", distance_yd: 1600, duration_sec: 1800 },
      { log_date: "2026-11-22", sport: "bike", distance_mi: 20, duration_sec: 3600, avg_power: 180 },
      { log_date: "2026-11-23", sport: "run", distance_mi: 4, duration_sec: 2000, rpe: 8 },
    ],
    today: "2026-11-28",
    bodyLb: 248,
    recentSplits: ["push_a"],
  });
  assert.equal(view.phase, "upper");
  assert.equal(view.active, false);
  assert.equal(view.source !== "bench" || view.phase === "upper", true);
  assert.equal(view.suggestion, null);
  assert.equal(view.projection.ready, true);
  assert.ok(view.projection.seconds > 0);
  assert.equal(nextSplitKey(["push_a"]), "pull_a");
  assert.equal(nextSplitKey(["push_a", null, "bike"]), "pull_a");
});

test("assemble keeps the upper block until the bench, then builds from that date", () => {
  const before = assembleV3({
    profile: {},
    benchSets: [{ name: "Barbell Bench Press", load: 205, reps: 4, completed: true, session_date: "2026-11-20" }],
    cardioLogs: [],
    today: "2026-11-28",
    bodyLb: 248,
  });
  assert.equal(before.phase, "upper");
  assert.equal(before.active, false);
  assert.equal(before.bench.remaining, 20);
  assert.equal(before.plan.start, "2026-11-28");
  const after = assembleV3({
    profile: { goal_703_seconds: 5 * 3600 },
    benchSets: [{ name: "Barbell Bench Press", load: 225, reps: 1, completed: true, session_date: "2027-02-02" }],
    cardioLogs: [],
    today: "2027-02-10",
    bodyLb: 230,
    recentSplits: ["push_a"],
  });
  assert.equal(after.phase, "ironman");
  assert.equal(after.source, "bench");
  assert.equal(after.switched_on, "2027-02-02");
  assert.equal(after.plan.start, "2027-02-02");
  assert.equal(after.plan.weeks[0].start, mondayOf("2027-02-02"));
  assert.equal(after.projection.goal_seconds, 18000);
});

test("the 3.0 migration is additive and locks cardio rows to the owner", () => {
  const sql = readFileSync(new URL("../" + V3_MIGRATION, import.meta.url), "utf8");
  const body = sql.replace(/--[^\n]*/g, "").toLowerCase();
  assert.match(body, /create table if not exists public\.cardio_logs/);
  assert.match(body, /enable row level security/);
  assert.match(body, /using \(\(select auth\.uid\(\)\) = user_id\)/);
  assert.match(body, /with check \(\(select auth\.uid\(\)\) = user_id\)/);
  assert.match(body, /revoke all on table public\.cardio_logs from anon, authenticated/);
  assert.match(body, /grant select, insert, update, delete on table public\.cardio_logs to authenticated/);
  assert.equal(body.includes("revoke all on table public.cardio_logs from service_role"), false);
  assert.equal(/\bupdate\s+public\./.test(body), false);
  assert.equal(/\bdelete\s+from\b/.test(body), false);
  assert.equal(/\btruncate\b/.test(body), false);
  assert.match(body, /phase_override/);
  assert.match(body, /goal_703_seconds/);
  assert.match(body, /split_key/);
});
