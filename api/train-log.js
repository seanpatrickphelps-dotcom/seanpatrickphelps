// POST /api/train-log  (Authorization: Bearer <access_token>)
//   { action:"start",  day, bodyweight, sleep, energy, soreness, deload }        -> { session_id, readiness }
//   { action:"set",    session_id, exercise_id, set_number, side, set_kind, load, reps, rir, seconds, pain, assist_load, completed } -> { ok }
//   { action:"prehab", session_id, prehab_done, pain_before, pain_after }        -> { ok }
//   { action:"finish", session_id }                                              -> { readout, next }
//   { action:"reopen", session_id }                                              -> { ok, session }
//   { action:"goal",   exercise_id, start_load, start_reps, increment, goal_load, goal_reps, goal_date } -> { ok }
//   { action:"profile", display_name, goal_date, goal_bodyweight, start_bodyweight, target_calories, target_protein, target_carbs, target_fat } -> { ok }
//   { action:"swap",   session_id, planned_exercise_id, replacement_name|null }  -> { suggestion }
//   { action:"nutrition", date, calories, protein, carbs, fat }                  -> { nutrition }
import { json, db, requireUser, ensureSeeded, suggest, historyByExercise, readiness, sessionStats, buildSlotSuggestion, substitutionOptions, normalizeName, replacementKind, cleanMacro, migrationError, saveSetRow, editSetPatch, setGroupQuery, renumberPlan, publicSet, calendarDate, isCalendarDate, reopenSessionPatch, blockingOpenSession } from "../lib/train.js";
import { benchUnlockFromSet, cleanCardio, cleanF3, mergeCardioEdit, F3_DAY, splitByKey, workoutDayFor, matchSplit, v3MigrationMessage, adaptSplit, playbookSwap, namesForSplit, progressStrength, historyForExercise } from "../lib/train-v3.js";
import { PERSONA, VOICE } from "../lib/coach-kb.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return json(res, 405, { error: "POST only" });
  try {
    const user = await requireUser(req);
    await ensureSeeded(user.id);
    const b = req.body || {};
    const uid = user.id;

    if (b.action === "start" && (b.split || b.sport)) return await startV3(res, uid, b);

    if (b.action === "phase") return await savePhase(res, uid, b);
    if (b.action === "goal703") return await saveGoal703(res, uid, b);
    if (b.action === "edit-cardio") return await editCardio(res, uid, b);
    if (b.action === "cardio") return await saveCardio(res, uid, b);
    if (b.action === "f3") return await saveF3(res, uid, b);

    if (b.action === "start") {
      const patch = { bodyweight: num(b.bodyweight), sleep: num(b.sleep), energy: num(b.energy), soreness: num(b.soreness), deload: !!b.deload };
      patch.readiness = readiness(patch.sleep, patch.energy, patch.soreness).level;
      const open = await db(`sessions?user_id=eq.${uid}&workout_day=eq.${Number(b.day)}&finished=eq.false&select=id&order=id.desc&limit=1`);
      let sid;
      if (open.length) { sid = open[0].id; await db(`sessions?id=eq.${sid}&user_id=eq.${uid}`, { method: "PATCH", body: patch, prefer: "return=minimal" }); }
      else { const row = await db("sessions", { method: "POST", body: { user_id: uid, workout_day: Number(b.day), session_date: calendarDate(b.session_date), ...patch } }); sid = row[0].id; }
      return json(res, 200, { session_id: sid, resumed: !!open.length, readiness: readiness(patch.sleep, patch.energy, patch.soreness) });
    }

    if (b.action === "set") {
      if (!(await own(uid, b.session_id))) return json(res, 403, { error: "Not your session." });
      const row = {
        user_id: uid, session_id: Number(b.session_id), exercise_id: Number(b.exercise_id), set_number: Number(b.set_number),
        side: b.side || null, set_kind: b.set_kind || "work",
        load: num(b.load), reps: num(b.reps), rir: num(b.rir), seconds: num(b.seconds), pain: num(b.pain) ?? 0, pain_flag: (num(b.pain) ?? 0) >= 3,
        assist_load: num(b.assist_load), completed: b.completed !== false, logged_at: new Date().toISOString(),
      };
      // sets_unique_v2 rejects a second insert for the same slot. Update in place,
      // and if a concurrent Complete set already inserted, patch that row.
      const saved = await saveSetRow(db, row);
      const bench_unlocked = await benchJustUnlocked(uid, { ...row, ...(saved || {}) });
      return json(res, 200, { ok: true, id: saved?.id || null, logged_at: saved?.logged_at || row.logged_at, set_number: saved?.set_number || row.set_number, bench_unlocked });
    }

    if (b.action === "edit-set") {
      const id = Number(b.id);
      if (!Number.isInteger(id) || id <= 0) return json(res, 400, { error: "Missing set." });
      const target = (await db(`sets?id=eq.${id}&user_id=eq.${uid}&select=*`))[0];
      if (!target) return json(res, 404, { error: "That set is not on your log." });
      const sess = (await db(`sessions?id=eq.${target.session_id}&user_id=eq.${uid}&select=id,finished`))[0];
      if (!sess) return json(res, 403, { error: "Not your session." });
      if (sess.finished) return json(res, 400, { error: "This session is already finished." });
      const edited = editSetPatch(b);
      if (edited.error) return json(res, 400, { error: edited.error });
      if (!Object.keys(edited.patch).length) return json(res, 400, { error: "Nothing to change." });
      const reps = edited.patch.reps !== undefined ? edited.patch.reps : target.reps;
      const seconds = edited.patch.seconds !== undefined ? edited.patch.seconds : target.seconds;
      if (reps == null && seconds == null) return json(res, 400, { error: "Add reps first." });
      const saved = await db(`sets?id=eq.${id}&user_id=eq.${uid}`, { method: "PATCH", body: edited.patch, prefer: "return=representation" });
      const row = saved?.[0];
      if (!row) return json(res, 404, { error: "That set is not on your log." });
      const bench_unlocked = await benchJustUnlocked(uid, row);
      return json(res, 200, { ok: true, set: publicSet(row), bench_unlocked });
    }

    if (b.action === "delete-set") {
      const id = Number(b.id);
      if (!Number.isInteger(id) || id <= 0) return json(res, 400, { error: "Missing set." });
      const target = (await db(`sets?id=eq.${id}&user_id=eq.${uid}&select=*`))[0];
      if (!target) return json(res, 404, { error: "That set is not on your log." });
      const sess = (await db(`sessions?id=eq.${target.session_id}&user_id=eq.${uid}&select=id,finished`))[0];
      if (!sess) return json(res, 403, { error: "Not your session." });
      const group = await db(setGroupQuery({ ...target, user_id: uid })) || [];
      await db(`sets?id=eq.${id}&user_id=eq.${uid}`, { method: "DELETE", prefer: "return=minimal" });
      const plan = renumberPlan(group.filter((row) => row.id !== id));
      for (const step of plan.park) {
        await db(`sets?id=eq.${step.id}&user_id=eq.${uid}`, { method: "PATCH", body: { set_number: step.set_number }, prefer: "return=minimal" });
      }
      for (const step of plan.write) {
        await db(`sets?id=eq.${step.id}&user_id=eq.${uid}`, { method: "PATCH", body: { set_number: step.set_number }, prefer: "return=minimal" });
      }
      return json(res, 200, {
        ok: true,
        deleted_id: id,
        exercise_id: target.exercise_id,
        session_id: target.session_id,
        side: target.side || null,
        set_kind: target.set_kind || "work",
        sets: plan.sets.map(publicSet),
      });
    }

    if (b.action === "delete-exercise") {
      const sid = Number(b.session_id);
      const eid = Number(b.exercise_id);
      if (!Number.isInteger(sid) || sid <= 0 || !Number.isInteger(eid) || eid <= 0) return json(res, 400, { error: "Missing exercise." });
      if (!(await own(uid, sid))) return json(res, 403, { error: "Not your session." });
      await db(`sets?user_id=eq.${uid}&session_id=eq.${sid}&exercise_id=eq.${eid}`, { method: "DELETE", prefer: "return=minimal" });
      return json(res, 200, { ok: true, session_id: sid, exercise_id: eid });
    }

    if (b.action === "prehab") {
      if (!(await own(uid, b.session_id))) return json(res, 403, { error: "Not your session." });
      const patch = {};
      if (b.prehab_done !== undefined) patch.prehab_done = !!b.prehab_done;
      if (b.pain_before !== undefined) patch.pain_before = b.pain_before;
      if (b.pain_after !== undefined) patch.pain_after = b.pain_after;
      await db(`sessions?id=eq.${Number(b.session_id)}`, { method: "PATCH", body: patch, prefer: "return=minimal" });
      return json(res, 200, { ok: true });
    }

    if (b.action === "reopen") {
      const sid = Number(b.session_id);
      if (!Number.isInteger(sid) || sid <= 0) return json(res, 400, { error: "Missing session." });
      const sess = (await db(`sessions?id=eq.${sid}&user_id=eq.${uid}&select=*`))[0];
      if (!sess) return json(res, 403, { error: "Not your session." });
      if (sess.modality === "f3" || sess.sport === "f3") return json(res, 400, { error: "F3 sessions stay logged." });
      if (!sess.finished) return json(res, 200, { ok: true, session: sess, already_open: true });
      const open = await db(`sessions?user_id=eq.${uid}&finished=eq.false&select=id,workout_day,split_key,modality,sport,finished&order=id.desc`) || [];
      if (blockingOpenSession(open, sid)) return json(res, 409, { error: "Finish the open workout first." });
      await db(`sessions?id=eq.${sid}&user_id=eq.${uid}`, { method: "PATCH", body: reopenSessionPatch(), prefer: "return=minimal" });
      return json(res, 200, { ok: true, session: { ...sess, ...reopenSessionPatch() } });
    }

    if (b.action === "finish") {
      const sid = Number(b.session_id);
      const sess = (await db(`sessions?id=eq.${sid}&user_id=eq.${uid}&select=*`))[0];
      if (!sess) return json(res, 403, { error: "Not your session." });
      await db(`sessions?id=eq.${sid}`, { method: "PATCH", body: { finished: true }, prefer: "return=minimal" });
      const all = await db(`exercises?user_id=eq.${uid}&select=*&order=workout_day,sort_order`);
      const split = sess.split_key ? splitByKey(sess.split_key) : null;
      const wanted = split ? new Set(split.exercises.map((ex) => normalizeName(ex.name))) : null;
      const exercises = wanted
        ? matchSplit(all, split).map((slot) => slot.exercise).filter(Boolean)
        : all.filter((e) => e.workout_day === sess.workout_day && !e.is_library);
      const sets = await db(`sets?user_id=eq.${uid}&select=*,sessions(session_date,finished,split_key)&order=logged_at.desc&limit=1500`);
      const hist = historyByExercise(sets.filter((s) => s.sessions?.finished));
      const strengthBench = hist[all.find((e) => e.name === "Barbell Bench Press" && !e.is_library)?.id] || [];
      const next = exercises.map((ex) => {
        const rows = historyForExercise(hist, all, ex.name).slice(0, 3);
        return sess.split_key ? progressStrength(ex, rows, { strengthBench }) : suggest(ex, rows, { strengthBench });
      });
      let swaps = [];
      try { swaps = await db(`session_swaps?user_id=eq.${uid}&session_id=eq.${sid}&select=planned_exercise_id,replacement_exercise_id`); }
      catch (e) { const msg = migrationError(e); if (!msg) throw e; }
      const byId = Object.fromEntries(all.map((e) => [e.id, e]));
      const todays = exercises.map((ex) => {
        const sw = swaps.find((s) => s.planned_exercise_id === ex.id);
        const performed = sw && byId[sw.replacement_exercise_id] ? byId[sw.replacement_exercise_id] : ex;
        return {
          ex, performed,
          st: sessionStats(performed, sets.filter((s) => s.session_id === sid && s.exercise_id === performed.id)),
          own: performed.id === ex.id ? null : sessionStats(ex, sets.filter((s) => s.session_id === sid && s.exercise_id === ex.id)),
        };
      });
      const readout = await coachReadout(sess, todays.filter((t) => (t.st && t.st.sets) || (t.own && t.own.sets)), next);
      await db(`sessions?id=eq.${sid}`, { method: "PATCH", body: { readout }, prefer: "return=minimal" });
      return json(res, 200, { readout, next });
    }

    if (b.action === "goal") {
      const patch = {};
      for (const k of ["start_load", "start_reps", "increment", "goal_load", "goal_reps", "goal_date", "start_date"]) if (b[k] !== undefined) patch[k] = b[k] === "" ? null : b[k];
      await db(`exercises?id=eq.${Number(b.exercise_id)}&user_id=eq.${uid}`, { method: "PATCH", body: patch, prefer: "return=minimal" });
      return json(res, 200, { ok: true });
    }

    if (b.action === "profile") {
      const targetKeys = ["target_calories", "target_protein", "target_carbs", "target_fat", "target_hydration_oz"];
      let targets = null;
      if (targetKeys.some((k) => b[k] !== undefined)) {
        targets = {};
        for (const k of targetKeys) if (b[k] !== undefined) targets[k] = cleanMacro(b[k]);
      }
      const patch = { user_id: uid };
      for (const k of ["display_name", "goal_date", "goal_bodyweight", "start_bodyweight"]) if (b[k] !== undefined) patch[k] = b[k] === "" ? null : b[k];
      await db("profiles?on_conflict=user_id", { method: "POST", body: patch, prefer: "resolution=merge-duplicates,return=minimal" });
      if (targets) {
        try {
          await db("profiles?on_conflict=user_id", { method: "POST", body: { user_id: uid, ...targets }, prefer: "resolution=merge-duplicates,return=minimal" });
        } catch (e) {
          const msg = migrationError(e);
          const anyValue = Object.values(targets).some((v) => v != null);
          if (msg && !anyValue) return json(res, 200, { ok: true });
          if (msg) return json(res, 400, { error: "Body goals saved. " + msg });
          throw e;
        }
      }
      return json(res, 200, { ok: true });
    }

    if (b.action === "nutrition") {
      const date = String(b.date || "");
      if (!isCalendarDate(date)) return json(res, 400, { error: "Date must be YYYY-MM-DD." });
      const row = { user_id: uid, log_date: date, calories: cleanMacro(b.calories), protein: cleanMacro(b.protein), carbs: cleanMacro(b.carbs), fat: cleanMacro(b.fat), updated_at: new Date().toISOString() };
      try {
        if ([row.calories, row.protein, row.carbs, row.fat].every((v) => v == null)) {
          await db(`nutrition_logs?user_id=eq.${uid}&log_date=eq.${date}`, { method: "DELETE", prefer: "return=minimal" });
          return json(res, 200, { ok: true, nutrition: null });
        }
        const saved = await db("nutrition_logs?on_conflict=user_id,log_date", { method: "POST", body: row, prefer: "resolution=merge-duplicates,return=representation" });
        const n = saved?.[0] || row;
        return json(res, 200, { ok: true, nutrition: { log_date: n.log_date, calories: n.calories, protein: n.protein, carbs: n.carbs, fat: n.fat } });
      } catch (e) {
        const msg = migrationError(e);
        if (msg) return json(res, 400, { error: msg });
        throw e;
      }
    }

    if (b.action === "swap") {
      const sid = Number(b.session_id);
      const pid = Number(b.planned_exercise_id);
      const sess = (await db(`sessions?id=eq.${sid}&user_id=eq.${uid}&select=*`))[0];
      if (!sess) return json(res, 403, { error: "Not your session." });
      if (sess.finished) return json(res, 400, { error: "This session is already finished." });
      const planned = (await db(`exercises?id=eq.${pid}&user_id=eq.${uid}&select=*`))[0];
      const onSplit = sess.split_key ? namesForSplit(sess.split_key) : null;
      const onThisSplit = onSplit && onSplit.has(normalizeName(planned?.name));
      if (!planned || (onSplit ? !onThisSplit : planned.is_library || Number(planned.workout_day) !== Number(sess.workout_day))) return json(res, 400, { error: "That exercise is not on this session." });
      const undo = b.replacement_name == null || String(b.replacement_name).trim() === "";
      try {
        if (undo) {
          await db(`session_swaps?user_id=eq.${uid}&session_id=eq.${sid}&planned_exercise_id=eq.${pid}`, { method: "DELETE", prefer: "return=minimal" });
          const suggestion = await slotSuggestion(uid, sess, planned, null);
          return json(res, 200, { ok: true, suggestion });
        }
        const book = playbookSwap(planned.name);
        const generic = substitutionOptions(planned.name);
        const option = [...book.options, ...generic.options].find((o) => normalizeName(o.name) === normalizeName(b.replacement_name));
        if (!option) return json(res, 400, { error: generic.note || book.note || "That is not a substitute for this exercise." });
        const repl = await ensureReplacement(uid, planned, option);
        if (repl.id === planned.id) return json(res, 400, { error: "That is already the planned exercise." });
        const existing = await db(`session_swaps?user_id=eq.${uid}&session_id=eq.${sid}&planned_exercise_id=eq.${pid}&select=id`);
        if (existing.length) await db(`session_swaps?id=eq.${existing[0].id}&user_id=eq.${uid}`, { method: "PATCH", body: { replacement_exercise_id: repl.id }, prefer: "return=minimal" });
        else {
          try { await db("session_swaps", { method: "POST", body: { user_id: uid, session_id: sid, planned_exercise_id: pid, replacement_exercise_id: repl.id }, prefer: "return=minimal" }); }
          catch (e) {
            if (!/23505|duplicate key/i.test(String(e.message))) throw e;
            await db(`session_swaps?user_id=eq.${uid}&session_id=eq.${sid}&planned_exercise_id=eq.${pid}`, { method: "PATCH", body: { replacement_exercise_id: repl.id }, prefer: "return=minimal" });
          }
        }
        const suggestion = await slotSuggestion(uid, sess, planned, repl);
        return json(res, 200, { ok: true, suggestion });
      } catch (e) {
        const msg = migrationError(e);
        if (msg) return json(res, 400, { error: msg });
        throw e;
      }
    }

    return json(res, 400, { error: "Unknown action." });
  } catch (e) {
    return json(res, e.status || 500, { error: e.message });
  }
}

