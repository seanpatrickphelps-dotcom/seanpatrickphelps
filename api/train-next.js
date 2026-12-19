// GET /api/train-next?day=1   -> today's prescription for that day, prehab, readiness-adjusted, plus deload check
// GET /api/train-next?board=1 -> dashboard and trend scoreboard for every exercise with a goal
// Header: Authorization: Bearer <access_token>
import { json, db, requireUser, ensureSeeded, scoreboard, deloadCheck, historyByExercise, readiness, sessionStats, PREHAB, buildSlotSuggestion, migrationError, targetsOf, schemaMissing, calendarDate, weightProgress, profilePatchForSean, shouldSeedWeighIn, seanWeightDefaults, liftingDaysFromSets, summarizeLiftingMonths, physiqueView, substitutionOptions } from "../lib/train.js";
import { assembleV3, splitByKey, splitByDay, sportByDay, matchSplit, progressStrength, cardioPrescription, dayOn, recentWeeks, addDays, mondayOf, v3MigrationMessage, adaptSplit, playbookSwap, historyForExercise, isF3Session, trainedDates, cardioDates } from "../lib/train-v3.js";

// Consecutive planned sessions finished without missing two in a row (Rule 07: never miss twice).
function streakOf(sessions) {
  const done = sessions.filter((s) => s.finished && (isF3Session(s) || (s.modality !== "cardio" && Number(s.workout_day) < 21))).map((s) => s.session_date).sort().reverse();
  if (!done.length) return { count: 0, last: null };
  const uniq = [...new Set(done)];
  let count = 1;
  for (let i = 1; i < uniq.length; i++) {
    const gap = (new Date(uniq[i - 1]) - new Date(uniq[i])) / 864e5;
    if (gap <= 4) count++; else break;   // a normal week has gaps of 1 to 3 days; 4+ breaks it
  }
  return { count, last: uniq[0] };
}

