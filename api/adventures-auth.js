// GET  /api/adventures-auth            -> current member, or 401 with setup flags
// POST /api/adventures-auth            -> { action: login|logout|bootstrap|set-password }
import { handleAuth } from "../lib/adventures-auth.js";

export default async function handler(req, res) {
  return handleAuth(req, res);
}
