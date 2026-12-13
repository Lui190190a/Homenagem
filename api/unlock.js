const { createHash } = require("node:crypto");
const { supabaseRequest } = require("../lib/supabase");

function normalizeAnswer(value) {
  return String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function damerauLevenshtein(first, second) {
  const matrix = Array.from({ length: first.length + 1 }, () => Array(second.length + 1).fill(0));
  for (let row = 0; row <= first.length; row++) matrix[row][0] = row;
  for (let column = 0; column <= second.length; column++) matrix[0][column] = column;

  for (let row = 1; row <= first.length; row++) {
    for (let column = 1; column <= second.length; column++) {
      const cost = first[row - 1] === second[column - 1] ? 0 : 1;
      matrix[row][column] = Math.min(
        matrix[row - 1][column] + 1,
        matrix[row][column - 1] + 1,
        matrix[row - 1][column - 1] + cost
      );
      if (row > 1 && column > 1 && first[row - 1] === second[column - 2] && first[row - 2] === second[column - 1]) {
        matrix[row][column] = Math.min(matrix[row][column], matrix[row - 2][column - 2] + cost);
      }
    }
  }
  return matrix[first.length][second.length];
}

function answerMatches(candidate, answers, tolerance) {
  const normalizedCandidate = normalizeAnswer(candidate);
  return answers.some((rawAnswer) => {
    const answer = normalizeAnswer(rawAnswer);
    if (normalizedCandidate === answer) return true;
    return normalizedCandidate.length >= 4
      && answer.length >= 4
      && damerauLevenshtein(normalizedCandidate, answer) <= tolerance;
  });
}

module.exports = async function handler(request, response) {
  response.setHeader("Cache-Control", "private, no-store");

  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    return response.status(405).json({ error: "Método não permitido." });
  }

  const { personId, answer } = request.body || {};
  if (typeof personId !== "string" || personId.length > 80 || typeof answer !== "string" || answer.length > 120 || !answer.trim()) {
    return response.status(400).json({ error: "Escolha uma carta e escreva a resposta." });
  }

  const forwardedFor = request.headers["x-forwarded-for"];
  const clientIp = typeof forwardedFor === "string" ? forwardedFor.split(",").pop().trim() : request.headers["x-real-ip"];
  if (!clientIp || !clientIp.trim()) {
    console.error("POST /api/unlock could not determine the client IP for rate limiting.");
    return response.status(503).json({ error: "Não deu pra conferir agora. Tenta de novo daqui a pouco." });
  }

  try {
    const clientKey = createHash("sha256").update(clientIp).digest("hex");
    const allowed = await supabaseRequest("rpc/allow_unlock_attempt", {
      method: "POST",
      body: JSON.stringify({ p_client_key: clientKey, p_limit: 10, p_window_seconds: 600 })
    });
    if (!allowed) {
      response.setHeader("Retry-After", "600");
      return response.status(429).json({ error: "Calma, foram muitas tentativas. Espera uns minutinhos e tenta de novo." });
    }

    const query = new URLSearchParams({
      select: "answers,typo_tolerance,letter",
      id: "eq." + personId,
      is_published: "eq.true",
      limit: "1"
    });
    const rows = await supabaseRequest("cards?" + query.toString());
    const card = rows[0];
    if (!card) return response.status(404).json({ error: "Não achei essa carta." });
    if (!answerMatches(answer, card.answers, card.typo_tolerance)) {
      return response.status(401).json({ error: "Quase… tenta lembrar de mais um detalhe." });
    }
    return response.status(200).json({ letter: card.letter });
  } catch (error) {
    console.error("POST /api/unlock failed:", error);
    return response.status(500).json({ error: "Não deu pra conferir agora. Tenta de novo daqui a pouco." });
  }
};
