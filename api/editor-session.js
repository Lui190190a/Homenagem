const { createHash } = require("node:crypto");
const { supabaseRequest } = require("../lib/supabase");
const {
  configurationReady, passwordMatches, createSession, hasEditorSession, revokeSession,
  setSessionCookie, clearSessionCookie
} = require("../lib/editor-auth");

module.exports = async function handler(request, response) {
  const origin = request.headers.origin;
  if (request.method === "POST" || request.method === "DELETE") {
    try {
      if (!origin || !request.headers.host || new URL(origin).host !== request.headers.host) {
        return response.status(403).json({ error: "Origem inválida." });
      }
    } catch { return response.status(403).json({ error: "Origem inválida." }); }
  }
  response.setHeader("Cache-Control", "no-store");

  if (request.method === "GET") {
    return response.status(200).json({
      configured: configurationReady(),
      authenticated: await hasEditorSession(request)
    });
  }

  if (request.method === "DELETE") {
    await revokeSession(request);
    clearSessionCookie(response);
    return response.status(200).json({ authenticated: false });
  }

  if (request.method !== "POST") {
    response.setHeader("Allow", "GET, POST, DELETE");
    return response.status(405).json({ error: "Método não permitido." });
  }

  if (!configurationReady()) {
    return response.status(503).json({ error: "A edição ainda não foi configurada." });
  }

  const forwardedFor = request.headers["x-forwarded-for"];
  const clientIp = typeof forwardedFor === "string"
    ? forwardedFor.split(",").pop().trim()
    : request.headers["x-real-ip"];
  if (!clientIp) return response.status(503).json({ error: "Não foi possível validar o acesso agora." });

  try {
    const clientKey = createHash("sha256").update(clientIp).digest("hex");
    const allowed = await supabaseRequest("rpc/allow_site_editor_login", {
      method: "POST",
      body: JSON.stringify({ p_client_key: clientKey, p_limit: 6, p_window_seconds: 900 })
    });
    if (!allowed) {
      response.setHeader("Retry-After", "900");
      return response.status(429).json({ error: "Muitas tentativas. Aguarde alguns minutos." });
    }

    const candidate = request.body && request.body.password;
    if (!passwordMatches(candidate)) {
      return response.status(401).json({ error: "Senha incorreta." });
    }

    // Acertou: zera a contagem desse visitante, para entrar várias vezes não bloquear a própria pessoa.
    try {
      await supabaseRequest("site_editor_login_windows?client_key=eq." + encodeURIComponent(clientKey), { method: "DELETE", headers: { Prefer: "return=minimal" } });
    } catch (error) { console.error("limpar tentativas falhou:", error); }

    const session = createSession();
    setSessionCookie(response, session.token, session.maxAge);
    return response.status(200).json({ authenticated: true });
  } catch (error) {
    console.error("POST /api/editor-session failed:", error);
    return response.status(500).json({ error: "Não foi possível iniciar a edição." });
  }
};