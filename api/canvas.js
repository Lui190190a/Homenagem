const { createHash } = require("node:crypto");
const { supabaseRequest } = require("../lib/supabase");

const ACTION_FIELDS = "id,client_id,owner_id,action_type,color,line_width,points,created_at";
const MAX_POINTS = 500;
const MAX_BODY_BYTES = 32000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isValidPoints(points, actionType) {
  const requiredLength = actionType === "fill" ? 1 : null;
  return Array.isArray(points)
    && points.length >= 1
    && points.length <= MAX_POINTS
    && (requiredLength === null || points.length === requiredLength)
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

async function allowClear(request, response) {
  const clientIp = getClientIp(request);
  if (!clientIp) {
    console.error("Canvas clear could not determine the client IP for rate limiting.");
    response.status(503).json({ error: "Não deu pra apagar agora. Tenta de novo." });
    return false;
  }
  // Apagar tudo é raro: poucas vezes por rede em dez minutos.
  const clientKey = createHash("sha256").update("canvas-clear:" + clientIp).digest("hex");
  const allowed = await supabaseRequest("rpc/allow_canvas_write", {
    method: "POST",
    body: JSON.stringify({ p_client_key: clientKey, p_limit: 3, p_window_seconds: 600 })
  });
  if (!allowed) {
    response.setHeader("Retry-After", "300");
    response.status(429).json({ error: "O quadro já foi apagado várias vezes. Espera uns minutinhos." });
    return false;
  }
  return true;
}

async function allowCanvasWrite(request, response) {
  const clientIp = getClientIp(request);
  if (!clientIp) {
    console.error("Canvas write could not determine the client IP for rate limiting.");
    response.status(503).json({ error: "Não deu pra salvar agora. Tenta de novo." });
    return false;
  }

  const clientKey = createHash("sha256").update("canvas:" + clientIp).digest("hex");
  const allowed = await supabaseRequest("rpc/allow_canvas_write", {
    method: "POST",
    body: JSON.stringify({ p_client_key: clientKey, p_limit: 30, p_window_seconds: 60 })
  });
  if (!allowed) {
    response.setHeader("Retry-After", "60");
    response.status(429).json({ error: "Quanto traço de uma vez! Espera um instante." });
    return false;
  }
  return true;
}

module.exports = async function handler(request, response) {
  response.setHeader("Cache-Control", "private, no-store");

  if (request.method === "GET") {
    try {
      // ?after=<id> devolve só o que chegou depois desse id (usado para
      // recuperar o que se perdeu numa queda de conexão sem baixar tudo).
      const requestUrl = new URL(request.url || "/api/canvas", "https://canvas.local");
      const afterParam = requestUrl.searchParams.get("after");
      const after = afterParam !== null && /^\d{1,15}$/.test(afterParam) ? Number(afterParam) : 0;
      const query = new URLSearchParams({
        select: ACTION_FIELDS,
        order: "id.desc",
        limit: "1000"
      });
      if (after > 0) query.set("id", "gt." + after);
      const actions = await supabaseRequest("canvas_strokes?" + query.toString());
      return response.status(200).json({ strokes: actions.reverse() });
    } catch (error) {
      console.error("GET /api/canvas failed:", error);
      return response.status(500).json({ error: "Não foi possível carregar o mural." });
    }
  }

  if (request.method === "DELETE") {
    const requestUrl = new URL(request.url || "/api/canvas", "https://canvas.local");
    if (requestUrl.searchParams.get("all") === "1") {
      try {
        if (!await allowClear(request, response)) return;
        const cleared = await supabaseRequest("rpc/clear_canvas", { method: "POST", body: "{}" });
        return response.status(200).json({ cleared: Number(cleared) || 0 });
      } catch (error) {
        console.error("DELETE /api/canvas?all=1 failed:", error);
        return response.status(500).json({ error: "Não deu pra apagar o quadro agora." });
      }
    }
    const clientId = requestUrl.searchParams.get("clientId");
    const ownerId = requestUrl.searchParams.get("ownerId");
    if (!clientId || !UUID_PATTERN.test(clientId) || !ownerId || !UUID_PATTERN.test(ownerId)) {
      return response.status(400).json({ error: "A ação não é válida para desfazer." });
    }

    try {
      if (!await allowCanvasWrite(request, response)) return;
      const query = new URLSearchParams({
        select: ACTION_FIELDS,
        client_id: "eq." + clientId,
        owner_id: "eq." + ownerId
      });
      const rows = await supabaseRequest("canvas_strokes?" + query.toString(), {
        method: "DELETE",
        headers: { Prefer: "return=representation" }
      });
      if (!rows[0]) return response.status(404).json({ error: "Ação não encontrada ou não pertence a este dispositivo." });
      return response.status(200).json({ action: rows[0] });
    } catch (error) {
      console.error("DELETE /api/canvas failed:", error);
      return response.status(500).json({ error: "Não deu pra desfazer agora." });
    }
  }

  if (request.method !== "POST") {
    response.setHeader("Allow", "GET, POST, DELETE");
    return response.status(405).json({ error: "Método não permitido." });
  }

  const contentLength = Number(request.headers["content-length"] || 0);
  if (contentLength > MAX_BODY_BYTES) {
    return response.status(413).json({ error: "O traço enviado é muito grande." });
  }

  const body = request.body && typeof request.body === "object" ? request.body : {};
  const { clientId, color, width, points } = body;
  const ownerId = body.ownerId === undefined ? null : body.ownerId;
  const actionType = body.actionType === undefined ? "stroke" : body.actionType;
  if (typeof clientId !== "string"
    || !UUID_PATTERN.test(clientId)
    || (ownerId !== null && (typeof ownerId !== "string" || !UUID_PATTERN.test(ownerId)))
    || (actionType !== "stroke" && actionType !== "fill")
    || typeof color !== "string"
    || !/^#[0-9a-f]{6}$/i.test(color)
    || !Number.isInteger(width)
    || width < 1 || width > 32
    || !isValidPoints(points, actionType)
    || Buffer.byteLength(JSON.stringify(body)) > MAX_BODY_BYTES) {
    return response.status(400).json({ error: "O traço enviado não é válido." });
  }

  try {
    if (!await allowCanvasWrite(request, response)) return;
    const rows = await supabaseRequest("canvas_strokes?on_conflict=client_id", {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
      body: JSON.stringify([{
        client_id: clientId,
        owner_id: ownerId,
        action_type: actionType,
        color: color.toLowerCase(),
        line_width: width,
        points
      }])
    });

    if (rows[0]) return response.status(201).json({ stroke: rows[0] });

    const existingQuery = new URLSearchParams({
      select: ACTION_FIELDS,
      client_id: "eq." + clientId,
      limit: "1"
    });
    const existing = await supabaseRequest("canvas_strokes?" + existingQuery.toString());
    if (!existing[0]) throw new Error("Canvas action was not returned after insert");
    return response.status(200).json({ stroke: existing[0] });
  } catch (error) {
    console.error("POST /api/canvas failed:", error);
    return response.status(500).json({ error: "Não deu pra salvar esse traço." });
  }
};