const num = (v) => (v === "" || v == null ? null : Number(v));
function ringsFrom(body) {
  const rings = {};
  for (const key of ["arms", "trunk", "legs"]) {
    const n = Number(body?.[key]);
    if (Number.isFinite(n)) rings[key] = { ready: true, pct: n };
  }
  return rings;
}
async function own(uid, sid) { return (await db(`sessions?id=eq.${Number(sid)}&user_id=eq.${uid}&select=id`)).length > 0; }

async function benchJustUnlocked(uid, row) {
  if (!benchUnlockFromSet({ ...row, name: "Barbell Bench Press" }) && !(Number(row.load) >= 225 && Number(row.reps) >= 1)) return false;
  const ex = (await db(`exercises?id=eq.${Number(row.exercise_id)}&user_id=eq.${uid}&select=name`))[0];
  if (!ex || !benchUnlockFromSet({ ...row, name: ex.name })) return false;
  const prior = await db(`sets?user_id=eq.${uid}&exercise_id=eq.${Number(row.exercise_id)}&load=gte.225&reps=gte.1&id=neq.${Number(row.id || 0)}&select=id,completed,set_kind&limit=20`);
  const earlier = (prior || []).some((set) => set.completed !== false && (set.set_kind || "work") !== "benchmark");
  return !earlier;
}