export default async function handler(req, res) {
  try {
    const user = await requireUser(req);
    await ensureSeeded(user.id);
    const uid = user.id;

    if (req.query.history === "1") {
      const today = calendarDate(req.query.on);
      const rows = await loggedSetsSince(uid, "2026-08-31T05:00:00Z");
      let extraDates = [];
      try {
        const logged = await db(`sessions?user_id=eq.${uid}&modality=eq.f3&finished=eq.true&select=session_date`) || [];
        extraDates.push(...logged.map((row) => row.session_date));
      } catch (e) {
        if (!schemaMissing(e) && !v3MigrationMessage(e)) throw e;
      }
      let cardioSessions = [];
      try {
        cardioSessions = await db(`sessions?user_id=eq.${uid}&modality=eq.cardio&finished=eq.true&select=session_date,modality,sport,finished`) || [];
      } catch (e) {
        if (!schemaMissing(e) && !v3MigrationMessage(e)) throw e;
      }
      let cardioLogs = [];
      try {
        cardioLogs = await db(`cardio_logs?user_id=eq.${uid}&select=log_date`) || [];
      } catch (e) {
        if (!schemaMissing(e) && !v3MigrationMessage(e)) throw e;
      }
      extraDates.push(...cardioDates(cardioSessions, cardioLogs));
      const dates = trainedDates(liftingDaysFromSets(rows, today), extraDates, today);
      const weeks = await volumeWeeks(uid, today);
      return json(res, 200, { today, months: summarizeLiftingMonths({ dates, today }), weeks });
    }

    if (req.query.date) {
      const date = String(req.query.date);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return json(res, 400, { error: "Date must be YYYY-MM-DD." });
      const profile = (await db(`profiles?user_id=eq.${uid}&select=*`))[0] || null;
      const nutrition = (await optionalFood(`nutrition_logs?user_id=eq.${uid}&log_date=eq.${date}&select=log_date,calories,protein,carbs,fat`))?.[0] || null;
      const meals = await optionalFood(`nutrition_meals?user_id=eq.${uid}&log_date=eq.${date}&select=id,log_date,items,calories,protein,carbs,fat,note&order=id`) || [];
      const hydration = (await optionalFood(`hydration_logs?user_id=eq.${uid}&log_date=eq.${date}&select=log_date,ounces`))?.[0] || null;
      return json(res, 200, { date, nutrition, meals, hydration, targets: targetsOf(profile) });
    }

    const day = Number(req.query.day || 0);
    const board = req.query.board === "1";
    const today = calendarDate(req.query.on);

    const all = await db(`exercises?user_id=eq.${uid}&select=*&order=workout_day,sort_order`);
    const sets = await db(`sets?user_id=eq.${uid}&select=*,sessions(session_date,finished,split_key)&order=logged_at.desc&limit=1500`);
    const hist = historyByExercise(sets.filter((s) => s.sessions?.finished));
    const sessions = await db(`sessions?user_id=eq.${uid}&select=*&order=session_date.desc,id.desc&limit=30`);
    const unfinished = await db(`sessions?user_id=eq.${uid}&finished=eq.false&select=*&order=id.desc`) || [];
    const profile = await ensureSeanWeight(uid, user.email, (await db(`profiles?user_id=eq.${uid}&select=*`))[0] || null, today);
    const lastBw = sessions.find((s) => s.bodyweight)?.bodyweight ?? profile?.start_bodyweight ?? null;
    const byName = (n) => all.find((e) => e.name === n && !e.is_library);
    const strengthBench = hist[byName("Barbell Bench Press")?.id] || [];

    // Deload: primaries plus readiness history. Library substitutes are not program lifts.
    const primaries = all.filter((e) => e.kind === "primary" && !e.is_library).map((ex) => ({ ex, hist: hist[ex.id] || [] }));
    const deload = deloadCheck(primaries, sessions.filter((s) => s.finished));

    // Dashboard
    const startDate = all.map((e) => e.start_date).filter(Boolean).sort()[0] || today;
    const week = Math.min(16, Math.max(1, Math.floor((new Date(today) - new Date(startDate)) / 6048e5) + 1));
    const card = (n) => { const ex = byName(n); return ex ? scoreboard(ex, hist[ex.id] || [], lastBw) : null; };
    const todaySets = sets.filter((s) => s.sessions?.session_date === today);
    const dashboard = {
      week, weeks: 16, body: { start: profile?.start_bodyweight ?? null, now: lastBw, goal: profile?.goal_bodyweight ?? 225 },
      bench: card("Barbell Bench Press"), pullups: card("Pull-Up"), pushups: card("Push-Ups"), rdl: card("Romanian Deadlift"),
      pain_today: todaySets.length ? Math.max(0, ...todaySets.map((s) => Number(s.pain || 0))) : null,
    };

    if (board) {
      const cards = all.filter((e) => (e.goal_load || e.goal_reps) && !e.is_library).map((ex) => scoreboard(ex, hist[ex.id] || [], lastBw));
      const openAny = unfinished[0] || sessions.find((s) => !s.finished) || null;
      const nutrition_today = (await optionalFood(`nutrition_logs?user_id=eq.${uid}&log_date=eq.${today}&select=log_date,calories,protein,carbs,fat`))?.[0] || null;
      const meals_today = await optionalFood(`nutrition_meals?user_id=eq.${uid}&log_date=eq.${today}&select=id,log_date,items,calories,protein,carbs,fat,note&order=id`) || [];
      const hydration_today = (await optionalFood(`hydration_logs?user_id=eq.${uid}&log_date=eq.${today}&select=log_date,ounces`))?.[0] || null;
      const weigh_in_today = (await optionalFood(`weigh_ins?user_id=eq.${uid}&log_date=eq.${today}&select=log_date,pounds`))?.[0] || null;
      const latest_weigh_in = (await optionalFood(`weigh_ins?user_id=eq.${uid}&select=log_date,pounds&order=log_date.desc&limit=1`))?.[0] || null;
      const weight = weightProgress({ start: profile?.start_bodyweight, current: latest_weigh_in?.pounds ?? profile?.start_bodyweight ?? null, goal: profile?.goal_bodyweight });
      const body_scans = await optionalFood(`body_scans?user_id=eq.${uid}&select=*&order=scan_date.asc`);
      const scans_ready = Array.isArray(body_scans);
      const physique = scans_ready ? physiqueView({ profile, scans: body_scans, latestWeighIn: latest_weigh_in }) : { ready: false };
      const bodyLb = latest_weigh_in?.pounds ?? lastBw ?? profile?.start_bodyweight ?? null;
      const v3 = await loadV3(uid, all, sets, profile, bodyLb, sessions, today);
      return json(res, 200, { user: { id: uid, email: user.email }, profile, last_bodyweight: lastBw, dashboard, cards, deload, exercises: all.filter((e) => !e.is_library), open_session: openAny, streak: streakOf(sessions), nutrition_today, meals_today, hydration_today, nutrition_date: today, weigh_in_today, latest_weigh_in, weight, body_scans: body_scans || [], scans_ready, physique, v3 });
    }

    // Calendar: every session in a month, one line each.
    if (req.query.month) {
      const [y, m] = String(req.query.month).split("-").map(Number);
      const from = `${y}-${String(m).padStart(2, "0")}-01`;
      const to = `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, "0")}-01`;
      let rows;
      try {
        rows = await db(`sessions?user_id=eq.${uid}&session_date=gte.${from}&session_date=lt.${to}&select=id,workout_day,session_date,bodyweight,finished,readiness,deload,modality,sport,split_key&order=session_date`);
      } catch (e) {
        if (!schemaMissing(e) && !v3MigrationMessage(e)) throw e;
        try {
          rows = await db(`sessions?user_id=eq.${uid}&session_date=gte.${from}&session_date=lt.${to}&select=id,workout_day,session_date,bodyweight,finished,readiness,deload,modality,sport&order=session_date`);
        } catch (e2) {
          if (!schemaMissing(e2) && !v3MigrationMessage(e2)) throw e2;
          rows = await db(`sessions?user_id=eq.${uid}&session_date=gte.${from}&session_date=lt.${to}&select=id,workout_day,session_date,bodyweight,finished,readiness,deload&order=session_date`);
        }
      }
      const ids = rows.map((r) => r.id);
      const counts = {};
      if (ids.length) {
        const ss = await db(`sets?user_id=eq.${uid}&session_id=in.(${ids.join(",")})&select=session_id,pain,load,reps`);
        for (const x of ss) {
          const c = (counts[x.session_id] ||= { sets: 0, pain: 0, volume: 0 });
          c.sets++; c.pain = Math.max(c.pain, Number(x.pain || 0)); c.volume += Number(x.load || 0) * Number(x.reps || 0);
        }
      }
      const nutrition = await optionalFood(`nutrition_logs?user_id=eq.${uid}&log_date=gte.${from}&log_date=lt.${to}&select=log_date,calories,protein,carbs,fat&order=log_date`) || [];
      const meals = await optionalFood(`nutrition_meals?user_id=eq.${uid}&log_date=gte.${from}&log_date=lt.${to}&select=id,log_date,items,calories,protein,carbs,fat,note&order=log_date,id`) || [];
      const hydration = await optionalFood(`hydration_logs?user_id=eq.${uid}&log_date=gte.${from}&log_date=lt.${to}&select=log_date,ounces&order=log_date`) || [];
      return json(res, 200, { month: `${y}-${String(m).padStart(2, "0")}`, days: rows.map((r) => ({ ...r, ...(counts[r.id] || { sets: 0, pain: 0, volume: 0 }) })), nutrition, meals, hydration, streak: streakOf(sessions) });
    }

    // One past session, with every set grouped by exercise.
    if (req.query.session) {
      const sid = Number(req.query.session);
      const sess = (await db(`sessions?id=eq.${sid}&user_id=eq.${uid}&select=*`))[0];
      if (!sess) return json(res, 404, { error: "Session not found." });
      const ss = await db(`sets?user_id=eq.${uid}&session_id=eq.${sid}&select=*&order=exercise_id,set_number`);
      const exs = all.filter((e) => e.workout_day === sess.workout_day && !e.is_library);
      let swaps = [];
      try { swaps = await db(`session_swaps?user_id=eq.${uid}&session_id=eq.${sid}&select=planned_exercise_id,replacement_exercise_id`); }
      catch (e) { const msg = migrationError(e); if (!msg) throw e; }
      const swapFrom = {};
      for (const sw of swaps) {
        const planned = all.find((e) => e.id === sw.planned_exercise_id);
        if (planned) swapFrom[sw.replacement_exercise_id] = planned.name;
      }
      const shown = new Set();
      const detail = [];
      const pushBlock = (ex, mine, from) => {
        shown.add(ex.id);
        const block = { exercise_id: ex.id, name: ex.name, kind: ex.kind, unilateral: ex.unilateral, sets: mine.map(({ id, set_number, side, set_kind, load, reps, rir, seconds, pain, assist_load }) => ({ id, set_number, side, set_kind, load, reps, rir, seconds, pain, assist_load })), stats: sessionStats(ex, mine) };
        if (from) block.swapped_from = from;
        detail.push(block);
      };
      for (const ex of exs) {
        const mine = ss.filter((x) => x.exercise_id === ex.id);
        if (mine.length) pushBlock(ex, mine, swapFrom[ex.id]);
      }
      for (const ex of all) {
        if (shown.has(ex.id)) continue;
        const mine = ss.filter((x) => x.exercise_id === ex.id);
        if (mine.length) pushBlock(ex, mine, swapFrom[ex.id]);
      }
      const day = String(sess.session_date).slice(0, 10);
      let f3 = null;
      if (isF3Session(sess)) {
        try { f3 = (await db(`f3_logs?user_id=eq.${uid}&session_id=eq.${sid}&select=log_date,duration_min,ao,q,rpe,notes&order=id.desc&limit=1`))?.[0] || null; }
        catch (e) { if (!schemaMissing(e) && !v3MigrationMessage(e)) throw e; }
      }
      let cardio = null;
      if (sess.modality === "cardio" || ["swim", "bike", "run", "brick"].includes(sess.sport)) {
        try {
          cardio = (await db(`cardio_logs?user_id=eq.${uid}&session_id=eq.${sid}&select=id,log_date,sport,distance_yd,distance_mi,duration_sec,avg_power,avg_hr,rpe,notes,blocks,planned_key&order=id.desc&limit=1`))?.[0] || null;
        } catch (e) {
          if (!schemaMissing(e) && !v3MigrationMessage(e)) throw e;
        }
      }
      const nutrition = (await optionalFood(`nutrition_logs?user_id=eq.${uid}&log_date=eq.${day}&select=log_date,calories,protein,carbs,fat`))?.[0] || null;
      const meals = await optionalFood(`nutrition_meals?user_id=eq.${uid}&log_date=eq.${day}&select=id,log_date,items,calories,protein,carbs,fat,note&order=id`) || [];
      const hydration = (await optionalFood(`hydration_logs?user_id=eq.${uid}&log_date=eq.${day}&select=log_date,ounces`))?.[0] || null;
      return json(res, 200, { session: sess, detail, f3, cardio, nutrition, meals, hydration });
    }

    const split = req.query.split ? splitByKey(String(req.query.split)) : (day >= 11 ? splitByDay(day) : null);
    const sport = req.query.sport ? String(req.query.sport) : (day >= 11 && !split ? sportByDay(day) : null);
    if (split || sport) {
      const bodyLb = lastBw ?? profile?.start_bodyweight ?? null;
      const v3 = await loadV3(uid, all, sets, profile, bodyLb, sessions, today);
      return json(res, 200, await v3Session({ uid, all, sets, hist, sessions: mergeSessions(sessions, unfinished), strengthBench, split, sport, on: today, key: req.query.key ? String(req.query.key) : "", v3, profile, query: req.query }));
    }

    const exercises = all.filter((e) => e.workout_day === day && !e.is_library);
    const open = unfinished.find((s) => s.workout_day === day) || sessions.find((s) => s.workout_day === day && !s.finished) || null;
    const ready = open ? readiness(open.sleep, open.energy, open.soreness) : null;
    let swaps = [];
    if (open) {
      try { swaps = await db(`session_swaps?user_id=eq.${uid}&session_id=eq.${open.id}&select=planned_exercise_id,replacement_exercise_id`); }
      catch (e) { const msg = migrationError(e); if (!msg) throw e; }
    }
    const suggestions = exercises.map((ex) => {
      const sw = swaps.find((s) => s.planned_exercise_id === ex.id);
      const repl = sw ? all.find((e) => e.id === sw.replacement_exercise_id) : null;
      return buildSlotSuggestion(ex, historyForExercise(hist, all, ex.name).slice(0, 3), { strengthBench }, open ? { level: ready.level, deload: open.deload } : null, repl || null, repl ? historyForExercise(hist, all, repl.name).slice(0, 3) : []);
    });
    const logged = open ? sets.filter((s) => s.session_id === open.id).map(({ id, exercise_id, set_number, side, set_kind, load, reps, rir, seconds, pain, assist_load, logged_at }) => ({ id, exercise_id, set_number, side, set_kind, load, reps, rir, seconds, pain, assist_load, logged_at })) : [];
    return json(res, 200, { user: { id: uid, email: user.email }, profile, last_bodyweight: lastBw, dashboard, deload, prehab: PREHAB[day] || null, open_session: open, readiness: ready, exercises, suggestions, logged });
  } catch (e) {
    return json(res, e.status || 500, { error: e.message });
  }
}

