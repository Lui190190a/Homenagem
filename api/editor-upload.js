const { randomUUID } = require("node:crypto");
const { hasEditorSession } = require("../lib/editor-auth");

module.exports = async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    return response.status(405).json({ error: "Método não permitido." });
  }
  const origin = request.headers.origin;
  if (!origin || !request.headers.host) return response.status(403).json({ error: "Origem inválida." });
  try {
    if (new URL(origin).host !== request.headers.host) return response.status(403).json({ error: "Origem inválida." });
  } catch { return response.status(403).json({ error: "Origem inválida." }); }
  if (!await hasEditorSession(request)) return response.status(401).json({ error: "Entre na área de edição." });

  const { name, type, kind } = request.body || {};
  const AUDIO_TYPES = { "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/aac": "aac", "audio/ogg": "ogg", "audio/wav": "wav", "audio/x-wav": "wav" };
  const isAudio = kind === "audio";
  if (typeof name !== "string" || name.trim().length < 1 || name.length > 160) {
    return response.status(400).json({ error: isAudio ? "Envie um arquivo de áudio válido." : "Envie uma figurinha PNG válida." });
  }
  if (isAudio ? !AUDIO_TYPES[type] : type !== "image/png") {
    return response.status(400).json({ error: isAudio ? "Use MP3, M4A, OGG ou WAV." : "Envie uma figurinha PNG válida." });
  }
  const bucket = isAudio ? "site-music" : "site-stickers";

  const projectUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!projectUrl || !serviceRoleKey) return response.status(503).json({ error: "Armazenamento indisponível." });

  const path = isAudio ? "audio/" + randomUUID() + "." + AUDIO_TYPES[type] : "assets/" + randomUUID() + ".png";
  try {
    const base = projectUrl.replace(/\/+$/, "");
    const signedResponse = await fetch(base + "/storage/v1/object/upload/sign/" + bucket + "/" + path, {
      method: "POST",
      headers: {
        apikey: serviceRoleKey,
        Authorization: "Bearer " + serviceRoleKey,
        "Content-Type": "application/json"
      },
      body: "{}"
    });
    const signed = await signedResponse.json();
    if (!signedResponse.ok || typeof signed.token !== "string") {
      throw new Error("Supabase Storage did not return an upload token.");
    }
    return response.status(200).json({
      path,
      uploadUrl: base + "/storage/v1/object/upload/sign/" + bucket + "/" + path + "?token=" + encodeURIComponent(signed.token)
    });
  } catch (error) {
    console.error("POST /api/editor-upload failed:", error);
    return response.status(500).json({ error: "Não foi possível preparar o envio da figurinha." });
  }
};