async function startV3(res, uid, b) {
  const split = b.split ? splitByKey(String(b.split)) : null;
  const sport = ["swim", "bike", "run", "brick"].includes(b.sport) ? b.sport : null;
  if (b.split && !split) return json(res, 400, { error: "That lift day is not on the plan." });
  if (!split && !sport) return json(res, 400, { error: "Pick a lift day or a sport." });
  const patch = { bodyweight: num(b.bodyweight), sleep: num(b.sleep), energy: num(b.energy), soreness: num(b.soreness), deload: !!b.deload };
  patch.readiness = readiness(patch.sleep, patch.energy, patch.soreness).level;
  const workoutDay = split ? split.day : workoutDayFor("cardio", sport);
  try {
    const filter = split
      ? `sessions?user_id=eq.${uid}&split_key=eq.${split.key}&finished=eq.false&select=id&order=id.desc&limit=1`
      : `sessions?user_id=eq.${uid}&sport=eq.${sport}&modality=eq.cardio&finished=eq.false&select=id&order=id.desc&limit=1`;
    const open = await db(filter);
    const body = { ...patch, modality: split ? "lift" : "cardio", sport: sport || null, split_key: split ? split.key : null };
    let sid;
    if (open.length) {
      sid = open[0].id;
      await db(`sessions?id=eq.${sid}&user_id=eq.${uid}`, { method: "PATCH", body, prefer: "return=minimal" });
    } else {
      const row = await db("sessions", { method: "POST", body: { user_id: uid, workout_day: workoutDay, session_date: calendarDate(b.session_date), ...body } });
      sid = row[0].id;
    }
    const adapted = split ? adaptSplit(split, { weekIndex: Math.max(0, Number(b.week) || 0), rings: ringsFrom(b) }) : null;
    const exercises = adapted ? await ensureSplitExercises(uid, adapted) : [];
    return json(res, 200, { session_id: sid, resumed: !!open.length, readiness: readiness(patch.sleep, patch.energy, patch.soreness), exercises });
  } catch (e) {
    const msg = v3MigrationMessage(e);
    if (msg) return json(res, 400, { error: msg });
    throw e;
  }
}