async function loadV3(uid, all, sets, profile, bodyLb, sessions, today) {
  const names = Object.fromEntries(all.map((ex) => [ex.id, ex.name]));
  const benchSets = sets.map((set) => ({
    id: set.id, name: names[set.exercise_id], load: set.load, reps: set.reps,
    completed: set.completed, set_kind: set.set_kind, session_date: set.sessions?.session_date,
  }));
  let cardio = [];
  let migrationReady = true;
  try {
    cardio = await db(`cardio_logs?user_id=eq.${uid}&select=id,log_date,sport,distance_yd,distance_mi,duration_sec,avg_power,avg_hr,rpe,blocks&order=log_date.desc,id.desc&limit=500`) || [];
  } catch (e) {
    if (!schemaMissing(e)) throw e;
    migrationReady = false;
  }
  let recentSplits = [];
  try {
    const done = await db(`sessions?user_id=eq.${uid}&split_key=not.is.null&finished=eq.true&select=split_key,session_date&order=session_date.desc&limit=12`);
    recentSplits = (done || []).map((row) => row.split_key);
  } catch (e) {
    if (!schemaMissing(e)) throw e;
    migrationReady = false;
  }
  const v3 = assembleV3({ profile, benchSets, cardioLogs: cardio, today: calendarDate(today), bodyLb, recentSplits, sessions });
  v3.migration_ready = migrationReady;
  return v3;
}

