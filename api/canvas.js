const { createHash } = require("node:crypto");
const { supabaseRequest } = require("../lib/supabase");

const STROKE_FIELDS = "id,client_id,color,line_width,points,created_at";
const MAX_POINTS = 500;
const CLIENT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isValidPoints(points) {
  return Array.isArray(points)
    && points.length >= 1
    && points.length <= MAX_POINTS
    && points.every((point) => Array.isArray(point)
      && point.length === 2
      && Number.isFinite(point[0])
      && Number.isFinite(point[1])
      && point[0] >= 0 && point[0] <= 1
      && point[1] >= 0 && point[1] <= 1);
}

function getClientIp(request) {
  const forwardedFor = request.headers["x-forwarded-for"];
  const value = typeof forwardedFor === "string"
    ? forwardedFor.split(",").pop().trim()
    : request.headers["x-real-ip"];
  return typeof value === "string" ? value.trim() : "";
}

module.exports = async function handler(request, response) {
  response.setHeader("Cache-Control", "private, no-store");

  if (request.method === "GET") {
    try {
      const query = new URLSearchParams({
        select: STROKE_FIELDS,
        order: "id.desc",
        limit: "1000"
      });
      const strokes = await supabaseRequest("canvas_strokes?" + query.toString());
      return response.status(200).json({ strokes: strokes.reverse() });
    } catch (error) {
      console.error("GET /api/canvas failed:", error);
      return response.status(500).json({ error: "Não foi possível carregar o mural." });
    }
  }

  if (request.method !== "POST") {
    response.setHeader("Allow", "GET, POST");
    return response.status(405).json({ error: "Método não permitido." });
  }

  const contentLength = Number(request.headers["content-length"] || 0);
  if (contentLength > 32000) {
    return response.status(413).json({ error: "O traço enviado é muito grande." });
  }

  const body = request.body && typeof request.body === "object" ? request.body : {};
  const { clientId, color, width, points } = body;
  if (typeof clientId !== "string"
    || !CLIENT_ID_PATTERN.test(clientId)
    || typeof color !== "string"
    || !/^#[0-9a-f]{6}$/i.test(color)
    || !Number.isInteger(width)
    || width < 1 || width > 32
    || !isValidPoints(points)
    || Buffer.byteLength(JSON.stringify(body)) > 32000) {
    return response.status(400).json({ error: "O traço enviado não é válido." });
  }

  const clientIp = getClientIp(request);
  if (!clientIp) {
    console.error("POST /api/canvas could not determine the client IP for rate limiting.");
    return response.status(503).json({ error: "Não foi possível salvar agora. Tente novamente." });
  }

  try {
    const clientKey = createHash("sha256").update("canvas:" + clientIp).digest("hex");
    const allowed = await supabaseRequest("rpc/allow_canvas_write", {
      method: "POST",
      body: JSON.stringify({ p_client_key: clientKey, p_limit: 30, p_window_seconds: 60 })
    });
    if (!allowed) {
      response.setHeader("Retry-After", "60");
      return response.status(429).json({ error: "Muitos traços em pouco tempo. Aguarde um momento." });
    }

    const rows = await supabaseRequest("canvas_strokes?on_conflict=client_id", {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
      body: JSON.stringify([{
        client_id: clientId,
        color: color.toLowerCase(),
        line_width: width,
        points
      }])
    });

    if (rows[0]) return response.status(201).json({ stroke: rows[0] });

    const existingQuery = new URLSearchParams({
      select: STROKE_FIELDS,
      client_id: "eq." + clientId,
      limit: "1"
    });
    const existing = await supabaseRequest("canvas_strokes?" + existingQuery.toString());
    if (!existing[0]) throw new Error("Canvas stroke was not returned after insert");
    return response.status(200).json({ stroke: existing[0] });
  } catch (error) {
    console.error("POST /api/canvas failed:", error);
    return response.status(500).json({ error: "Não foi possível salvar o traço." });
  }
};
