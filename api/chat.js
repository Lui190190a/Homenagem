const { createHash } = require("node:crypto");
const { supabaseRequest } = require("../lib/supabase");

const FIELDS = "id,client_id,author_name,body,created_at";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_NAME = 24;
const MAX_BODY = 400;
const HISTORY = 100;
const MAX_BODY_BYTES = 4000;

function getClientIp(request) {
  const forwardedFor = request.headers["x-forwarded-for"];
  const value = typeof forwardedFor === "string"
    ? forwardedFor.split(",").pop().trim()
    : request.headers["x-real-ip"];
  return typeof value === "string" ? value.trim() : "";
}

// Tira caracteres de controle e de direção de texto, junta espaços repetidos.
function cleanLine(value) {
  return String(value).replace(/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩]/g, " ").replace(/\s+/g, " ").trim();
}
function cleanBody(value) {
  return String(value).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f​-‏‪-‮⁦-⁩]/g, "")
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

async function allowChatWrite(request, response) {
  const clientIp = getClientIp(request);
  if (!clientIp) {
    console.error("Chat write could not determine the client IP for rate limiting.");
    response.status(503).json({ error: "Não deu pra enviar agora. Tenta de novo." });
    return false;
  }
  const clientKey = createHash("sha256").update("chat:" + clientIp).digest("hex");
  const allowed = await supabaseRequest("rpc/allow_canvas_write", {
    method: "POST",
    body: JSON.stringify({ p_client_key: clientKey, p_limit: 12, p_window_seconds: 60 })
  });
  if (!allowed) {
    response.setHeader("Retry-After", "30");
    response.status(429).json({ error: "Calma, que são muitas mensagens de uma vez. Espera um instante." });
    return false;
  }
  return true;
}

module.exports = async function handler(request, response) {
  response.setHeader("Cache-Control", "private, no-store");

  if (request.method === "GET") {
    try {
      // ?after=<id> devolve só o que chegou depois desse id (recuperação após queda).
      const requestUrl = new URL(request.url || "/api/chat", "https://chat.local");
      const afterParam = requestUrl.searchParams.get("after");
      const after = afterParam !== null && /^\d{1,15}$/.test(afterParam) ? Number(afterParam) : 0;
      const query = new URLSearchParams({ select: FIELDS, order: "id.desc", limit: String(HISTORY) });
      if (after > 0) query.set("id", "gt." + after);
      const rows = await supabaseRequest("chat_messages?" + query.toString());
      return response.status(200).json({ messages: rows.reverse() });
    } catch (error) {
      console.error("GET /api/chat failed:", error);
      return response.status(500).json({ error: "Não deu pra carregar o chat agora." });
    }
  }

  if (request.method !== "POST") {
    return response.status(405).json({ error: "Método não permitido." });
  }

  if (Number(request.headers["content-length"] || 0) > MAX_BODY_BYTES) {
    return response.status(413).json({ error: "A mensagem é grande demais." });
  }

  const input = request.body && typeof request.body === "object" ? request.body : {};
  const clientId = input.clientId;
  const name = typeof input.name === "string" ? [...cleanLine(input.name)].slice(0, MAX_NAME).join("") : "";
  const body = typeof input.body === "string" ? cleanBody(input.body) : "";
  if (typeof clientId !== "string" || !UUID_PATTERN.test(clientId)) {
    return response.status(400).json({ error: "Mensagem inválida." });
  }
  if (!body) return response.status(400).json({ error: "Escreve alguma coisa antes de enviar." });
  if ([...body].length > MAX_BODY) {
    return response.status(400).json({ error: "Passou de " + MAX_BODY + " caracteres. Encurta um pouco?" });
  }

  try {
    if (!await allowChatWrite(request, response)) return;
    const rows = await supabaseRequest("chat_messages?on_conflict=client_id", {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
      body: JSON.stringify([{ client_id: clientId, author_name: name || "Alguém da turma", body }])
    });
    if (rows[0]) return response.status(201).json({ message: rows[0] });

    const existing = await supabaseRequest("chat_messages?" + new URLSearchParams({
      select: FIELDS, client_id: "eq." + clientId, limit: "1"
    }).toString());
    if (!existing[0]) throw new Error("Chat message was not returned after insert");
    return response.status(200).json({ message: existing[0] });
  } catch (error) {
    console.error("POST /api/chat failed:", error);
    return response.status(500).json({ error: "Não deu pra enviar essa mensagem. Tenta de novo." });
  }
};