function ringsFrom(query) {
  const rings = {};
  for (const key of ["arms", "trunk", "legs"]) {
    const n = Number(query?.[key]);
    if (Number.isFinite(n)) rings[key] = { ready: true, pct: n };
  }
  return rings;
}
function mergeSessions(recent, unfinished) {
  const seen = new Set((recent || []).map((row) => Number(row.id)));
  const extra = (unfinished || []).filter((row) => !seen.has(Number(row.id)));
  return [...extra, ...(recent || [])];
}

async function cardioLogForSession(uid, sessionId) {
  if (!sessionId) return null;
  try {
    return (await db(`cardio_logs?user_id=eq.${uid}&session_id=eq.${Number(sessionId)}&select=id,log_date,sport,distance_yd,distance_mi,duration_sec,avg_power,avg_hr,rpe,notes,blocks,planned_key&order=id.desc&limit=1`))?.[0] || null;
  } catch (e) {
    if (!schemaMissing(e) && !v3MigrationMessage(e)) throw e;
    return null;
  }
}

async function v3Session({ uid, all, sets, hist, sessions, strengthBench, split, sport, on, key, v3, profile, query }) {
  const located = dayOn(v3.plan, on);
  const phase = located?.week?.phase || (v3.phase === "ironman" ? "base" : "base");
  if (split) {
    const weekIndex = Math.max(0, (located?.week?.week || 1) - 1);
    const adapted = adaptSplit(split, { weekIndex, rings: ringsFrom(query) });
    const slots = matchSplit(all, adapted);
    const exercises = slots.map(({ blueprint, exercise }) => ({
      ...(exercise || {}),
      id: exercise?.id ?? null,
      name: blueprint.name,
      kind: exercise?.kind || blueprint.kind,
      unilateral: !!blueprint.unilateral,
      sets: blueprint.sets,
      rep_low: blueprint.rep_low,
      rep_high: blueprint.rep_high,
      increment: exercise?.increment ?? blueprint.increment ?? 5,
      start_load: blueprint.start_load,
      heavy_offset: exercise?.heavy_offset ?? blueprint.heavy_offset,
      note: blueprint.note,
      scheme: blueprint.scheme,
      technique: blueprint.technique,
      is_library: exercise ? exercise.is_library : true,
    }));
    const suggestions = slots.map(({ blueprint, exercise }, index) => {
      const ex = { ...exercises[index], id: exercise?.id ?? null };
      const prior = historyForExercise(hist, all, blueprint.name).slice(0, 3);
      const sg = progressStrength(ex, prior, { phase, strengthBench });
      sg.planned_exercise_id = exercise?.id || null;
      sg.name = blueprint.name;
      const book = playbookSwap(blueprint.name);
      const generic = substitutionOptions(blueprint.name);
      const seen = new Set([blueprint.name.toLowerCase()]);
      const options = [];
      for (const option of [...book.options, ...generic.options]) {
        const id = String(option.name || "").toLowerCase();
        if (seen.has(id)) continue;
        seen.add(id);
        options.push(option);
        if (options.length === 3) break;
      }
      sg.options = options;
      sg.swap_note = book.options.length ? "On the road, or the same pattern." : generic.note;
      return sg;
    });
    const open = sessions.find((s) => !s.finished && (s.split_key === split.key || s.workout_day === split.day)) || null;
    const ready = open ? readiness(open.sleep, open.energy, open.soreness) : null;
    const logged = open ? sets.filter((s) => s.session_id === open.id).map(({ id, exercise_id, set_number, side, set_kind, load, reps, rir, seconds, pain, assist_load }) => ({ id, exercise_id, set_number, side, set_kind, load, reps, rir, seconds, pain, assist_load })) : [];
    const joints = adapted.key.startsWith("legs") ? ["hip"] : ["shoulder"];
    return {
      mode: "lift",
      split: { key: adapted.key, label: adapted.label, title: adapted.title, lag: adapted.lag },
      finisher: adapted.finisher,
      phase,
      prehab: { title: "WARM-UP", joints, items: adapted.warm },
      open_session: open, readiness: ready, exercises, suggestions, logged, v3: { phase: v3.phase, source: v3.source, active: v3.active },
    };
  }
  const cardioKey = key || located?.day?.cardio_key || (sport === "brick" ? "brick_easy" : `${sport}_easy`);
  const prescription = cardioPrescription(cardioKey, {
    phase: located?.week?.phase || "base",
    weekInPhase: located?.week?.week_in_phase,
    weeksInPhase: located?.week?.weeks_in_phase,
    ftp: profile?.ftp_watts,
    date: on,
  });
  const open = sessions.find((s) => !s.finished && s.modality === "cardio" && s.sport === (prescription?.sport || sport)) || null;
  const cardio = open ? await cardioLogForSession(uid, open.id) : null;
  return { mode: "cardio", sport: prescription?.sport || sport, prescription, open_session: open, cardio, phase, v3: { phase: v3.phase, source: v3.source, active: v3.active } };
}