async function ensureSplitExercises(uid, split) {
  const all = await db(`exercises?user_id=eq.${uid}&select=*&order=workout_day,sort_order`);
  const matched = matchSplit(all, split);
  const out = [];
  for (let i = 0; i < matched.length; i++) {
    if (matched[i].exercise) { out.push(matched[i].exercise); continue; }
    const blueprint = matched[i].blueprint;
    const row = {
      user_id: uid, template_id: null, workout_day: null, sort_order: 800 + i, name: blueprint.name,
      rule: "70.3 strength", kind: blueprint.kind, unilateral: !!blueprint.unilateral, heavy_offset: blueprint.heavy_offset,
      subordinate_to: null, sets: blueprint.sets, rep_low: blueprint.rep_low, rep_high: blueprint.rep_high,
      start_load: blueprint.start_load, start_reps: blueprint.rep_low, increment: blueprint.increment ?? 5,
      goal_load: null, goal_reps: null, goal_date: null, is_library: true,
      note: "70.3 strength block. The five-day plan is unchanged.",
    };
    const created = (await db("exercises", { method: "POST", body: row }))[0];
    all.push(created);
    out.push(created);
  }
  return out;
}

async function savePhase(res, uid, b) {
  const override = b.override === "upper" || b.override === "ironman" ? b.override : null;
  const today = calendarDate(b.date);
  const switched = override === "ironman" ? today : null;
  try {
    await db("profiles?on_conflict=user_id", { method: "POST", body: { user_id: uid, phase_override: override, phase_switched_on: switched }, prefer: "resolution=merge-duplicates,return=minimal" });
    return json(res, 200, { ok: true, override, switched_on: switched });
  } catch (e) {
    const msg = v3MigrationMessage(e);
    if (msg) return json(res, 400, { error: msg });
    throw e;
  }
}

