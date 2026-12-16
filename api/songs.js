const { supabaseRequest } = require("../lib/supabase");
const { hasEditorSession } = require("../lib/editor-auth");

const MAX_SONGS_PER_PERSON = 12;

function sameOrigin(request) {
  const origin = request.headers.origin;
  const host = request.headers.host;
  if (!origin || !host) return false;
  try { return new URL(origin).host === host; } catch { return false; }
}

const validPerson = (value) => typeof value === "string" && /^[a-z0-9][a-z0-9-]{0,79}$/i.test(value);
const AUDIO_PATH = /^audio\/[0-9a-f-]{36}\.(mp3|m4a|aac|ogg|wav)$/i;
const audioUrl = (path) => (process.env.SUPABASE_URL || "").replace(/\/+$/, "") + "/storage/v1/object/public/site-music/" + path;
async function removeAudioFile(path) {
  const base = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return;
  try {
    await fetch(base + "/storage/v1/object/site-music/" + path, { method: "DELETE", headers: { apikey: key, Authorization: "Bearer " + key } });
  } catch (error) { console.error("remover áudio falhou:", error); }
}
const validId = (value) => typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value);

/** Aceita links do YouTube (watch, youtu.be, shorts, embed, music) e devolve { id, start } ou null. */
function parseYoutube(input) {
  if (typeof input !== "string" || input.length > 300) return null;
  let url;
  try { url = new URL(input.trim()); } catch { return null; }
  const host = url.hostname.replace(/^www\./, "").replace(/^m\./, "");
  let id = null;
  if (host === "youtu.be") id = url.pathname.split("/")[1];
  else if (host === "youtube.com" || host === "music.youtube.com" || host === "youtube-nocookie.com") {
    if (url.pathname === "/watch") id = url.searchParams.get("v");
    else {
      const match = url.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/?#]+)/);
      id = match ? match[1] : null;
    }
  }
  if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id)) return null;
  const raw = url.searchParams.get("t") || url.searchParams.get("start") || "0";
  const match = String(raw).match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
  let start = 0;
  if (match) start = (Number(match[1] || 0) * 3600) + (Number(match[2] || 0) * 60) + Number(match[3] || 0);
  return { id, start: Math.min(start, 36000) };
}

/** O oEmbed do YouTube só responde para vídeos que podem ser incorporados: serve de conferência e dá o título. */
async function videoInfo(id) {
  try {
    const result = await fetch("https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent("https://www.youtube.com/watch?v=" + id), {
      signal: AbortSignal.timeout(5000)
    });
    if (result.status === 401 || result.status === 403) return { embeddable: false, title: "" };
    if (result.status === 404) return { exists: false, title: "" };
    if (!result.ok) return { title: "" };
    const data = await result.json();
    return { title: String(data.title || "").slice(0, 160) };
  } catch (error) { return { title: "" }; }
}