async function volumeWeeks(uid, today) {
  const since = addDays(mondayOf(today), -56);
  let cardio = [];
  try {
    cardio = await db(`cardio_logs?user_id=eq.${uid}&log_date=gte.${since}&select=log_date,sport,distance_yd,distance_mi,duration_sec,blocks&order=log_date.desc`) || [];
  } catch (e) {
    if (!schemaMissing(e) && !v3MigrationMessage(e)) throw e;
  }
  let lifts = [];
  try {
    const rows = await db(`sets?user_id=eq.${uid}&select=load,reps,completed,session_id,sessions(session_date)&order=logged_at.desc&limit=2000`) || [];
    lifts = rows.map((row) => ({ ...row, session_date: row.sessions?.session_date || null })).filter((row) => row.session_date && row.session_date >= since);
  } catch (e) {
    if (!schemaMissing(e)) throw e;
  }
  return recentWeeks(cardio, lifts, today, 8);
}

async function loggedSetsSince(uid, since) {
  const rows = [];
  for (let from = 0; from < 20000; from += 1000) {
    const batch = await db(`sets?user_id=eq.${uid}&logged_at=gte.${since}&select=logged_at&order=logged_at.asc`, { range: `${from}-${from + 999}` });
    if (!batch?.length) break;
    rows.push(...batch);
    if (batch.length < 1000) break;
  }
  return rows;
}

async function ensureSeanWeight(uid, email, profile, today) {
  const patch = profilePatchForSean(email, profile);
  let next = profile || null;
  if (patch) {
    try {
      await db("profiles?on_conflict=user_id", { method: "POST", body: { user_id: uid, ...patch }, prefer: "resolution=merge-duplicates,return=minimal" });
      next = { ...(profile || {}), user_id: uid, ...patch };
    } catch (e) { if (!schemaMissing(e)) throw e; }
  }
  if (!shouldSeedWeighIn(email, 0)) return next;
  try {
    const existing = await db(`weigh_ins?user_id=eq.${uid}&select=id&limit=1`);
    if (!existing.length) {
      const defaults = seanWeightDefaults(email);
      await db("weigh_ins?on_conflict=user_id,log_date", { method: "POST", body: { user_id: uid, log_date: calendarDate(today), pounds: defaults.pounds }, prefer: "resolution=merge-duplicates,return=minimal" });
    }
  } catch (e) { if (!schemaMissing(e)) throw e; }
  return next;
}

async function optionalFood(path) {
  try { return await db(path); }
  catch (e) { if (schemaMissing(e) || migrationError(e)) return null; throw e; }
}