async function saveGoal703(res, uid, b) {
  const patch = { user_id: uid };
  if (b.goal_703_seconds !== undefined) {
    if (b.goal_703_seconds === "" || b.goal_703_seconds == null) patch.goal_703_seconds = null;
    else {
      const n = Math.round(Number(b.goal_703_seconds));
      if (!Number.isFinite(n) || n < 60 || n > 86400) return json(res, 400, { error: "Goal time looks off." });
      patch.goal_703_seconds = n;
    }
  }
  if (b.ftp_watts !== undefined) {
    if (b.ftp_watts === "" || b.ftp_watts == null) patch.ftp_watts = null;
    else {
      const n = Number(b.ftp_watts);
      if (!Number.isFinite(n) || n <= 0 || n > 600) return json(res, 400, { error: "FTP looks off." });
      patch.ftp_watts = n;
    }
  }
  try {
    await db("profiles?on_conflict=user_id", { method: "POST", body: patch, prefer: "resolution=merge-duplicates,return=minimal" });
    return json(res, 200, { ok: true, goal_703_seconds: patch.goal_703_seconds ?? null, ftp_watts: patch.ftp_watts ?? null });
  } catch (e) {
    const msg = v3MigrationMessage(e);
    if (msg) return json(res, 400, { error: msg });
    throw e;
  }
}

