/*
  Cursores da turma pelo site.
  Quem quiser aparecer coloca o nome; os outros veem o cursor dessa pessoa,
  com o nome, passeando pela mesma página. Nada é guardado: a posição vai de
  um navegador a outro pelo Supabase Realtime (broadcast + presença) e some.

  Como a posição é entendida em telas diferentes:
  - Se o ponteiro está sobre uma parte marcada (data-cursor-anchor ou um
    cartão), enviamos "qual parte" e o ponto relativo a ela; assim o cursor cai
    no mesmo lugar mesmo com larguras diferentes.
  - Fora disso, enviamos a posição proporcional na página.
  Não enviamos nada sobre o portão e a carta (páginas pessoais), sobre o chat,
  nem sobre o quadro do mural (que tem os cursores dele).
*/
(() => {
  "use strict";

  const CHANNEL = "site:cursors";
  const NAME_KEY = "cartas-canvas-name"; // o mesmo nome do mural e do chat
  const TAB_KEY = "cartas-cursor-tab";   // um identificador por aba: duas abas do mesmo navegador também se enxergam
  const MODE_KEY = "cartas-cursor-mode"; // "on" (aparecer) | "off" (só olhar)
  const SKIP_KEY = "cartas-cursor-skip"; // não perguntar de novo nesta visita
  const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const ANCHOR_PATTERN = /^(card:)?[a-z0-9_-]{1,40}$/i;
  const MAX_NAME = 24;
  const MAX_CURSORS = 40;
  const IDLE_MS = 3000;     // cursor parado fica esmaecido
  const GONE_MS = 30000;    // e some depois disso
  const COLORS = ["#e5826a", "#4a3aa7", "#3fa77a", "#e8a02f", "#d8579c", "#2f8fd0"];

  const page = document.querySelector("#homeView") ? "home" : (document.querySelector("#sharedCanvas") ? "mural" : "site");
  const homeView = document.querySelector("#homeView");
  const touchOnly = !window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  function storageGet(key, area) { try { return (area || localStorage).getItem(key); } catch (error) { return null; } }
  function storageSet(key, value, area) { try { (area || localStorage).setItem(key, value); } catch (error) { /* sem armazenamento */ } }

  function ownerId() {
    const saved = storageGet(TAB_KEY, sessionStorage);
    if (saved && UUID_PATTERN.test(saved)) return saved;
    const created = window.crypto.randomUUID();
    storageSet(TAB_KEY, created, sessionStorage);
    return created;
  }
  const me = ownerId();

  function colorOf(owner) {
    let hash = 0;
    for (let i = 0; i < owner.length; i += 1) hash = (hash * 31 + owner.charCodeAt(i)) | 0;
    return COLORS[Math.abs(hash) % COLORS.length];
  }

  let name = (storageGet(NAME_KEY) || "").replace(/\s+/g, " ").trim().slice(0, MAX_NAME);
  let mode = storageGet(MODE_KEY) === "on" && name ? "on" : (storageGet(MODE_KEY) === "off" ? "off" : null);

  // ---------------------------------------------------------------- Camada de cursores
  const layer = document.createElement("div");
  layer.className = "site-cursors";
  layer.setAttribute("aria-hidden", "true");
  document.body.appendChild(layer);

  const remotes = new Map(); // owner -> { el, label, last, seen }
  let peers = 1;             // quantas pessoas estão com o cursor ligado (contando eu)

  function arrowSvg() {
    return '<svg class="site-cursor-arrow" viewBox="0 0 20 20" aria-hidden="true"><path d="M3 2l13 7-5.5 1.6L8 16z"/></svg>';
  }

  function removeRemote(owner) {
    const item = remotes.get(owner);
    if (item) item.el.remove();
    remotes.delete(owner);
  }

  function anchorElement(key) {
    if (!key) return null;
    try {
      if (key.startsWith("card:")) return document.querySelector(`[data-person-id="${CSS.escape(key.slice(5))}"]`);
      return document.querySelector(`[data-cursor-anchor="${CSS.escape(key)}"]`);
    } catch (error) { return null; }
  }

  /** Posição na página (px) para o que foi recebido, ou null se não dá para calcular. */
  function placeOf(p) {
    const docWidth = document.documentElement.scrollWidth;
    const el = anchorElement(p.a);
    if (el) {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) return { x: window.scrollX + rect.left + p.x * rect.width, y: window.scrollY + rect.top + p.y };
    }
    if (p.a) return null; // a parte marcada não existe aqui (por exemplo, outro layout): melhor não mostrar errado
    return { x: p.x * docWidth, y: p.y };
  }

  function position(owner) {
    const item = remotes.get(owner);
    if (!item) return;
    const spot = placeOf(item.last);
    if (!spot) { item.el.style.visibility = "hidden"; return; }
    const docWidth = document.documentElement.clientWidth;
    const docHeight = document.documentElement.scrollHeight;
    const x = Math.max(0, Math.min(spot.x, docWidth - 6));
    const y = Math.max(0, Math.min(spot.y, docHeight - 6));
    item.el.style.visibility = "";
    item.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    item.el.classList.toggle("is-flipped", x > docWidth - 190);
  }

  function showRemote(p) {
    let item = remotes.get(p.o);
    if (!item) {
      if (remotes.size >= MAX_CURSORS) return;
      const el = document.createElement("div");
      el.className = "site-cursor";
      el.style.setProperty("--c", colorOf(p.o));
      el.innerHTML = arrowSvg() + '<span class="site-cursor-label"></span>';
      layer.appendChild(el);
      item = { el, label: el.querySelector(".site-cursor-label"), last: p, seen: 0 };
      remotes.set(p.o, item);
      // Primeira posição sem deslizar do canto.
      item.last = p;
      position(p.o);
      el.getBoundingClientRect();
    }
    item.last = p;
    item.label.textContent = p.n;
    item.seen = Date.now();
    item.el.classList.remove("is-idle");
    position(p.o);
  }

  function readPayload(raw) {
    if (!raw || typeof raw !== "object" || typeof raw.o !== "string" || !UUID_PATTERN.test(raw.o) || raw.o === me) return null;
    if (raw.off === true) return { o: raw.o, off: true };
    const x = Number(raw.x);
    const y = Number(raw.y);
    const label = typeof raw.n === "string" ? raw.n.replace(/\s+/g, " ").trim().slice(0, MAX_NAME) : "";
    const anchor = typeof raw.a === "string" ? raw.a : "";
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < -0.5 || x > 1.5 || y < -2000 || y > 100000
      || (anchor && !ANCHOR_PATTERN.test(anchor)) || (raw.g !== "home" && raw.g !== "mural" && raw.g !== "site")) return null;
    return { o: raw.o, n: label || "Visitante", g: raw.g, a: anchor, x, y };
  }

  function onPosition(raw) {
    const p = readPayload(raw);
    if (!p) return;
    if (p.off || p.g !== page) { removeRemote(p.o); return; }
    if (page === "home" && homeView && homeView.hidden) { removeRemote(p.o); return; }
    showRemote(p);
  }

  setInterval(() => {
    const now = Date.now();
    for (const [owner, item] of remotes) {
      const age = now - item.seen;
      if (age > GONE_MS) removeRemote(owner);
      else item.el.classList.toggle("is-idle", age > IDLE_MS);
    }
  }, 1000);

  let reflow = 0;
  function reposition() {
    clearTimeout(reflow);
    reflow = setTimeout(() => { for (const owner of remotes.keys()) position(owner); }, 150);
  }
  window.addEventListener("resize", reposition);
  if ("ResizeObserver" in window) new ResizeObserver(reposition).observe(document.body);

  // Quando a pessoa sai de uma página para o portão, todos os cursores somem da tela dela.
  function clearRemotes() { for (const owner of Array.from(remotes.keys())) removeRemote(owner); }
  if (homeView) new MutationObserver(() => { if (homeView.hidden) { clearRemotes(); sendOff(); } }).observe(homeView, { attributes: true, attributeFilter: ["hidden"] });

  // ---------------------------------------------------------------- Rede
  let channel = null;
  let live = false;
  let failed = false;

  function presenceCount() {
    if (!channel) return 1;
    let total = 0;
    const state = channel.presenceState();
    for (const key of Object.keys(state)) if (key !== me || mode === "on") total += 1;
    return Math.max(1, total);
  }

  function updatePeers() {
    peers = presenceCount();
    for (const owner of Array.from(remotes.keys())) {
      // Quem saiu da presença some do quadro.
      if (!channel.presenceState()[owner]) removeRemote(owner);
    }
    renderPill();
  }

  async function connect() {
    if (!window.CartasRealtime) return;
    const client = await window.CartasRealtime.get();
    if (!client) return;
    channel = client.channel(CHANNEL, { config: { presence: { key: me }, broadcast: { self: false } } })
      .on("broadcast", { event: "POS" }, (message) => onPosition(message && message.payload ? message.payload : message))
      .on("presence", { event: "sync" }, updatePeers)
      .subscribe((status) => {
        if (status === "SUBSCRIBED") { live = true; failed = false; syncPresence(); updatePeers(); }
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") { live = false; failed = true; clearRemotes(); renderPill(); }
      });
  }

  function syncPresence() {
    if (!channel || !live) return;
    try {
      if (mode === "on") channel.track({ n: name, at: Date.now() });
      else channel.untrack();
    } catch (error) { /* presença é opcional */ }
  }

  // ---------------------------------------------------------------- Enviar o meu cursor
  const OFF_LIMITS = ".chat-widget, dialog, .cursor-pill, .canvas-board, .toast";
  let lastSent = 0;
  let timer = 0;
  let pending = null;
  let sentActive = false;

  const interval = () => Math.min(400, 80 + 40 * (peers - 1)); // com mais gente, menos mensagens por pessoa
  const sharing = () => mode === "on" && live && !document.hidden && peers > 1 && (!homeView || !homeView.hidden);

  function encode(event) {
    const target = event.target instanceof Element ? event.target : null;
    if (!target || target.closest(OFF_LIMITS)) return null;
    const anchor = target.closest("[data-cursor-anchor], [data-person-id]");
    let key = "";
    if (anchor) key = anchor.dataset.cursorAnchor || (anchor.dataset.personId ? "card:" + anchor.dataset.personId : "");
    if (key && !ANCHOR_PATTERN.test(key)) key = "";
    if (key) {
      const rect = anchor.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        return { o: me, n: name, g: page, a: key, x: Math.round(((event.clientX - rect.left) / rect.width) * 10000) / 10000, y: Math.round(event.clientY - rect.top) };
      }
    }
    const width = document.documentElement.scrollWidth;
    return { o: me, n: name, g: page, a: "", x: Math.round(((event.clientX + window.scrollX) / width) * 10000) / 10000, y: Math.round(event.clientY + window.scrollY) };
  }

  function send(payload) {
    if (!channel || !live) return;
    try { channel.send({ type: "broadcast", event: "POS", payload }); } catch (error) { /* o cursor é descartável */ }
  }

  function sendOff() {
    pending = null;
    if (!sentActive) return;
    sentActive = false;
    send({ o: me, off: true });
  }

  function flush() {
    timer = 0;
    const event = pending;
    pending = null;
    if (!event || !sharing()) return;
    const payload = encode(event);
    if (!payload) { sendOff(); return; }
    lastSent = performance.now();
    sentActive = true;
    send(payload);
  }

  function queuePosition(clientX, clientY, target) {
    if (mode !== "on") return;
    pending = { clientX, clientY, target };
    if (!timer) timer = setTimeout(flush, Math.max(0, interval() - (performance.now() - lastSent)));
  }

  document.addEventListener("pointermove", (event) => {
    if (event.pointerType === "touch") return; // o toque tem os eventos de toque, abaixo
    queuePosition(event.clientX, event.clientY, event.target);
  }, { passive: true });
  // No celular o cursor é o ponto em que o dedo encosta (enquanto rola ou toca).
  const onTouch = (event) => {
    const touch = event.touches && event.touches[0];
    if (touch) queuePosition(touch.clientX, touch.clientY, event.target);
  };
  document.addEventListener("touchstart", onTouch, { passive: true });
  document.addEventListener("touchmove", onTouch, { passive: true });
  document.documentElement.addEventListener("mouseleave", sendOff);
  document.addEventListener("visibilitychange", () => { if (document.hidden) sendOff(); });
  window.addEventListener("pagehide", sendOff);

  // ---------------------------------------------------------------- Pergunta e botão do canto
  let pill = null;
  let dialog = null;

  function renderPill() {
    if (!pill) return;
    const text = pill.querySelector(".cursor-pill-text");
    const count = pill.querySelector(".cursor-pill-count");
    pill.dataset.mode = mode === "on" ? "on" : "off";
    pill.style.setProperty("--c", colorOf(me));
    if (mode === "on") {
      text.textContent = name;
      count.textContent = failed ? "· sem conexão" : !live ? "· conectando…" : peers > 1 ? `· ${peers} online` : "· só você aqui";
      pill.setAttribute("aria-label", `Seu cursor aparece para a turma como ${name}. Clique para mudar.`);
    } else {
      text.textContent = "Aparecer pra turma";
      count.textContent = "";
      pill.setAttribute("aria-label", "Aparecer para a turma com o seu cursor");
    }
    pill.title = mode === "on" ? "Mudar o nome ou parar de aparecer" : "Mostrar o seu cursor para a turma";
  }

  function buildUi() {
    pill = document.createElement("button");
    pill.type = "button";
    pill.className = "cursor-pill";
    pill.innerHTML = '<span class="cursor-pill-dot" aria-hidden="true"></span><span class="cursor-pill-text"></span><span class="cursor-pill-count"></span>';
    pill.addEventListener("click", openDialog);
    document.body.appendChild(pill);

    dialog = document.createElement("dialog");
    dialog.className = "cursor-dialog";
    dialog.setAttribute("aria-labelledby", "cursorTitle");
    dialog.innerHTML = `
      <form method="dialog">
        <h2 id="cursorTitle">Como você quer aparecer?</h2>
        <p>A turma vai ver o seu nome junto do seu cursor enquanto você passeia pelo site, e você vê o deles. Nada disso fica salvo.</p>
        <label>Seu nome
          <input id="cursorName" type="text" maxlength="${MAX_NAME}" autocomplete="nickname" placeholder="Como te chamam?">
        </label>
        <div class="cursor-actions">
          <button type="button" class="cursor-no" id="cursorNo">Só olhar</button>
          <button type="submit" class="cursor-yes" id="cursorYes">Aparecer</button>
        </div>
        <p class="cursor-note">${touchOnly ? "No celular, o seu cursor aparece onde você encosta o dedo. " : ""}Dá pra mudar depois, no botão do canto. Em portão e cartas, ninguém vê o seu cursor.</p>
      </form>`;
    document.body.appendChild(dialog);
    const input = dialog.querySelector("#cursorName");
    dialog.querySelector("form").addEventListener("submit", (event) => {
      event.preventDefault();
      const value = input.value.replace(/\s+/g, " ").trim().slice(0, MAX_NAME);
      if (!value) { input.focus(); input.setCustomValidity("Escreve um nome"); input.reportValidity(); input.setCustomValidity(""); return; }
      name = value;
      mode = "on";
      storageSet(NAME_KEY, name);
      storageSet(MODE_KEY, "on");
      dialog.close();
      syncPresence();
      renderPill();
    });
    dialog.querySelector("#cursorNo").addEventListener("click", () => {
      mode = "off";
      storageSet(MODE_KEY, "off");
      dialog.close();
      if (channel && live) { sendOff(); syncPresence(); }
      updatePeersSafe();
      renderPill();
    });
    dialog.addEventListener("cancel", () => storageSet(SKIP_KEY, "1", sessionStorage)); // Esc: não insiste nesta visita
    renderPill();
  }

  function updatePeersSafe() { if (channel) updatePeers(); }

  function openDialog() {
    if (!dialog || dialog.open) return;
    dialog.querySelector("#cursorName").value = name;
    dialog.querySelector("#cursorNo").textContent = mode === "on" ? "Parar de aparecer" : "Só olhar";
    if (typeof dialog.showModal === "function") dialog.showModal();
    dialog.querySelector("#cursorName").focus();
  }

  function init() {
    buildUi();
    void connect();
    if (mode === null && storageGet(SKIP_KEY, sessionStorage) !== "1") {
      // Pergunta uma vez, logo que a página assenta (e só na página das cartas ou no mural).
      setTimeout(() => { if (mode === null && (!homeView || !homeView.hidden)) openDialog(); }, 1200);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
