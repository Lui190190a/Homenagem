const { createHash, createHmac, timingSafeEqual } = require("node:crypto");
const { supabaseRequest } = require("./supabase");

const COOKIE_NAME = "site_editor_session";
const SESSION_SECONDS = 60 * 60 * 12;

function secureEqual(left, right) {
  const a = Buffer.from(String(left || ""));
  const b = Buffer.from(String(right || ""));
  return a.length === b.length && timingSafeEqual(a, b);
}

function configurationReady() {
  return Boolean(process.env.STICKER_EDITOR_PASSWORD && process.env.STICKER_EDITOR_SESSION_SECRET);
}

function passwordMatches(candidate) {
  return configurationReady()
    && typeof candidate === "string"
    && candidate.length <= 256
    && secureEqual(candidate, process.env.STICKER_EDITOR_PASSWORD);
}

function signature(expiresAt) {
  return createHmac("sha256", process.env.STICKER_EDITOR_SESSION_SECRET)
    .update(String(expiresAt))
    .digest("base64url");
}

function createSession() {
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  return { token: expiresAt + "." + signature(expiresAt), maxAge: SESSION_SECONDS };
}

function readCookie(request) {
  const raw = request.headers.cookie || "";
  const entry = raw.split(";").map((part) => part.trim()).find((part) => part.startsWith(COOKIE_NAME + "="));
  return entry ? decodeURIComponent(entry.slice(COOKIE_NAME.length + 1)) : "";
}

function hasValidSignature(request) {
  if (!configurationReady()) return false;
  const pieces = readCookie(request).split(".");
  if (pieces.length !== 2 || !/^\d+$/.test(pieces[0])) return false;
  const expiresAt = Number(pieces[0]);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= Math.floor(Date.now() / 1000)) return false;
  return secureEqual(pieces[1], signature(expiresAt));
}

const tokenHash = (token) => createHash("sha256").update(token).digest("hex");

/** Assinatura válida e sessão não encerrada pelo "Sair". Na dúvida (erro no banco), nega. */
async function hasEditorSession(request) {
  if (!hasValidSignature(request)) return false;
  try {
    const rows = await supabaseRequest("site_editor_revoked_sessions?select=token_hash&token_hash=eq." + tokenHash(readCookie(request)) + "&limit=1");
    return Array.isArray(rows) && rows.length === 0;
  } catch (error) {
    console.error("editor session check failed:", error);
    return false;
  }
}

/** Encerra de verdade a sessão deste cookie (o token assinado não pode mais ser usado). */
async function revokeSession(request) {
  if (!hasValidSignature(request)) return;
  const token = readCookie(request);
  const expiresAt = new Date(Number(token.split(".")[0]) * 1000).toISOString();
  try {
    await supabaseRequest("site_editor_revoked_sessions", {
      method: "POST",
      headers: { Prefer: "return=minimal,resolution=ignore-duplicates" },
      body: JSON.stringify({ token_hash: tokenHash(token), expires_at: expiresAt })
    }).catch(() => null);
    await supabaseRequest("site_editor_revoked_sessions?expires_at=lt." + encodeURIComponent(new Date().toISOString()), {
      method: "DELETE", headers: { Prefer: "return=representation" }
    });
  } catch (error) { console.error("editor session revoke failed:", error); }
}

function setSessionCookie(response, token, maxAge) {
  response.setHeader("Set-Cookie", COOKIE_NAME + "=" + encodeURIComponent(token)
    + "; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=" + maxAge);
}

function clearSessionCookie(response) {
  response.setHeader("Set-Cookie", COOKIE_NAME + "=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0");
}

module.exports = {
  configurationReady,
  passwordMatches,
  createSession,
  hasEditorSession,
  revokeSession,
  setSessionCookie,
  clearSessionCookie
};