async function saveF3(res, uid, b) {
  const cleaned = cleanF3(b);
  if (cleaned.error) return json(res, 400, { error: cleaned.error });
  const value = cleaned.value;
  let sid = null;
  try {
    const row = await db("sessions", { method: "POST", body: { user_id: uid, workout_day: F3_DAY, modality: "f3", session_date: value.log_date, finished: false } });
    sid = row[0].id;
    const saved = await db("f3_logs", { method: "POST", body: { user_id: uid, session_id: sid, ...value, updated_at: new Date().toISOString() } });
    await db(`sessions?id=eq.${sid}&user_id=eq.${uid}`, { method: "PATCH", body: { finished: true }, prefer: "return=minimal" });
    return json(res, 200, { ok: true, session_id: sid, log: saved?.[0] || null });
  } catch (e) {
    if (sid) {
      try { await db(`sessions?id=eq.${sid}&user_id=eq.${uid}`, { method: "DELETE", prefer: "return=minimal" }); } catch (err) { /* the log did not land, so the empty session should not stay */ }
    }
    const msg = v3MigrationMessage(e);
    if (msg) return json(res, 400, { error: "F3 logging needs the latest database update. Existing workouts stay as they are." });
    throw e;
  }
}

async function editCardio(res, uid, b) {
  const id = Number(b.id);
  if (!Number.isInteger(id) || id <= 0) return json(res, 400, { error: "Missing cardio log." });
  let existing;
  try {
    existing = (await db(`cardio_logs?id=eq.${id}&user_id=eq.${uid}&select=*`))[0];
  } catch (e) {
    const msg = v3MigrationMessage(e);
    if (msg) return json(res, 400, { error: msg });
    throw e;
  }
  if (!existing) return json(res, 404, { error: "That cardio log is not yours." });
  const merged = mergeCardioEdit(existing, b);
  if (merged.error) return json(res, 400, { error: merged.error });
  const value = merged.value;
  const patch = {
    duration_sec: value.duration_sec,
    distance_mi: value.distance_mi,
    distance_yd: value.distance_yd,
    avg_power: value.avg_power,
    avg_hr: value.avg_hr,
    rpe: value.rpe,
    notes: value.notes,
    blocks: value.blocks,
    updated_at: new Date().toISOString(),
  };
  try {
    const saved = await db(`cardio_logs?id=eq.${id}&user_id=eq.${uid}`, { method: "PATCH", body: patch, prefer: "return=representation" });
    return json(res, 200, { ok: true, log: saved?.[0] || null });
  } catch (e) {
    const msg = v3MigrationMessage(e);
    if (msg) return json(res, 400, { error: msg });
    throw e;
  }
}

