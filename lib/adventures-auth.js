import {
  SESSION_DAYS, cookieHeader, envPasswordFor, hashPassword, hashToken,
  json, memberByName, migrationMessage, newSessionToken, passwordProblem,
  publicMember, readBody, readSessionToken, verifyPassword, wantsSecureCookie,
} from "./adventures.js";
import { store } from "./adventures-store.js";

export async function requireMember(req) {
  const token = readSessionToken(req);
  if (!token) throw Object.assign(new Error("Sign in first."), { status: 401 });
  const session = await store.sessionByHash(hashToken(token));
  if (!session) throw Object.assign(new Error("Session expired. Sign in again."), { status: 401 });
  const member = await store.memberById(session.member_id);
  if (!member) throw Object.assign(new Error("Sign in first."), { status: 401 });
  return { member, token };
}

export async function maybeBootstrapHash(member, password) {
  if (member.password_hash) return member;
  const fromEnv = envPasswordFor(member.slug);
  if (!fromEnv) return member;
  if (fromEnv !== password) return member;
  const password_hash = await hashPassword(fromEnv);
  return store.setPassword(member.id, password_hash);
}

export async function loginWithPassword(name, password) {
  const known = memberByName(name);
  if (!known) throw Object.assign(new Error("Name or password is wrong."), { status: 401 });
  let member = await store.memberBySlug(known.slug);
  if (!member) throw Object.assign(new Error("Family logins are not set up yet. Run the adventures migration."), { status: 503 });
  member = await maybeBootstrapHash(member, password);
  if (!member.password_hash) {
    throw Object.assign(new Error("This password has not been set yet. Ask Sean or Tiffany."), { status: 403 });
  }
  const ok = await verifyPassword(password, member.password_hash);
  if (!ok) throw Object.assign(new Error("Name or password is wrong."), { status: 401 });
  const token = newSessionToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  await store.createSession(member.id, hashToken(token), expires);
  return { token, member };
}

export async function setMemberPassword(actor, slug, password) {
  const problem = passwordProblem(password);
  if (problem) throw Object.assign(new Error(problem), { status: 400 });
  const target = await store.memberBySlug(slug);
  if (!target) throw Object.assign(new Error("Unknown family member."), { status: 404 });
  if (actor.role !== "admin" && Number(actor.id) !== Number(target.id)) {
    throw Object.assign(new Error("Only Sean or Tiffany can change someone else's password."), { status: 403 });
  }
  const password_hash = await hashPassword(password);
  return store.setPassword(target.id, password_hash);
}

export async function bootstrapPasswords({ secret, passwords }) {
  const expected = process.env.ADVENTURES_BOOTSTRAP_SECRET;
  if (!expected) throw Object.assign(new Error("Bootstrap is not enabled."), { status: 403 });
  if (!secret || secret !== expected) throw Object.assign(new Error("Bootstrap secret is wrong."), { status: 403 });
  const members = await store.members();
  const unset = members.filter((m) => !m.password_hash);
  if (!unset.length) throw Object.assign(new Error("Passwords are already set. Sign in as Sean or Tiffany to change them."), { status: 403 });
  const updated = [];
  for (const member of members) {
    const password = passwords?.[member.slug] || passwords?.[member.display_name];
    if (!password) continue;
    const problem = passwordProblem(password);
    if (problem) throw Object.assign(new Error(`${member.display_name}: ${problem}`), { status: 400 });
    updated.push(publicMember(await store.setPassword(member.id, await hashPassword(password))));
  }
  if (!updated.length) throw Object.assign(new Error("Set at least one password."), { status: 400 });
  return updated;
}

export function sendSession(req, res, token, member) {
  res.setHeader("Set-Cookie", cookieHeader(token, { secure: wantsSecureCookie(req) }));
  return json(res, 200, { ok: true, token, member: publicMember(member) });
}

export function clearSession(req, res) {
  res.setHeader("Set-Cookie", cookieHeader("", { clear: true, secure: wantsSecureCookie(req) }));
}

export async function handleAuth(req, res) {
  try {
    if (req.method === "GET") {
      try {
        const { member } = await requireMember(req);
        const members = (await store.members()).map(publicMember);
        const needs_setup = members.some((m) => !m.has_password);
        return json(res, 200, { member: publicMember(member), members, needs_setup });
      } catch (err) {
        if (err.status === 401) {
          let needs_setup = true;
          try {
            const members = await store.members();
            needs_setup = members.some((m) => !m.password_hash);
          } catch { needs_setup = true; }
          return json(res, 401, { error: "Sign in first.", needs_setup, bootstrap: !!process.env.ADVENTURES_BOOTSTRAP_SECRET });
        }
        throw err;
      }
    }
    if (req.method !== "POST") return json(res, 405, { error: "GET or POST only" });
    const body = readBody(req);
    const action = body.action || "login";

    if (action === "login") {
      const { token, member } = await loginWithPassword(body.name, body.password);
      return sendSession(req, res, token, member);
    }
    if (action === "logout") {
      const token = readSessionToken(req);
      if (token) await store.deleteSession(hashToken(token));
      clearSession(req, res);
      return json(res, 200, { ok: true });
    }
    if (action === "bootstrap") {
      const updated = await bootstrapPasswords(body);
      return json(res, 200, { ok: true, members: updated });
    }
    if (action === "set-password") {
      const { member } = await requireMember(req);
      const slug = String(body.slug || member.slug).toLowerCase();
      const saved = await setMemberPassword(member, slug, body.password);
      return json(res, 200, { ok: true, member: publicMember(saved) });
    }
    return json(res, 400, { error: "Unknown action." });
  } catch (err) {
    return json(res, err.status || 500, { error: migrationMessage(err) });
  }
}