module.exports = async function handler(request, response) {
  const query = new URL(request.url, "http://x").searchParams;

  if (request.method === "GET") {
    const personId = query.get("person");
    if (!validPerson(personId)) return response.status(400).json({ error: "Pessoa inválida." });
    try {
      const rows = await supabaseRequest("site_letter_songs?select=id,youtube_id,audio_path,title,start_seconds,volume&person_id=eq." + encodeURIComponent(personId) + "&order=created_at.asc");
      const editorView = query.get("editor") === "1" && await hasEditorSession(request);
      response.setHeader("Cache-Control", editorView ? "no-store" : "public, max-age=0, s-maxage=30, stale-while-revalidate=300");
      return response.status(200).json({
        songs: rows.map((row) => ({ id: row.id, youtubeId: row.youtube_id || null, audioUrl: row.audio_path ? audioUrl(row.audio_path) : null, title: row.title, start: row.start_seconds, volume: row.volume || 100 }))
      });
    } catch (error) {
      console.error("GET /api/songs failed:", error);
      response.setHeader("Cache-Control", "no-store");
      return response.status(503).json({ error: "As músicas ainda não estão disponíveis." });
    }
  }

  response.setHeader("Cache-Control", "no-store");
  if (!["POST", "DELETE", "PATCH"].includes(request.method)) {
    response.setHeader("Allow", "GET, POST, PATCH, DELETE");
    return response.status(405).json({ error: "Método não permitido." });
  }
  if (!sameOrigin(request)) return response.status(403).json({ error: "Origem inválida." });
  if (!await hasEditorSession(request)) return response.status(401).json({ error: "Entre na área de edição." });

  try {
    const input = request.body || {};
    if (request.method === "PATCH") {
      if (!validId(input.id)) return response.status(400).json({ error: "Música inválida." });
      const volume = Math.round(Number(input.volume));
      if (!Number.isFinite(volume) || volume < 10 || volume > 150) return response.status(400).json({ error: "Volume entre 10 e 150." });
      const found = await supabaseRequest("site_letter_songs?select=id,audio_path&id=eq." + encodeURIComponent(input.id) + "&limit=1");
      if (!found.length) return response.status(404).json({ error: "Música não encontrada." });
      // o mesmo arquivo em várias cartas fica com o mesmo volume
      const where = found[0].audio_path ? "audio_path=eq." + encodeURIComponent(found[0].audio_path) : "id=eq." + encodeURIComponent(input.id);
      await supabaseRequest("site_letter_songs?" + where, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ volume }) });
      return response.status(200).json({ volume });
    }
    if (request.method === "POST" && typeof input.audioPath === "string") {
      const forAllAudio = input.personId === "all";
      if (!forAllAudio && !validPerson(input.personId)) return response.status(400).json({ error: "Escolha a pessoa." });
      if (!AUDIO_PATH.test(input.audioPath)) return response.status(400).json({ error: "Arquivo de áudio inválido." });
      const title = typeof input.title === "string" ? input.title.trim().slice(0, 160) : "";
      try {
        const head = await fetch(audioUrl(input.audioPath), { method: "HEAD" });
        if (head.status === 404 || head.status === 400) return response.status(400).json({ error: "O arquivo não chegou ao armazenamento. Envie de novo." });
      } catch (error) { /* sem rede para conferir: confia no envio */ }
      const people = forAllAudio
        ? (await supabaseRequest("cards?select=id")).map((row) => row.id)
        : (await supabaseRequest("cards?select=id&id=eq." + encodeURIComponent(input.personId) + "&limit=1")).map((row) => row.id);
      if (!people.length) return response.status(400).json({ error: "Essa pessoa não existe." });
      const current = await supabaseRequest("site_letter_songs?select=person_id,audio_path");
      const rows = [];
      let already = 0;
      let full = 0;
      for (const id of people) {
        const mine = current.filter((row) => row.person_id === id);
        if (mine.some((row) => row.audio_path === input.audioPath)) already += 1;
        else if (mine.length >= MAX_SONGS_PER_PERSON) full += 1;
        else rows.push({ person_id: id, audio_path: input.audioPath, title, start_seconds: 0 });
      }
      if (!rows.length) {
        if (!forAllAudio && full) return response.status(400).json({ error: "Já são " + MAX_SONGS_PER_PERSON + " músicas nessa carta. Remova alguma antes." });
        if (!already) await removeAudioFile(input.audioPath); // ninguém usa o arquivo
        return response.status(forAllAudio ? 201 : 409).json({ added: 0, already, full, title });
      }
      await supabaseRequest("site_letter_songs", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify(rows) });
      return response.status(201).json({ added: rows.length, already, full, title });
    }

    if (request.method === "POST") {
      const forAll = input.personId === "all";
      if (!forAll && !validPerson(input.personId)) return response.status(400).json({ error: "Escolha a pessoa." });
      const video = parseYoutube(input.url);
      if (!video) return response.status(400).json({ error: "Esse link não parece ser de um vídeo do YouTube." });
      if (forAll) {
        const people = await supabaseRequest("cards?select=id");
        const current = await supabaseRequest("site_letter_songs?select=person_id,youtube_id");
        const info = await videoInfo(video.id);
        if (info.exists === false) return response.status(400).json({ error: "Não achei esse vídeo no YouTube." });
        if (info.embeddable === false) return response.status(400).json({ error: "Esse vídeo não permite tocar fora do YouTube. Tente outra versão da música." });
        const rows = [];
        let already = 0;
        let full = 0;
        for (const person of Array.isArray(people) ? people : []) {
          const mine = current.filter((row) => row.person_id === person.id);
          if (mine.some((row) => row.youtube_id === video.id)) already += 1;
          else if (mine.length >= MAX_SONGS_PER_PERSON) full += 1;
          else rows.push({ person_id: person.id, youtube_id: video.id, title: info.title || "", start_seconds: video.start });
        }
        if (rows.length) await supabaseRequest("site_letter_songs", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify(rows) });
        return response.status(201).json({ added: rows.length, already, full, title: info.title || "" });
      }
      const person = await supabaseRequest("cards?select=id&id=eq." + encodeURIComponent(input.personId) + "&limit=1");
      if (!Array.isArray(person) || person.length !== 1) return response.status(400).json({ error: "Essa pessoa não existe." });
      const existing = await supabaseRequest("site_letter_songs?select=id,youtube_id&person_id=eq." + encodeURIComponent(input.personId));
      if (existing.length >= MAX_SONGS_PER_PERSON) return response.status(400).json({ error: "Já são " + MAX_SONGS_PER_PERSON + " músicas nessa carta. Remova alguma antes." });
      if (existing.some((row) => row.youtube_id === video.id)) return response.status(409).json({ error: "Essa música já está nessa carta." });
      const info = await videoInfo(video.id);
      if (info.exists === false) return response.status(400).json({ error: "Não achei esse vídeo no YouTube." });
      if (info.embeddable === false) return response.status(400).json({ error: "Esse vídeo não permite tocar fora do YouTube. Tente outra versão da música." });
      const rows = await supabaseRequest("site_letter_songs", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ person_id: input.personId, youtube_id: video.id, title: info.title || "", start_seconds: video.start })
      });
      const row = rows[0];
      return response.status(201).json({ song: { id: row.id, youtubeId: row.youtube_id, title: row.title, start: row.start_seconds } });
    }

    if (!validId(input.id)) return response.status(400).json({ error: "Música inválida." });
    const removed = await supabaseRequest("site_letter_songs?id=eq." + encodeURIComponent(input.id), {
      method: "DELETE",
      headers: { Prefer: "return=representation" }
    });
    const path = Array.isArray(removed) && removed[0] && removed[0].audio_path;
    if (path) {
      const still = await supabaseRequest("site_letter_songs?select=id&audio_path=eq." + encodeURIComponent(path) + "&limit=1");
      if (!still.length) await removeAudioFile(path); // o mesmo arquivo pode estar em várias cartas
    }
    return response.status(200).json({ removed: true });
  } catch (error) {
    console.error(request.method + " /api/songs failed:", error);
    return response.status(500).json({ error: "Não foi possível salvar a música." });
  }
};