async function saveCardio(res, uid, b) {
  const cleaned = cleanCardio(b);
  if (cleaned.error) return json(res, 400, { error: cleaned.error });
  const row = { user_id: uid, ...cleaned.value, updated_at: new Date().toISOString() };
  if (!row.log_date) row.log_date = calendarDate(b.log_date);
  if (row.session_id && !(await own(uid, row.session_id))) return json(res, 403, { error: "Not your session." });
  try {
    let saved;
    if (row.session_id) {
      const existing = await db(`cardio_logs?user_id=eq.${uid}&session_id=eq.${Number(row.session_id)}&select=id&order=id.desc&limit=1`);
      if (existing?.length) {
        saved = await db(`cardio_logs?id=eq.${existing[0].id}&user_id=eq.${uid}`, { method: "PATCH", body: row, prefer: "return=representation" });
      }
    }
    if (!saved) saved = await db("cardio_logs", { method: "POST", body: row });
    if (row.session_id) await db(`sessions?id=eq.${Number(row.session_id)}&user_id=eq.${uid}`, { method: "PATCH", body: { finished: true }, prefer: "return=minimal" });
    return json(res, 200, { ok: true, log: saved?.[0] || null });
  } catch (e) {
    const msg = v3MigrationMessage(e);
    if (msg) return json(res, 400, { error: msg });
    throw e;
  }
}

function setLine(ex, st) {
  if (st.top_single && !st.sets) {
    const warm = st.warmups ? ` ${st.warmups} warm-up sets are not counted.` : "";
    return `${ex.name}: top single ${st.top_single.load} x ${st.top_single.reps}${st.top_single.rir != null ? `, RIR ${st.top_single.rir}` : ""}, pain ${st.max_pain}.${warm}`;
  }
  return st.sets ? `${ex.name}: ${st.load ?? "bw"} x ${st.reps.join("/")}${st.avg_rir != null ? ", avg RIR " + Math.round(st.avg_rir * 10) / 10 : ""}, pain ${st.max_pain}${st.heavy ? `, heavy ${st.heavy.load} x ${st.heavy.reps}` : ""}${st.asymmetry != null ? `, L/R gap ${st.asymmetry}%` : ""}` : `${ex.name}: not logged`;
}

