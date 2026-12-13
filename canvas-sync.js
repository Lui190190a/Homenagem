/*
  Camada de rede do mural: API HTTP, fila de envio com retentativa e
  tempo real (Supabase Realtime). Não toca no desenho nem na interface;
  conversa com o resto por callbacks.
*/
(function (root) {
  "use strict";

  const API_URL = "/api/canvas";
  const REQUEST_TIMEOUT_MS = 15000;
  const POLL_INTERVAL_MS = 20000;
  const RECONNECT_AFTER_MS = 12000;
  const LONG_ABSENCE_MS = 30000;
  const FALLBACK_LIBRARY = "https://unpkg.com/@supabase/supabase-js@2";

  class HttpError extends Error {
    constructor(status, message, retryAfter) {
      super(message);
      this.status = status;
      this.retryAfter = retryAfter;
    }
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
      if (!response.ok) {
        const retryAfter = Number(response.headers.get("Retry-After")) || 0;
        throw new HttpError(response.status, payload.error || "Erro " + response.status, retryAfter);
      }
      return payload;
    } finally {
      clearTimeout(timer);
    }
  }

  // Erros que valem uma nova tentativa: rede, tempo esgotado, limite e 5xx.
  function isTransient(error) {
    if (!(error instanceof HttpError)) return true;
    return error.status === 408 || error.status === 429 || error.status >= 500;
  }

  function create(options) {
    const {
      ownerId, supabaseUrl, supabaseKey, channelName,
      getLatestId, onRows, onInsert, onDelete, onCursor, onLive, onClear, onStatus, onSaved, onSaveFailed, onPending
    } = options;

    // ---- Leitura -----------------------------------------------------------
    let loaded = false;
    let resyncing = null;
    let hiddenAt = 0;
    let lastLiveAt = 0;

    async function fetchRows(after) {
      const url = after > 0 ? API_URL + "?after=" + after : API_URL;
      const payload = await request("GET", url);
      if (!Array.isArray(payload.strokes)) throw new Error("Resposta inválida do mural");
      // Se a API ignorar "after", ela devolve tudo: nesse caso a lista é completa.
      return { rows: payload.strokes, full: !(after > 0) };
    }

    async function loadInitial() {
      const result = await fetchRows(0);
      onRows(result.rows, { full: true });
      loaded = true;
    }

    function resync({ full = false } = {}) {
      if (!loaded) return Promise.resolve();
      if (resyncing) return resyncing;
      const after = full ? 0 : getLatestId();
      resyncing = fetchRows(after)
        .then((result) => onRows(result.rows, { full: result.full }))
        .catch((error) => { console.warn("Mural: não foi possível atualizar agora.", error); })
        .finally(() => { resyncing = null; });
      return resyncing;
    }

    // ---- Fila de envio -----------------------------------------------------
    const outbox = [];
    let sending = false;
    let wake = null;

    function notifyPending() { onPending(outbox.length); }

    function save(action) {
      outbox.push(action);
      notifyPending();
      void pump();
    }

    function sleep(ms) {
      return new Promise((resolve) => {
        const timer = setTimeout(() => { wake = null; resolve(); }, ms);
        wake = () => { clearTimeout(timer); wake = null; resolve(); };
      });
    }

    async function pump() {
      if (sending) return;
      sending = true;
      let attempts = 0;
      while (outbox.length) {
        const action = outbox[0];
        try {
          const payload = await request("POST", API_URL, {
            clientId: action.client_id,
            ownerId,
            actionType: action.action_type,
            color: action.color,
            width: action.line_width,
            points: action.points
          });
          if (!payload.stroke) throw new Error("Resposta inválida do mural");
          outbox.shift();
          attempts = 0;
          notifyPending();
          onSaved(payload.stroke, action);
        } catch (error) {
          if (isTransient(error)) {
            attempts++;
            const base = error instanceof HttpError && error.retryAfter
              ? error.retryAfter * 1000
              : Math.min(20000, 1000 * 2 ** Math.min(attempts, 5));
            onStatus({ kind: "retry", rateLimited: error instanceof HttpError && error.status === 429 });
            await sleep(base);
          } else {
            outbox.shift();
            attempts = 0;
            notifyPending();
            onSaveFailed(action, error.message);
          }
        }
      }
      sending = false;
    }

    async function clearAll() {
      return request("DELETE", API_URL + "?all=1");
    }

    async function remove(clientId) {
      const query = new URLSearchParams({ clientId, ownerId });
      return request("DELETE", API_URL + "?" + query.toString());
    }

    root.addEventListener("online", () => {
      if (wake) wake();
      void resync();
      if (!live) connect();
    });

    // ---- Tempo real --------------------------------------------------------
    let client = null;
    let channel = null;
    let live = false;
    let watchdog = null;
    let reconnectDelay = 2000;
    let pollTimer = null;
    let libraryFailed = false;

    function emit(state) { onStatus({ kind: "state", state }); }

    function unwrap(message) { return message && message.payload ? message.payload : message; }

    function loadFallbackLibrary() {
      return new Promise((resolve) => {
        const script = document.createElement("script");
        const timer = setTimeout(() => resolve(false), 8000);
        script.src = FALLBACK_LIBRARY;
        script.onload = () => { clearTimeout(timer); resolve(Boolean(root.supabase && root.supabase.createClient)); };
        script.onerror = () => { clearTimeout(timer); resolve(false); };
        document.head.appendChild(script);
      });
    }

    async function ensureClient() {
      if (client) return true;
      if (root.CartasRealtime) { client = await root.CartasRealtime.get(); return Boolean(client); }
      if (!(root.supabase && typeof root.supabase.createClient === "function")) {
        if (libraryFailed || !await loadFallbackLibrary()) {
          libraryFailed = true;
          return false;
        }
      }
      client = root.supabase.createClient(supabaseUrl, supabaseKey, { realtime: { params: { eventsPerSecond: 40 } } });
      return true;
    }

    function startPolling() {
      if (pollTimer) return;
      pollTimer = setInterval(() => {
        if (!live && !document.hidden) void resync({ full: true });
      }, POLL_INTERVAL_MS);
    }

    function armWatchdog() {
      clearTimeout(watchdog);
      watchdog = setTimeout(() => {
        if (live) return;
        reconnectDelay = Math.min(60000, reconnectDelay * 2);
        void connect();
      }, RECONNECT_AFTER_MS);
    }

    function handleStatus(status) {
      if (status === "SUBSCRIBED") {
        const away = lastLiveAt ? Date.now() - lastLiveAt : 0;
        live = true;
        lastLiveAt = Date.now();
        reconnectDelay = 2000;
        clearTimeout(watchdog);
        emit("live");
        void resync({ full: away > LONG_ABSENCE_MS });
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        if (live) lastLiveAt = Date.now();
        live = false;
        emit(navigator.onLine === false ? "offline" : "reconnecting");
        armWatchdog();
      }
    }

    async function connect() {
      if (!await ensureClient()) {
        emit("no-realtime");
        startPolling();
        return;
      }
      if (channel) {
        try { await client.removeChannel(channel); } catch (error) { /* canal já encerrado */ }
      }
      channel = client.channel(channelName)
        .on("broadcast", { event: "INSERT" }, (message) => onInsert(unwrap(message)))
        .on("broadcast", { event: "DELETE" }, (message) => onDelete(unwrap(message)))
        .on("broadcast", { event: "CURSOR" }, (message) => onCursor(unwrap(message)))
        .on("broadcast", { event: "CLEAR" }, (message) => { if (onClear) onClear(unwrap(message)); })
        .on("broadcast", { event: "STROKE" }, (message) => { if (onLive) onLive(unwrap(message)); })
        .subscribe(handleStatus);
      armWatchdog();
      startPolling();
    }

    root.addEventListener("pagehide", () => { hiddenAt = Date.now(); });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        hiddenAt = Date.now();
        return;
      }
      const away = hiddenAt ? Date.now() - hiddenAt : 0;
      if (wake) wake();
      void resync({ full: away > LONG_ABSENCE_MS });
      if (!live) void connect();
    });

    // ---- Cursor dos outros -------------------------------------------------
    let pendingCursor = null;
    let cursorTimer = null;
    let lastCursorAt = 0;
    let lastRemoteSeen = 0;

    function noteRemoteActivity() { lastRemoteSeen = Date.now(); }

    function sendCursor(payload) {
      pendingCursor = payload;
      if (cursorTimer !== null) return;
      // Com mais gente por perto o cursor é enviado com mais frequência.
      const interval = Date.now() - lastRemoteSeen < 15000 ? 100 : 400;
      cursorTimer = setTimeout(flushCursor, Math.max(0, interval - (performance.now() - lastCursorAt)));
    }

    async function flushCursor() {
      cursorTimer = null;
      const payload = pendingCursor;
      pendingCursor = null;
      if (!payload || !channel || !live || document.hidden) return;
      lastCursorAt = performance.now();
      try { await channel.send({ type: "broadcast", event: "CURSOR", payload }); } catch (error) { /* cursor é descartável */ }
    }

    /** Pedaço de um traço em andamento. Quem chama controla a frequência; perder um pedaço não é grave. */
    async function sendLive(payload) {
      if (!channel || !live || document.hidden) return;
      try { await channel.send({ type: "broadcast", event: "STROKE", payload }); } catch (error) { /* o traço final chega pelo banco */ }
    }

    return {
      loadInitial, resync, save, remove, clearAll, sendCursor, sendLive, noteRemoteActivity,
      start: connect,
      get pending() { return outbox.length; }
    };
  }

  root.CanvasSync = { create, HttpError };
})(window);
