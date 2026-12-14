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

  const { name, type } = request.body || {};
  if (typeof name !== "string" || name.trim().length < 1 || name.length > 80 || type !== "image/png") {
    return response.status(400).json({ error: "Envie uma figurinha PNG válida." });
  }

  const projectUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!projectUrl || !serviceRoleKey) return response.status(503).json({ error: "Armazenamento indisponível." });

  const path = "assets/" + randomUUID() + ".png";
  try {
    const base = projectUrl.replace(/\/+$/, "");
    const signedResponse = await fetch(base + "/storage/v1/object/upload/sign/site-stickers/" + path, {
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
      uploadUrl: base + "/storage/v1/object/upload/sign/site-stickers/" + path + "?token=" + encodeURIComponent(signed.token)
    });
  } catch (error) {
    console.error("POST /api/editor-upload failed:", error);
    return response.status(500).json({ error: "Não foi possível preparar o envio da figurinha." });
  }
};