async function slotSuggestion(uid, sess, planned, replacement) {
  const all = await db(`exercises?user_id=eq.${uid}&select=*&order=workout_day,sort_order`);
  const sets = await db(`sets?user_id=eq.${uid}&select=*,sessions(session_date,finished)&order=logged_at.desc&limit=1500`);
  const hist = historyByExercise(sets.filter((s) => s.sessions?.finished));
  const strengthBench = hist[all.find((e) => e.name === "Barbell Bench Press" && !e.is_library)?.id] || [];
  const todayAdj = { level: readiness(sess.sleep, sess.energy, sess.soreness).level, deload: !!sess.deload };
  return buildSlotSuggestion(planned, historyForExercise(hist, all, planned.name).slice(0, 3), { strengthBench }, todayAdj, replacement, replacement ? historyForExercise(hist, all, replacement.name).slice(0, 3) : []);
}

async function ensureReplacement(uid, planned, option) {
  const all = await db(`exercises?user_id=eq.${uid}&select=*&order=workout_day,sort_order`);
  const want = normalizeName(option.name);
  const matches = all.filter((e) => normalizeName(e.name) === want);
  const existing = matches.find((e) => !e.is_library) || matches[0];
  if (existing) return existing;
  const row = {
    user_id: uid, template_id: null, workout_day: null, sort_order: 900, name: option.name,
    kind: replacementKind(option, planned), unilateral: !!option.unilateral, heavy_offset: null, subordinate_to: null,
    sets: planned.sets, rep_low: planned.rep_low, rep_high: planned.rep_high, start_load: null, start_reps: planned.rep_low,
    increment: planned.increment ?? 5, goal_load: null, goal_reps: null, goal_date: null, is_library: true,
    note: `Session substitute for ${planned.name}. Not part of the seeded plan.`,
  };
  if (planned.rule != null) row.rule = planned.rule;
  const created = await db("exercises", { method: "POST", body: row });
  return created[0];
}

async function coachReadout(sess, todays, next) {
  const lines = todays.map(({ ex, performed, st, own }) => {
    const line = setLine(performed || ex, st);
    if (!performed || performed.id === ex.id) return line;
    const also = own?.sets ? ` Also on ${ex.name}: ${setLine(ex, own).replace(ex.name + ": ", "")}` : "";
    return `${line} (in place of ${ex.name}, this session only.)${also}`;
  });
  const ready = readiness(sess.sleep, sess.energy, sess.soreness);
  const nextLines = next.map((n) => `${n.name}: ${n.load ?? "bodyweight"}${n.reps ? " x " + n.reps : ""}${n.seconds ? " for " + n.seconds + "s" : ""} (${n.status}: ${n.why})`);
  const fallback = `Session logged. Next: ${next.slice(0, 3).map((n) => `${n.name} ${n.load ?? ""}${n.reps ? " x " + n.reps : ""}`).join("; ")}.`;
  if (!process.env.ANTHROPIC_API_KEY) return fallback;
  const prompt = `${PERSONA}

${VOICE}

You are reading out one strength session from the Phase II training block. Us vs. the goal: you and the lifter against the number at the end of the block. Reward successful training, not heavier training.
Workout ${sess.workout_day}${sess.bodyweight ? `, bodyweight ${sess.bodyweight}` : ""}. Readiness ${ready.label}${ready.score ? ` (${ready.score}/15)` : ""}${sess.deload ? ", deload week" : ""}.
Pain before: ${JSON.stringify(sess.pain_before || {})}. Pain after: ${JSON.stringify(sess.pain_after || {})}.
Sets logged:
${lines.join("\n")}
Next session:
${nextLines.join("\n")}

Write three sentences, no more: what today earned, the one thing that decides next session, and one line of perspective. If any pain is 3 or higher, the second sentence is about protecting it, not pushing. If a left/right gap is over 10 percent, mention symmetry. Never call an estimated number a lift that actually happened.`;
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: process.env.COACH_MODEL || "claude-sonnet-5", max_tokens: 300, messages: [{ role: "user", content: prompt }] }),
    });
    const data = await r.json();
    const text = (data.content || []).filter((c) => c.type === "text").map((c) => c.text).join("").trim();
    return text || fallback;
  } catch { return fallback; }
}
