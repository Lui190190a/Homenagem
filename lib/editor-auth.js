const { createHmac, timingSafeEqual } = require("node:crypto");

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

function hasEditorSession(request) {
  if (!configurationReady()) return false;
  const pieces = readCookie(request).split(".");
  if (pieces.length !== 2 || !/^\d+$/.test(pieces[0])) return false;
  const expiresAt = Number(pieces[0]);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= Math.floor(Date.now() / 1000)) return false;
  return secureEqual(pieces[1], signature(expiresAt));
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
  setSessionCookie,
  clearSessionCookie
};