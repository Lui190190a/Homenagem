/*
  Chat ao vivo da turma.
  Histórico e envio pela API (/api/chat); mensagens novas chegam por broadcast
  do Supabase Realtime (WebSocket) no canal chat:shared, emitido pelo próprio
  banco a cada insert. Se o tempo real cair, o chat busca de novo sozinho.
*/
(function () {
  "use strict";

  const API_URL = "/api/chat";
  const SUPABASE_URL = "https://pvhvqqaaoohgotvasjcy.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_Oimre__QlzQQA8WMg2yR4Q_ZealTRzH";
  const CHANNEL = "chat:shared";
  const FALLBACK_LIBRARY = "https://unpkg.com/@supabase/supabase-js@2";
  const NAME_KEY = "cartas-canvas-name"; // o mesmo nome do mural
  const CLIENT_KEY = "cartas-chat-client";
  const MAX_LENGTH = 400;
  const REQUEST_TIMEOUT_MS = 15000;
  const POLL_INTERVAL_MS = 15000;
  const RECONNECT_AFTER_MS = 12000;
  const GROUP_WINDOW_MS = 5 * 60 * 1000;
  const NEAR_BOTTOM_PX = 120;
  const MAX_KEPT = 200;        // mensagens guardadas na página
  const KEEP_AFTER_TRIM = 120; // quantas sobram depois de aparar

  const $ = (selector) => document.querySelector(selector);
  const log = $("#chatLog");
  const list = $("#chatList");
  const emptyHint = $("#emptyHint");
  const jumpButton = $("#jumpButton");
  const composer = $("#composer");
  const nameInput = $("#nameInput");
  const messageInput = $("#messageInput");
  const sendButton = $("#sendButton");
  const counter = $("#counter");
  const feedback = $("#feedback");
  const statusBox = $("#connectionStatus");
  const statusText = $("#statusText");
  const presenceText = $("#presence");
  const widget = $("#chatWidget");
  const toggle = $("#chatToggle");
  const panel = $("#chatPanel");
  const closeButton = $("#chatClose");
  const badge = $("#chatBadge");
  const homeView = $("#homeView");
  const baseTitle = document.title;
  const phone = matchMedia("(max-width: 620px)");

  // ---- Armazenamento local (pode falhar em janela privada) ----------------
  function storageGet(key) { try { return localStorage.getItem(key); } catch (error) { return null; } }
  function storageSet(key, value) { try { localStorage.setItem(key, value); return true; } catch (error) { return false; } }

  function uuid() {
    if (window.crypto && typeof crypto.randomUUID === "function") return crypto.randomUUID();
    const bytes = new Uint8Array(16);
    (window.crypto || window.msCrypto).getRandomValues(bytes);
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  // Identifica este aparelho só para o chat saber quais mensagens são "minhas".
  let deviceId = storageGet(CLIENT_KEY);
  if (!deviceId) { deviceId = uuid(); storageSet(CLIENT_KEY, deviceId); }
  const mineIds = new Set(); // client_id das mensagens enviadas neste aparelho
  try { JSON.parse(storageGet("cartas-chat-mine") || "[]").forEach((id) => mineIds.add(id)); } catch (error) { /* ignora */ }
  function rememberMine(id) {
    mineIds.add(id);
    storageSet("cartas-chat-mine", JSON.stringify(Array.from(mineIds).slice(-200)));
  }

  // ---- Estado --------------------------------------------------------------
  const messages = new Map(); // client_id -> { clientId, id, name, body, at, state, mine }
  let lastId = 0;
  let unread = 0;
  let userName = (storageGet(NAME_KEY) || "").slice(0, 24);
  nameInput.value = userName;

  // ---- Utilidades de texto e data -------------------------------------------
  const timeFormat = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const dayFormat = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  function dayKey(date) { return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`; }
  function dayLabel(date) {
    const today = new Date();
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    if (dayKey(date) === dayKey(today)) return "hoje";
    if (dayKey(date) === dayKey(yesterday)) return "ontem";
    return dayFormat.format(date);
  }

  function showFeedback(message) {
    feedback.textContent = message || "";
    clearTimeout(showFeedback.timer);
    if (message) showFeedback.timer = setTimeout(() => { feedback.textContent = ""; }, 5000);
  }

  // ---- Rede ------------------------------------------------------------------
  class HttpError extends Error {
    constructor(status, message) { super(message); this.status = status; }
  }

  async function request(method, url, body) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(url, {
        method,
        signal: controller.signal,
        headers: body ? { "Content-Type": "application/json", Accept: "application/json" } : { Accept: "application/json" },
        body: body ? JSON.stringify(body) : undefined
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new HttpError(response.status, payload.error || `Erro ${response.status}`);
      return payload;
    } finally {
      clearTimeout(timer);
    }
  }

  // ---- Interface: desenho da lista ------------------------------------------
  function isNearBottom() {
    return log.scrollHeight - log.scrollTop - log.clientHeight < NEAR_BOTTOM_PX;
  }
  function scrollToBottom(smooth) {
    log.scrollTo({ top: log.scrollHeight, behavior: smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "auto" });
  }

  function ordered() {
    // Confirmadas por id; as que ainda estão sendo enviadas ficam no fim, em ordem de envio.
    return Array.from(messages.values()).sort((a, b) => {
      if (a.id && b.id) return a.id - b.id;
      if (a.id) return -1;
      if (b.id) return 1;
      return a.sentAt - b.sentAt;
    });
  }

  function buildItem(message, previous) {
    const item = document.createElement("li");
    item.className = "msg" + (message.mine ? " is-mine" : "") + (message.state !== "ok" ? ` is-${message.state}` : "");
    item.dataset.client = message.clientId;

    const date = new Date(message.at);
    const sameDay = previous && dayKey(new Date(previous.at)) === dayKey(date);
    if (!sameDay) {
      const separator = document.createElement("li");
      separator.className = "day-separator";
      separator.setAttribute("role", "presentation");
      separator.textContent = dayLabel(date);
      separator.dataset.for = message.clientId;
      list.appendChild(separator);
    }

    const grouped = sameDay && previous.name === message.name && previous.mine === message.mine
      && date - new Date(previous.at) < GROUP_WINDOW_MS && previous.state === "ok";
    if (grouped) item.classList.add("is-grouped");

    const bubble = document.createElement("div");
    bubble.className = "bubble";
    if (!grouped) {
      const head = document.createElement("p");
      head.className = "msg-head";
      const who = document.createElement("span");
      who.className = "msg-name";
      who.textContent = message.mine ? `${message.name} (você)` : message.name;
      const time = document.createElement("time");
      time.dateTime = date.toISOString();
      time.textContent = timeFormat.format(date);
      head.append(who, time);
      bubble.appendChild(head);
    }
    const text = document.createElement("p");
    text.className = "msg-text";
    text.textContent = message.body; // sempre texto, nunca HTML
    bubble.appendChild(text);

    if (message.state === "sending") {
      const state = document.createElement("p");
      state.className = "msg-state";
      state.textContent = "enviando…";
      bubble.appendChild(state);
    } else if (message.state === "failed") {
      const state = document.createElement("p");
      state.className = "msg-state";
      state.append("Não foi enviada. ");
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "msg-retry";
      retry.textContent = "Tentar de novo";
      retry.addEventListener("click", () => sendPending(message));
      const drop = document.createElement("button");
      drop.type = "button";
      drop.className = "msg-retry";
      drop.textContent = "Descartar";
      drop.addEventListener("click", () => { messages.delete(message.clientId); render({ keepScroll: true }); });
      state.append(retry, " · ", drop);
      bubble.appendChild(state);
    }
    item.appendChild(bubble);
    list.appendChild(item);
  }

  let rendered = []; // assinaturas do que já está na tela
  function render(options) {
    const stick = !(options && options.keepScroll) && (isNearBottom() || (options && options.forceBottom));
    const previousTop = log.scrollTop;
    // Só desenha o que é novo no fim da lista; refaz tudo apenas quando algo
    // do começo mudou (mensagem apagada, envio confirmado, histórico aparado).
    const items = ordered();
    const sigs = items.map((m) => `${m.clientId}|${m.state}`);
    const keep = rendered.length > 0 && rendered.length <= sigs.length && rendered.every((sig, i) => sig === sigs[i]);
    let previous = keep ? items[rendered.length - 1] : null;
    if (!keep) list.textContent = "";
    for (let i = keep ? rendered.length : 0; i < items.length; i += 1) {
      buildItem(items[i], previous);
      previous = items[i];
    }
    rendered = sigs;
    emptyHint.hidden = messages.size > 0 || !loaded;
    if (stick) scrollToBottom(false);
    else log.scrollTop = previousTop;
  }

  function isOpen() { return !panel.hidden; }
  function updateUnread() {
    document.title = unread > 0 ? `(${unread}) ${baseTitle}` : baseTitle;
    badge.hidden = unread === 0 || isOpen();
    badge.textContent = unread > 9 ? "9+" : String(unread);
    jumpButton.hidden = unread === 0 || !isOpen();
    toggle.setAttribute("aria-label", unread > 0 ? `Chat da turma, ${unread} mensagens novas` : "Chat da turma");
  }
  function clearUnread() {
    unread = 0;
    updateUnread();
  }

  // Mantém poucas mensagens na memória: passou de MAX_KEPT, apara as mais antigas
  // (só quando a pessoa está lendo o fim, para não mexer no que ela rola).
  function trimHistory() {
    if (messages.size <= MAX_KEPT || (isOpen() && !isNearBottom())) return;
    const confirmed = Array.from(messages.values()).filter((m) => m.state === "ok").sort((a, b) => a.id - b.id);
    for (const old of confirmed.slice(0, Math.max(0, messages.size - KEEP_AFTER_TRIM))) messages.delete(old.clientId);
  }

  // Aceita uma mensagem vinda do servidor (API ou broadcast). Retorna true se for nova.
  function accept(row, options) {
    if (!row || typeof row.client_id !== "string" || typeof row.body !== "string") return false;
    const existing = messages.get(row.client_id);
    const mine = mineIds.has(row.client_id);
    const record = {
      clientId: row.client_id,
      id: Number(row.id) || 0,
      name: String(row.author_name || "Alguém da turma"),
      body: row.body,
      at: row.created_at,
      state: "ok",
      mine,
      sentAt: existing ? existing.sentAt : Date.now()
    };
    if (record.id > lastId) lastId = record.id;
    messages.set(row.client_id, record);
    trimHistory();
    if (existing && existing.state === "ok") return false;
    if (!mine && options && options.announce) {
      if (isOpen() && isNearBottom() && !document.hidden) { /* já vai rolar até o fim */ }
      else { unread += 1; updateUnread(); }
    }
    return !existing;
  }

  // ---- Carregar histórico e recuperar o que se perdeu ---------------------
  let loaded = false;
  let resyncing = null;

  async function resync(full) {
    if (resyncing) return resyncing;
    resyncing = (async () => {
      try {
        const after = !full && lastId > 0 ? `?after=${lastId}` : "";
        const payload = await request("GET", API_URL + after);
        const wasNear = isNearBottom() || !loaded;
        let added = 0;
        for (const row of payload.messages || []) if (accept(row, { announce: loaded })) added += 1;
        const firstLoad = !loaded;
        loaded = true;
        if (added || firstLoad) render({ forceBottom: wasNear });
        if (firstLoad) scrollToBottom(false);
        if (!live) setStatus(navigator.onLine === false ? "offline" : "polling");
      } catch (error) {
        if (!loaded) { showFeedback("Não deu pra carregar as mensagens. Tentando de novo…"); setStatus("error"); }
      } finally {
        resyncing = null;
      }
    })();
    return resyncing;
  }

  // ---- Status e tempo real ---------------------------------------------------
  const STATES = {
    connecting: ["connecting", "Conectando…"],
    live: ["connected", "Ao vivo"],
    reconnecting: ["connecting", "Reconectando…"],
    polling: ["connecting", "Atualizando de tempos em tempos"],
    offline: ["error", "Sem internet"],
    error: ["error", "Sem conexão com o chat"]
  };
  function setStatus(name) {
    const [state, text] = STATES[name] || STATES.connecting;
    statusBox.dataset.state = state;
    statusText.textContent = text;
  }

  let client = null;
  let channel = null;
  let live = false;
  let watchdog = null;
  let libraryFailed = false;
  let pollTimer = null;
  let lastLiveAt = 0;

  function loadFallbackLibrary() {
    return new Promise((resolve) => {
      const script = document.createElement("script");
      const timer = setTimeout(() => resolve(false), 8000);
      script.src = FALLBACK_LIBRARY;
      script.onload = () => { clearTimeout(timer); resolve(Boolean(window.supabase && window.supabase.createClient)); };
      script.onerror = () => { clearTimeout(timer); resolve(false); };
      document.head.appendChild(script);
    });
  }

  async function ensureClient() {
    if (client) return true;
    if (window.CartasRealtime) { client = await window.CartasRealtime.get(); return Boolean(client); }
    if (!(window.supabase && typeof window.supabase.createClient === "function")) {
      if (libraryFailed || !await loadFallbackLibrary()) { libraryFailed = true; return false; }
    }
    client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { realtime: { params: { eventsPerSecond: 10 } } });
    return true;
  }

  function startPolling() {
    if (pollTimer) return;
    pollTimer = setInterval(() => { if (!live && !document.hidden) void resync(false); }, POLL_INTERVAL_MS);
  }

  function armWatchdog() {
    clearTimeout(watchdog);
    watchdog = setTimeout(() => { if (!live) void connect(); }, RECONNECT_AFTER_MS);
  }

  function unwrap(message) { return message && message.payload ? message.payload : message; }

  function updatePresence() {
    if (!channel || !live) { presenceText.textContent = ""; return; }
    const people = Object.keys(channel.presenceState()).length;
    presenceText.textContent = people <= 1
      ? "só você aqui agora"
      : `${people} pessoas aqui agora`;
  }

  function handleStatus(status) {
    if (status === "SUBSCRIBED") {
      const away = lastLiveAt ? Date.now() - lastLiveAt : 0;
      live = true;
      lastLiveAt = Date.now();
      clearTimeout(watchdog);
      setStatus("live");
      void resync(away > 60000);
      try { channel.track({ at: Date.now() }); } catch (error) { /* presença é opcional */ }
    } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
      if (live) lastLiveAt = Date.now();
      live = false;
      setStatus(navigator.onLine === false ? "offline" : "reconnecting");
      updatePresence();
      armWatchdog();
    }
  }

  async function connect() {
    if (!await ensureClient()) {
      setStatus("polling");
      startPolling();
      return;
    }
    if (channel) { try { await client.removeChannel(channel); } catch (error) { /* já fechado */ } }
    channel = client.channel(CHANNEL, { config: { presence: { key: deviceId } } })
      .on("broadcast", { event: "INSERT" }, (message) => {
        const payload = unwrap(message);
        if (payload && accept(payload.new, { announce: true })) render();
      })
      .on("broadcast", { event: "DELETE" }, (message) => {
        const payload = unwrap(message);
        const id = payload && payload.old && Number(payload.old.id);
        if (!id) return;
        for (const [key, item] of messages) if (item.id === id) messages.delete(key);
        render({ keepScroll: !isNearBottom() });
      })
      .on("presence", { event: "sync" }, updatePresence)
      .subscribe(handleStatus);
    armWatchdog();
    startPolling();
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    if (isOpen() && isNearBottom()) clearUnread();
    void resync(false);
    if (!live) void connect();
  });
  window.addEventListener("online", () => { void resync(false); if (!live) void connect(); });
  window.addEventListener("offline", () => setStatus("offline"));

  // ---- Envio -------------------------------------------------------------------
  async function sendPending(message) {
    message.state = "sending";
    render({ forceBottom: true });
    try {
      const payload = await request("POST", API_URL, { clientId: message.clientId, name: message.name === "Alguém da turma" ? "" : message.name, body: message.body });
      accept(payload.message, { announce: false });
      render({ forceBottom: true });
    } catch (error) {
      const fatal = error instanceof HttpError && error.status >= 400 && error.status < 500 && error.status !== 429 && error.status !== 408;
      message.state = "failed";
      showFeedback(error instanceof HttpError ? error.message : "Sem conexão agora. A mensagem fica aqui até você tentar de novo.");
      if (fatal) { messages.delete(message.clientId); messageInput.value = message.body; autoGrow(); updateCounter(); }
      render({ keepScroll: false });
    }
  }

  composer.addEventListener("submit", (event) => {
    event.preventDefault();
    const body = messageInput.value.replace(/\r\n?/g, "\n").trim();
    if (!body) { showFeedback("Escreve alguma coisa antes de enviar."); messageInput.focus(); return; }
    if ([...body].length > MAX_LENGTH) { showFeedback(`Passou de ${MAX_LENGTH} caracteres. Encurta um pouco?`); return; }
    const name = nameInput.value.replace(/\s+/g, " ").trim().slice(0, 24) || "Alguém da turma";
    const clientId = uuid();
    rememberMine(clientId);
    const message = { clientId, id: 0, name, body, at: new Date().toISOString(), state: "sending", mine: true, sentAt: Date.now() };
    messages.set(clientId, message);
    messageInput.value = "";
    autoGrow();
    updateCounter();
    clearUnread();
    void sendPending(message);
    messageInput.focus();
  });

  // ---- Campo de texto -------------------------------------------------------------
  function autoGrow() {
    messageInput.style.height = "auto";
    messageInput.style.height = Math.min(messageInput.scrollHeight, 140) + "px";
  }
  function updateCounter() {
    const length = [...messageInput.value].length;
    counter.textContent = length >= MAX_LENGTH - 80 ? `${length}/${MAX_LENGTH}` : "";
    counter.classList.toggle("is-over", length > MAX_LENGTH);
  }
  messageInput.addEventListener("input", () => { autoGrow(); updateCounter(); });
  const hasKeyboard = matchMedia("(hover: hover) and (pointer: fine)").matches;
  if (!hasKeyboard) $("#composeHint").hidden = true;
  messageInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing && hasKeyboard) {
      event.preventDefault();
      composer.requestSubmit();
    }
  });
  nameInput.addEventListener("change", () => {
    userName = nameInput.value.replace(/\s+/g, " ").trim().slice(0, 24);
    nameInput.value = userName;
    if (!storageSet(NAME_KEY, userName)) showFeedback("O nome não pôde ser salvo neste aparelho.");
  });

  log.addEventListener("scroll", () => { if (isOpen() && isNearBottom() && unread) clearUnread(); }, { passive: true });
  jumpButton.addEventListener("click", () => { scrollToBottom(true); clearUnread(); messageInput.focus({ preventScroll: true }); });

  // ---- Abrir e fechar o painel -----------------------------------------------------------
  function openPanel() {
    panel.hidden = false;
    widget.classList.add("is-open");
    toggle.setAttribute("aria-expanded", "true");
    document.documentElement.classList.add("chat-open");
    syncViewport();
    scrollToBottom(false);
    clearUnread();
    if (!phone.matches) messageInput.focus({ preventScroll: true });
    else closeButton.focus({ preventScroll: true });
  }
  function closePanel(restoreFocus) {
    panel.hidden = true;
    widget.classList.remove("is-open");
    toggle.setAttribute("aria-expanded", "false");
    document.documentElement.classList.remove("chat-open");
    updateUnread();
    if (restoreFocus) toggle.focus({ preventScroll: true });
  }
  toggle.addEventListener("click", openPanel);
  closeButton.addEventListener("click", () => closePanel(true));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && isOpen()) { event.stopPropagation(); closePanel(true); }
  }, true);

  // No celular o teclado encolhe a área visível: o painel acompanha para o campo não ficar escondido.
  function syncViewport() {
    const viewport = window.visualViewport;
    panel.style.setProperty("--vvh", viewport && phone.matches ? `${Math.round(viewport.height)}px` : "100dvh");
    if (viewport && phone.matches && isOpen()) {
      panel.style.transform = viewport.offsetTop ? `translateY(${Math.round(viewport.offsetTop)}px)` : "";
    }
  }
  if (window.visualViewport) {
    visualViewport.addEventListener("resize", () => { const near = isNearBottom(); syncViewport(); if (near) scrollToBottom(false); });
    visualViewport.addEventListener("scroll", syncViewport);
  }

  // O botão só aparece na página das cartas (não no portão nem na carta).
  function syncWidgetVisibility() {
    const onHome = !homeView.hidden;
    widget.hidden = !onHome;
    if (!onHome && isOpen()) closePanel(false);
  }
  new MutationObserver(syncWidgetVisibility).observe(homeView, { attributes: true, attributeFilter: ["hidden"] });
  syncWidgetVisibility();

  // ---- Início -------------------------------------------------------------------------
  setStatus("connecting");
  const start = () => { void resync(true); void connect(); };
  if ("requestIdleCallback" in window) requestIdleCallback(start, { timeout: 2500 }); else setTimeout(start, 800);
})();
