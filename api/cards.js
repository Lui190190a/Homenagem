const { supabaseRequest } = require("../lib/supabase");

module.exports = async function handler(request, response) {
  response.setHeader("Cache-Control", "private, no-store");

  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    return response.status(405).json({ error: "Método não permitido." });
  }

  try {
    const query = new URLSearchParams({
      select: "id,name,theme,theme_label,subtitle,card_note,symbol,question",
      is_published: "eq.true",
      order: "position.asc"
    });
    const rows = await supabaseRequest("cards?" + query.toString());
    const people = rows.map((row) => ({
      id: row.id,
      name: row.name,
      theme: row.theme,
      themeLabel: row.theme_label,
      subtitle: row.subtitle,
      cardNote: row.card_note,
      symbol: row.symbol,
      question: row.question
    }));
    return response.status(200).json({ people });
  } catch (error) {
    console.error("GET /api/cards failed:", error);
    return response.status(500).json({ error: "Não deu pra carregar as cartas agora." });
  }
};
