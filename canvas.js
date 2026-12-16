/*
  Mural da turma — interface, desenho e histórico.
  A rede (API, fila de envio, tempo real) fica em canvas-sync.js e o balde
  de tinta em canvas-fill.js.

  Como o quadro funciona:
  - Toda ação (traço ou preenchimento) é guardada na lista `actions`.
  - O quadro é pintado em uma tela escondida (`base`) e copiado para a tela
    visível. Ações novas só são acrescentadas; se a ordem mudar (ação que
    chegou fora de ordem, desfazer, redimensionar) a tela escondida é
    refeita a partir da lista, sem piscar.
*/
(() => {
  "use strict";

  // ===== 1. Constantes =====================================================
  const SUPABASE_URL = "https://pvhvqqaaoohgotvasjcy.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_Oimre__QlzQQA8WMg2yR4Q_ZealTRzH";
  const REALTIME_CHANNEL = "canvas:shared";
  const BOARD_COLOR = "#f5eedc"; // a borracha pinta com esta cor; os traços salvos dependem dela
  const MAX_POINTS = 500;
  const MAX_NAME_LENGTH = 24;
  const FILL_EDGE_TOLERANCE = 80;
  const UNDO_HISTORY_LIMIT = 3;
  const LIVE_SEND_MS = 80;        // de quanto em quanto tempo o traço em andamento é enviado
  const LIVE_CHUNK_POINTS = 50;   // pontos por mensagem
  const MAX_LIVE_POINTS = 1500;   // limite de um traço ao vivo recebido
  const MAX_LIVE_STROKES = 24;    // traços ao vivo de outras pessoas ao mesmo tempo
  const LIVE_TTL_MS = 4000;       // some se parar de chegar (e o traço final não vier)
  const MIN_STEP_CSS_PX = 0.6;
  const RESIZE_DEBOUNCE_MS = 150;
  const OWNER_KEY = "cartas-canvas-owner";
  const UNDO_KEY = "cartas-canvas-undo-history";
  const NAME_KEY = "cartas-canvas-name";
  const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const HEX_PATTERN = /^#[0-9a-f]{6}$/i;
  const TOOL_LABELS = { pen: "Caneta", eraser: "Borracha", bucket: "Balde" };

  // ===== 2. Elementos ======================================================
  const $ = (selector) => document.querySelector(selector);
  const canvas = $("#sharedCanvas");
  const view = canvas.getContext("2d", { alpha: false });
  const workspace = $(".canvas-workspace");
  const board = $(".canvas-board");
  const connectionStatus = $("#connectionStatus");
  const statusText = $("#statusText");
  const feedback = $("#canvasFeedback");
  const emptyHint = $("#emptyHint");
  const colorInput = $("#strokeColor");
  const widthInput = $("#strokeWidth");
  const widthValue = $("#widthValue");
  const displayName = $("#displayName");
  const cursorLayer = $("#cursorLayer");
  const pointerCursor = $("#pointerCursor");
  const pointerCursorLabel = pointerCursor.querySelector(".drawing-cursor-label");
  const brushStatus = $("#brushStatus");
  const brushSwatch = $("#brushSwatch");
  const keyboardCursor = $("#keyboardCursor");
  const keyboardPosition = $("#keyboardPosition");
  const undoButton = $("#undoButton");
  const redoButton = $("#redoButton");
  const expandButton = $("#expandButton");
  const toolButtons = { pen: $("#penTool"), eraser: $("#eraserTool"), bucket: $("#bucketTool") };

  // ===== 3. Identidade neste aparelho ======================================
  function storageGet(key) {
    try { return window.localStorage.getItem(key); } catch (error) { return null; }
  }

  function storageSet(key, value) {
    try { window.localStorage.setItem(key, value); return true; } catch (error) { return false; }
  }

  function loadOwnerId() {
    const saved = storageGet(OWNER_KEY);
    if (saved && UUID_PATTERN.test(saved)) return saved;
    const created = window.crypto.randomUUID();
    storageSet(OWNER_KEY, created);
    return created;
  }

  const ownerId = loadOwnerId();
  let userName = (storageGet(NAME_KEY) || "").trim().slice(0, MAX_NAME_LENGTH);
  displayName.value = userName;

  // Histórico de "desfazer": ids das últimas ações deste aparelho.
  const undoStorageKey = UNDO_KEY + ":" + ownerId;
  let undoHistory = [];
  let undoNeedsBootstrap = false;
  const redoStack = [];
  let historyBusy = false;

  (function loadUndoHistory() {
    const stored = storageGet(undoStorageKey);
    if (stored === null) { undoNeedsBootstrap = true; return; }
    try {
      const saved = JSON.parse(stored);
      if (Array.isArray(saved)) {
        undoHistory = saved.filter((id) => typeof id === "string" && UUID_PATTERN.test(id)).slice(-UNDO_HISTORY_LIMIT);
      }
    } catch (error) { undoNeedsBootstrap = true; }
  })();

  function saveUndoHistory() { storageSet(undoStorageKey, JSON.stringify(undoHistory)); }

  function recordUndo(clientId) {
    undoHistory = undoHistory.filter((id) => id !== clientId).concat(clientId).slice(-UNDO_HISTORY_LIMIT);
    saveUndoHistory();
    updateHistoryButtons();
  }

  function forgetUndo(clientId) {
    if (!undoHistory.includes(clientId)) return;
    undoHistory = undoHistory.filter((id) => id !== clientId);
    saveUndoHistory();
  }

  function undoCandidate() {
    for (let i = undoHistory.length - 1; i >= 0; i--) {
      const action = actions.get(undoHistory[i]);
      if (action && action.owner_id === ownerId && action.id !== null) return action;
    }
    return null;
  }

  // ===== 4. Lista de ações =================================================
  const actions = new Map(); // chave (client_id) -> ação
  const keyById = new Map(); // id do banco -> chave
  const pendingDeletes = new Set(); // desfazeres em andamento
  let latestId = 0;

  const keyOf = (action) => action.client_id || "id:" + action.id;

  function normalizeAction(row) {
    if (!row || typeof row !== "object") return null;
    const width = Number(row.line_width ?? row.width);
    const points = row.points;
    const type = row.action_type === undefined ? "stroke" : row.action_type;
    if ((type !== "stroke" && type !== "fill")
      || typeof row.color !== "string" || !HEX_PATTERN.test(row.color)
      || !Number.isInteger(width) || width < 1 || width > 32
      || !Array.isArray(points) || points.length < 1 || points.length > MAX_POINTS
      || (type === "fill" && points.length !== 1)
      || !points.every((p) => Array.isArray(p) && p.length === 2
        && Number.isFinite(p[0]) && Number.isFinite(p[1]) && p[0] >= 0 && p[0] <= 1 && p[1] >= 0 && p[1] <= 1)) return null;
    return {
      id: row.id === undefined || row.id === null ? null : Number(row.id),
      client_id: typeof row.client_id === "string" ? row.client_id : "",
      owner_id: typeof row.owner_id === "string" ? row.owner_id : "",
      action_type: type,
      color: row.color.toLowerCase(),
      line_width: width,
      points
    };
  }

  /** Insere ou atualiza uma ação. Devolve { action, isNew, promoted } ou null. */
  function ingest(row) {
    const action = normalizeAction(row);
    if (!action) return null;
    const key = keyOf(action);
    if (pendingDeletes.has(key)) return null;
    const existing = actions.get(key);
    const promoted = Boolean(existing && existing.id === null && action.id !== null);
    if (existing && !promoted) return { action: existing, isNew: false, promoted: false };
    actions.set(key, action);
    if (action.id !== null) {
      keyById.set(action.id, key);
      latestId = Math.max(latestId, action.id);
    }
    return { action, isNew: !existing, promoted };
  }

  function removeAction(row) {
    if (!row) return null;
    const id = row.id === undefined || row.id === null ? null : Number(row.id);
    const key = (typeof row.client_id === "string" && actions.has(row.client_id) && row.client_id)
      || (id !== null && keyById.get(id)) || null;
    if (!key) return null;
    const action = actions.get(key);
    actions.delete(key);
    if (action.id !== null) keyById.delete(action.id);
    return action;
  }

  /** Ações já salvas por id, depois as que ainda aguardam envio. */
  function orderedActions() {
    const saved = [];
    const pending = [];
    for (const action of actions.values()) (action.id === null ? pending : saved).push(action);
    saved.sort((a, b) => a.id - b.id);
    return saved.concat(pending);
  }

  // ===== 5. Quadro =========================================================
  const TAU = Math.PI * 2;

  function makeSurface() {
    const element = document.createElement("canvas");
    return { canvas: element, ctx: element.getContext("2d", { alpha: false, willReadFrequently: true }) };
  }

  let base = makeSurface(); // o que já foi desenhado
  let spare = makeSurface(); // onde o quadro é refeito antes de trocar
  let dims = null; // medidas do quadro atual
  let targetDims = null; // medidas desejadas (muda ao redimensionar)
  let applied = []; // chaves, na ordem em que foram desenhadas em `base`
  let appliedSet = new Set();
  let currentStroke = null;
  let liveFrom = 0;
  let liveReset = false;
  let liveFrame = 0;

  function measure() {
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(1, rect.width);
    const cssH = Math.max(1, rect.height);
    const weak = (navigator.deviceMemory && navigator.deviceMemory <= 2)
      || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2);
    const mobile = window.matchMedia("(max-width: 760px)").matches;
    const budget = weak ? 750000 : (mobile ? 1200000 : 2200000);
    const ratio = Math.min(window.devicePixelRatio || 1, 1.75, Math.sqrt(budget / (cssW * cssH)));
    const w = Math.max(1, Math.round(cssW * ratio));
    const h = Math.max(1, Math.round(cssH * ratio));
    return { cssW, cssH, w, h, ratio: w / cssW };
  }

  const similar = (a, b) => Math.abs(a - b) / b < 0.04;

  function drawStroke(ctx, d, action) {
    const p = action.points;
    if (!p.length) return;
    const width = action.line_width * d.ratio;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = action.color;
    ctx.fillStyle = action.color;
    ctx.beginPath();
    if (p.length === 1) {
      ctx.arc(p[0][0] * d.w, p[0][1] * d.h, width / 2, 0, TAU);
      ctx.fill();
      return;
    }
    ctx.lineWidth = width;
    ctx.moveTo(p[0][0] * d.w, p[0][1] * d.h);
    for (let i = 1; i < p.length; i++) ctx.lineTo(p[i][0] * d.w, p[i][1] * d.h);
    ctx.stroke();
  }

  function parseColor(hex) {
    return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
  }

  async function drawFill(surface, d, action) {
    if (!window.CanvasFill) return;
    const x = Math.min(d.w - 1, Math.floor(action.points[0][0] * d.w));
    const y = Math.min(d.h - 1, Math.floor(action.points[0][1] * d.h));
    for (let attempt = 0; attempt < 2; attempt++) {
      const image = surface.ctx.getImageData(0, 0, d.w, d.h);
      const result = await window.CanvasFill.fill(image, x, y, parseColor(action.color), FILL_EDGE_TOLERANCE);
      if (result.retry) continue; // o Worker falhou; tenta de novo na própria página
      if (result.changed) surface.ctx.putImageData(result.imageData, 0, 0);
      return;
    }
  }

  async function drawAction(surface, d, action) {
    if (action.action_type === "fill") await drawFill(surface, d, action);
    else drawStroke(surface.ctx, d, action);
  }

  /** Copia a tela escondida para a visível e acrescenta o que ainda não entrou nela. */
  function present() {
    if (!dims) return;
    view.drawImage(base.canvas, 0, 0);
    for (const action of actions.values()) {
      if (action.id === null && action.action_type === "stroke" && !appliedSet.has(keyOf(action))) drawStroke(view, dims, action);
    }
    for (const live of liveStrokes.values()) {
      drawStroke(view, dims, live);
      live.drawnTo = live.points.length;
    }
    if (currentStroke) drawStroke(view, dims, currentStroke);
    liveFrom = currentStroke ? currentStroke.points.length - 1 : 0;
    liveReset = false;
  }

  async function rebuild(list, d) {
    const surface = spare;
    if (surface.canvas.width !== d.w || surface.canvas.height !== d.h) {
      surface.canvas.width = d.w;
      surface.canvas.height = d.h;
    }
    surface.ctx.fillStyle = BOARD_COLOR;
    surface.ctx.fillRect(0, 0, d.w, d.h);
    const keys = [];
    for (const action of list) {
      await drawAction(surface, d, action);
      keys.push(keyOf(action));
    }
    spare = base;
    base = surface;
    dims = d;
    applied = keys;
    appliedSet = new Set(keys);
    if (canvas.width !== d.w || canvas.height !== d.h) {
      canvas.width = d.w;
      canvas.height = d.h;
    }
  }

  const isPrefix = (prefix, list) => prefix.length <= list.length && prefix.every((key, i) => key === keyOf(list[i]));

  let syncDirty = false;
  let syncRunning = false;
  let busyTimer = 0;

  /** Leva o quadro até o estado da lista de ações. Uma execução por vez. */
  function requestSync() {
    syncDirty = true;
    if (!syncRunning) void runSync();
    updateEmptyHint();
    updateHistoryButtons();
  }

  async function runSync() {
    syncRunning = true;
    clearTimeout(busyTimer);
    busyTimer = setTimeout(() => showFeedback("Atualizando o quadro…"), 500);
    try {
      while (syncDirty) {
        syncDirty = false;
        const list = orderedActions();
        const wanted = targetDims || dims || measure();
        if (dims && similar(wanted.w, dims.w) && similar(wanted.h, dims.h) && isPrefix(applied, list)) {
          for (let i = applied.length; i < list.length; i++) {
            await drawAction(base, dims, list[i]);
            applied.push(keyOf(list[i]));
            appliedSet.add(keyOf(list[i]));
          }
        } else {
          await rebuild(list, wanted);
        }
        present();
      }
    } catch (error) {
      console.error("Mural: falha ao desenhar o quadro.", error);
      showFeedback("Não foi possível desenhar o quadro neste aparelho.");
    } finally {
      clearTimeout(busyTimer);
      if (feedback.textContent === "Atualizando o quadro…") showFeedback("");
      syncRunning = false;
    }
  }

  let resizeTimer = 0;
  function scheduleResize() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      targetDims = measure();
      if (dims && similar(targetDims.w, dims.w) && similar(targetDims.h, dims.h)) return;
      requestSync();
    }, RESIZE_DEBOUNCE_MS);
  }

  // ----- Desenho ao vivo (o traço que está sendo feito agora) -----
  function flushLive() {
    liveFrame = 0;
    if (!currentStroke || !dims) return;
    if (liveReset) { present(); return; }
    const p = currentStroke.points;
    if (p.length - 1 <= liveFrom) return;
    view.lineCap = "round";
    view.lineJoin = "round";
    view.strokeStyle = currentStroke.color;
    view.lineWidth = currentStroke.line_width * dims.ratio;
    view.beginPath();
    view.moveTo(p[liveFrom][0] * dims.w, p[liveFrom][1] * dims.h);
    for (let i = liveFrom + 1; i < p.length; i++) view.lineTo(p[i][0] * dims.w, p[i][1] * dims.h);
    view.stroke();
    liveFrom = p.length - 1;
  }

  function queueLive() {
    if (!liveFrame) liveFrame = window.requestAnimationFrame(flushLive);
  }

  function appendPoint(stroke, point) {
    const last = stroke.points[stroke.points.length - 1];
    const step = Math.hypot((point[0] - last[0]) * dims.cssW, (point[1] - last[1]) * dims.cssH);
    if (step < MIN_STEP_CSS_PX) return;
    if (stroke.points.length >= MAX_POINTS) {
      const kept = [stroke.points[0]];
      for (let i = 2; i < stroke.points.length - 1; i += 2) kept.push(stroke.points[i]);
      kept.push(stroke.points[stroke.points.length - 1]);
      stroke.points = kept;
      liveReset = true;
    }
    stroke.points.push(point);
    if (stroke === currentStroke) liveAdd(point);
    queueLive();
  }

  // ===== 6. Rede ===========================================================
  let connection = "connecting";
  let pendingShown = 0;
  let pendingTimer = 0;
  let firstLoadDone = false;

  const STATUS_TEXT = {
    connecting: ["connecting", "Conectando ao mural…"],
    live: ["connected", "Conectado · ao vivo"],
    reconnecting: ["connecting", "Reconectando ao mural…"],
    offline: ["error", "Sem internet"],
    "no-realtime": ["error", "Sem tempo real · atualizando a cada 20 s"]
  };

  function renderStatus() {
    const [state, text] = STATUS_TEXT[connection] || STATUS_TEXT.connecting;
    connectionStatus.dataset.state = state;
    statusText.textContent = pendingShown > 0
      ? text + " · " + pendingShown + (pendingShown === 1 ? " traço a enviar" : " traços a enviar")
      : text;
  }

  const sync = window.CanvasSync.create({
    ownerId,
    supabaseUrl: SUPABASE_URL,
    supabaseKey: SUPABASE_PUBLISHABLE_KEY,
    channelName: REALTIME_CHANNEL,
    getLatestId: () => latestId,
    onRows: handleRows,
    onInsert: (payload) => adoptRemote(payload && payload.new),
    onDelete: (payload) => dropRemote(payload && payload.old),
    onCursor: handleRemoteCursor,
    onLive: handleRemoteStroke,
    onClear: () => wipeBoard(false),
    onSaved: (row) => adoptRemote(row),
    onSaveFailed: (action, message) => {
      removeAction(action);
      requestSync();
      showFeedback(message || "Não foi possível salvar a ação.");
    },
    onPending: (count) => {
      clearTimeout(pendingTimer);
      if (count === 0) {
        pendingShown = 0;
        renderStatus();
        return;
      }
      // Só avisa se o envio demorar; senão o leitor de tela anunciaria cada traço.
      pendingTimer = setTimeout(() => { pendingShown = sync.pending; renderStatus(); }, 3000);
    },
    onStatus: (event) => {
      if (event.kind === "state") {
        connection = event.state;
        renderStatus();
      } else if (event.kind === "retry") {
        showFeedback(event.rateLimited
          ? "Quanto traço de uma vez! Eles chegam ao mural em instantes."
          : "Sem conexão agora. Seus traços ficam guardados e vão pro mural quando a internet voltar.");
      }
    }
  });

  function handleRows(rows, { full }) {
    const incoming = rows.map(normalizeAction).filter(Boolean);
    if (full) {
      const live = new Set(incoming.map(keyOf));
      for (const action of Array.from(actions.values())) {
        if (action.id !== null && !live.has(keyOf(action))) {
          removeAction(action);
          forgetUndo(action.client_id);
        }
      }
    }
    for (const row of incoming) {
      const result = ingest(row);
      if (result && firstLoadDone && (result.isNew || result.promoted) && result.action.owner_id === ownerId) {
        recordUndo(result.action.client_id);
      }
    }
    if (!firstLoadDone) {
      firstLoadDone = true;
      reconcileUndoHistory();
    }
    requestSync();
  }

  function reconcileUndoHistory() {
    const mine = orderedActions().filter((a) => a.owner_id === ownerId && a.id !== null);
    if (undoNeedsBootstrap) {
      undoHistory = mine.slice(-UNDO_HISTORY_LIMIT).map((a) => a.client_id);
      undoNeedsBootstrap = false;
    } else {
      const available = new Set(mine.map((a) => a.client_id));
      undoHistory = undoHistory.filter((id) => available.has(id));
    }
    saveUndoHistory();
    updateHistoryButtons();
  }

  function adoptRemote(row) {
    if (row && typeof row.client_id === "string") liveStrokes.delete(row.client_id); // o traço final chegou
    const result = ingest(row);
    if (!result) return;
    if ((result.isNew || result.promoted) && result.action.owner_id === ownerId && result.action.id !== null) {
      recordUndo(result.action.client_id);
    }
    if (result.isNew || result.promoted) requestSync();
  }

  function dropRemote(row) {
    const removed = removeAction(row);
    if (!removed) return;
    forgetUndo(removed.client_id);
    requestSync();
  }

  async function loadFirstTime() {
    for (let attempt = 0; ; attempt++) {
      try {
        await sync.loadInitial();
        return;
      } catch (error) {
        console.warn("Mural: não foi possível carregar os desenhos.", error);
        showFeedback("Não foi possível carregar os desenhos. Tentando de novo…");
        await new Promise((resolve) => setTimeout(resolve, Math.min(30000, 2000 * 2 ** attempt)));
      }
    }
  }

  // ----- Apagar o quadro inteiro -----
  const clearButton = $("#clearButton");
  const clearDialog = $("#clearDialog");
  const clearConfirm = $("#clearConfirm");
  let lastWipeAt = 0;

  /** Esvazia o quadro aqui. `mine` diz se fui eu quem apagou (muda só o aviso). */
  function wipeBoard(mine) {
    if (Date.now() - lastWipeAt < 4000) return; // a resposta e o aviso do tempo real chegam juntos
    lastWipeAt = Date.now();
    actions.clear();
    keyById.clear();
    redoStack.length = 0;
    undoHistory = [];
    saveUndoHistory();
    for (const id of Array.from(liveStrokes.keys())) liveStrokes.delete(id);
    clearInterval(liveSweep);
    liveSweep = 0;
    updateHistoryButtons();
    updateEmptyHint();
    requestSync();
    showFeedback(mine ? "Você apagou o quadro." : "Alguém apagou o quadro.");
  }

  async function clearEverything() {
    clearButton.disabled = true;
    try {
      await sync.clearAll();
      wipeBoard(true);
    } catch (error) {
      showFeedback(error && error.message && error.status ? error.message : "Não deu pra apagar o quadro agora. Tenta de novo.");
    } finally {
      clearButton.disabled = false;
    }
  }

  clearButton.addEventListener("click", () => {
    if (typeof clearDialog.showModal === "function") clearDialog.showModal();
    else if (window.confirm("Apagar o quadro inteiro, para todo mundo? Não dá pra desfazer.")) void clearEverything();
  });
  clearConfirm.addEventListener("click", () => { clearDialog.close(); void clearEverything(); });

  // ----- Traços dos outros, enquanto são desenhados -----
  const liveStrokes = new Map(); // client_id -> { owner, color, line_width, points, lastSeen, drawnTo, broken }
  let liveFrameRemote = 0;
  let liveSweep = 0;

  function dropLive(id) {
    if (!liveStrokes.delete(id)) return;
    if (dims) present();
    if (!liveStrokes.size) { clearInterval(liveSweep); liveSweep = 0; }
  }

  function drawRemoteLive() {
    liveFrameRemote = 0;
    if (!dims) return;
    for (const live of liveStrokes.values()) {
      const from = Math.max(0, live.drawnTo - 1);
      if (live.points.length <= live.drawnTo || live.points.length - from < 1) continue;
      drawStroke(view, dims, { points: live.points.slice(from), color: live.color, line_width: live.line_width });
      live.drawnTo = live.points.length;
    }
  }

  function handleRemoteStroke(payload) {
    if (!payload || typeof payload.ownerId !== "string" || payload.ownerId === ownerId
      || typeof payload.strokeId !== "string" || !UUID_PATTERN.test(payload.strokeId)) return;
    sync.noteRemoteActivity();
    const id = payload.strokeId;
    if (payload.cancel === true) { dropLive(id); return; }
    const saved = actions.get(id);
    if (saved && saved.id !== null) return; // o traço final já chegou
    const width = Number(payload.width);
    const from = Number(payload.from);
    const points = payload.points;
    if (typeof payload.color !== "string" || !HEX_PATTERN.test(payload.color)
      || !Number.isInteger(width) || width < 1 || width > 32
      || !Number.isInteger(from) || from < 0 || !Array.isArray(points) || points.length > LIVE_CHUNK_POINTS
      || !points.every((p) => Array.isArray(p) && p.length === 2
        && Number.isFinite(p[0]) && Number.isFinite(p[1]) && p[0] >= 0 && p[0] <= 1 && p[1] >= 0 && p[1] <= 1)) return;

    let live = liveStrokes.get(id);
    if (!live) {
      if (from !== 0 || !points.length) return; // perdemos o começo: espera o traço final
      for (const [other, item] of liveStrokes) if (item.owner === payload.ownerId) dropLive(other); // um por pessoa
      if (liveStrokes.size >= MAX_LIVE_STROKES) return;
      live = { owner: payload.ownerId, color: payload.color.toLowerCase(), line_width: width, points: [], lastSeen: 0, drawnTo: 0, broken: false };
      liveStrokes.set(id, live);
      if (!liveSweep) {
        liveSweep = setInterval(() => {
          const now = Date.now();
          for (const [key, item] of liveStrokes) if (now - item.lastSeen > LIVE_TTL_MS) dropLive(key);
        }, 1000);
      }
    }
    live.lastSeen = Date.now();
    if (live.broken) return;
    if (from > live.points.length) { live.broken = true; return; } // faltou um pedaço
    const fresh = points.slice(live.points.length - from);
    if (live.points.length + fresh.length > MAX_LIVE_POINTS) { live.broken = true; return; }
    for (const p of fresh) live.points.push(p);
    if (fresh.length) {
      // O cursor de quem desenha acompanha a ponta do traço.
      const tip = fresh[fresh.length - 1];
      handleRemoteCursor({ ownerId: payload.ownerId, name: payload.name, x: tip[0], y: tip[1], color: live.color, active: true });
    }
    if (fresh.length && !liveFrameRemote) liveFrameRemote = window.requestAnimationFrame(drawRemoteLive);
  }

  // ----- O meu traço, enviado aos poucos enquanto desenho -----
  let liveOut = null; // { id, color, width, sent, buffer, timer }
  const round4 = (p) => [Math.round(p[0] * 10000) / 10000, Math.round(p[1] * 10000) / 10000];

  function liveStart(stroke) {
    liveOut = { id: stroke.client_id, color: stroke.color, width: stroke.line_width, sent: 0, buffer: [stroke.points[0]], timer: 0 };
    liveSchedule();
  }

  function liveAdd(point) {
    if (!liveOut) return;
    liveOut.buffer.push(point);
    liveSchedule();
  }

  function liveSchedule() {
    if (liveOut && !liveOut.timer) liveOut.timer = setTimeout(() => liveFlush(false, false), LIVE_SEND_MS);
  }

  function liveFlush(end, cancel) {
    const out = liveOut;
    if (!out) return;
    clearTimeout(out.timer);
    out.timer = 0;
    if (end || cancel) liveOut = null;
    do {
      const chunk = out.buffer.splice(0, LIVE_CHUNK_POINTS).map(round4);
      const last = !out.buffer.length;
      if (!chunk.length && !(last && (end || cancel))) break;
      if (out.sent + chunk.length <= MAX_LIVE_POINTS || cancel) {
        sync.sendLive({
          ownerId, name: userName || "Visitante", strokeId: out.id, color: out.color, width: out.width, from: out.sent, points: chunk,
          end: end && last, cancel: cancel && last
        });
      }
      out.sent += chunk.length;
    } while (out.buffer.length);
  }

  // ----- Cursores dos outros -----
  const remoteCursors = new Map();
  let cursorSweep = 0;

  function removeRemoteCursor(owner) {
    const cursor = remoteCursors.get(owner);
    if (cursor) cursor.element.remove();
    remoteCursors.delete(owner);
    if (!remoteCursors.size) { clearInterval(cursorSweep); cursorSweep = 0; }
  }

  function handleRemoteCursor(payload) {
    if (!payload || typeof payload.ownerId !== "string" || payload.ownerId === ownerId) return;
    sync.noteRemoteActivity();
    if (payload.active !== true) { removeRemoteCursor(payload.ownerId); return; }
    if (!Number.isFinite(payload.x) || !Number.isFinite(payload.y)
      || payload.x < 0 || payload.x > 1 || payload.y < 0 || payload.y > 1) return;
    let cursor = remoteCursors.get(payload.ownerId);
    if (!cursor) {
      const element = document.createElement("div");
      element.className = "remote-cursor";
      element.innerHTML = '<span class="remote-cursor-arrow" aria-hidden="true"><svg class="remote-cursor-shape" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4.037 4.688a.495.495 0 0 1 .651-.651l16 6.5a.5.5 0 0 1-.063.947l-6.124 1.58a2 2 0 0 0-1.438 1.435l-1.579 6.126a.5.5 0 0 1-.947.063z"/></svg></span><span class="remote-cursor-label"></span>';
      cursor = { element, label: element.querySelector(".remote-cursor-label"), lastSeen: 0 };
      cursorLayer.appendChild(element);
      remoteCursors.set(payload.ownerId, cursor);
      if (!cursorSweep) {
        cursorSweep = setInterval(() => {
          const now = Date.now();
          for (const [owner, item] of remoteCursors) if (now - item.lastSeen > 5000) removeRemoteCursor(owner);
        }, 1500);
      }
    }
    const name = typeof payload.name === "string" ? payload.name.trim().slice(0, MAX_NAME_LENGTH) : "";
    cursor.label.textContent = name || "Visitante";
    cursor.element.style.left = payload.x * 100 + "%";
    cursor.element.style.top = payload.y * 100 + "%";
    cursor.element.style.setProperty("--cursor-color", HEX_PATTERN.test(payload.color) ? payload.color : "#f5c08f");
    cursor.lastSeen = Date.now();
  }

  function broadcastCursor(point, active) {
    sync.sendCursor({
      ownerId,
      name: userName || "Visitante",
      x: point[0],
      y: point[1],
      color: tool === "eraser" ? BOARD_COLOR : colorInput.value,
      active
    });
  }

  // ===== 7. Ações do usuário ===============================================
  let tool = "pen";

  function newAction(type, points) {
    return {
      id: null,
      client_id: window.crypto.randomUUID(),
      owner_id: ownerId,
      action_type: type,
      color: type === "stroke" && tool === "eraser" ? BOARD_COLOR : colorInput.value,
      line_width: Number(widthInput.value),
      points
    };
  }

  function submit(action) {
    ingest(action);
    sync.save(actions.get(keyOf(action)));
    requestSync();
  }

  function fillAt(point) {
    redoStack.length = 0;
    submit(newAction("fill", [point]));
    showFeedback("Preenchendo área…");
  }

  function beginStroke(point) {
    if (!dims) return;
    currentStroke = newAction("stroke", [point]);
    liveStart(currentStroke);
    liveFrom = 0;
    drawStroke(view, dims, currentStroke);
    updateEmptyHint();
  }

  function finishStroke({ discard = false } = {}) {
    const stroke = currentStroke;
    if (!stroke) return;
    currentStroke = null;
    if (liveFrame) { window.cancelAnimationFrame(liveFrame); liveFrame = 0; }
    liveFlush(!discard, discard);
    if (discard) {
      present();
      updateEmptyHint();
      return;
    }
    redoStack.length = 0;
    // Os pontos são arredondados só aqui, para o JSON enviado ficar pequeno.
    stroke.points = stroke.points.map((p) => [Math.round(p[0] * 10000) / 10000, Math.round(p[1] * 10000) / 10000]);
    submit(stroke);
  }

  async function undoLast() {
    if (historyBusy) return;
    const action = undoCandidate();
    if (!action) return;
    historyBusy = true;
    updateHistoryButtons();
    const key = keyOf(action);
    pendingDeletes.add(key);
    removeAction(action);
    requestSync();
    try {
      await sync.remove(action.client_id);
      forgetUndo(action.client_id);
      redoStack.push(action);
      if (redoStack.length > UNDO_HISTORY_LIMIT) redoStack.shift();
      showFeedback("Ação desfeita.");
    } catch (error) {
      if (error && error.status === 404) {
        forgetUndo(action.client_id);
        showFeedback("Essa ação já não existe no mural.");
      } else {
        pendingDeletes.delete(key);
        ingest(action);
        requestSync();
        showFeedback(error && error.status ? error.message : "Sem conexão. Tente desfazer de novo.");
      }
    } finally {
      pendingDeletes.delete(key);
      historyBusy = false;
      updateHistoryButtons();
    }
  }

  function redoLast() {
    if (historyBusy || !redoStack.length) return;
    const original = redoStack.pop();
    submit({ ...original, id: null, client_id: window.crypto.randomUUID(), owner_id: ownerId });
    showFeedback("Ação refeita.");
  }

  // ===== 8. Entrada: ponteiro =============================================
  let activePointer = null;

  function pointFromEvent(event) {
    const rect = canvas.getBoundingClientRect();
    return [
      Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
      Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height))
    ];
  }

  function movePointerCursor(point) {
    pointerCursor.style.left = point[0] * 100 + "%";
    pointerCursor.style.top = point[1] * 100 + "%";
    pointerCursor.hidden = false;
  }

  canvas.addEventListener("pointerdown", (event) => {
    if (activePointer !== null || !dims) return; // um dedo por vez; o resto é a palma da mão
    if (event.pointerType === "mouse" && event.button !== 0) return;
    stopKeyboardDrawing();
    event.preventDefault();
    const point = pointFromEvent(event);
    if (event.pointerType !== "touch") movePointerCursor(point);
    broadcastCursor(point, true);
    if (tool === "bucket") { fillAt(point); return; }
    activePointer = { id: event.pointerId, type: event.pointerType, startedAt: performance.now() };
    canvas.setPointerCapture(event.pointerId);
    beginStroke(point);
  });

  canvas.addEventListener("pointermove", (event) => {
    if (activePointer && event.pointerId !== activePointer.id) return;
    const samples = activePointer && typeof event.getCoalescedEvents === "function" ? event.getCoalescedEvents() : [];
    const point = pointFromEvent(event);
    if (event.pointerType !== "touch") movePointerCursor(point);
    // Enquanto desenha, o próprio traço ao vivo já mostra onde a pessoa está: poupa mensagens.
    if (!currentStroke) broadcastCursor(point, true);
    if (!activePointer || !currentStroke) return;
    if (!samples.length) samples.push(event);
    for (const sample of samples) appendPoint(currentStroke, pointFromEvent(sample));
  });

  function endPointer(event) {
    if (!activePointer || event.pointerId !== activePointer.id) return;
    const { type, startedAt } = activePointer;
    activePointer = null;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    if (type === "touch") pointerCursor.hidden = true;
    // Um toque curtíssimo cancelado pelo navegador é o início de um gesto de pinça, não um desenho.
    const stray = event.type === "pointercancel" && performance.now() - startedAt < 250
      && currentStroke && currentStroke.points.length < 4;
    finishStroke({ discard: stray });
  }

  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", endPointer);
  canvas.addEventListener("pointerleave", () => {
    if (currentStroke) return;
    pointerCursor.hidden = true;
    broadcastCursor([0, 0], false);
  });
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());

  // ===== 9. Entrada: teclado ==============================================
  let keyboardPoint = [0.5, 0.5];
  let keyboardDrawing = false;
  let announceTimer = 0;

  function updateKeyboardCursor() {
    keyboardCursor.style.left = keyboardPoint[0] * 100 + "%";
    keyboardCursor.style.top = keyboardPoint[1] * 100 + "%";
  }

  function stopKeyboardDrawing() {
    if (!keyboardDrawing) return;
    keyboardDrawing = false;
    finishStroke();
  }

  function pressAtKeyboardPoint() {
    if (tool === "bucket") fillAt(keyboardPoint);
    else if (keyboardDrawing) stopKeyboardDrawing();
    else {
      beginStroke(keyboardPoint);
      keyboardDrawing = Boolean(currentStroke);
    }
  }

  canvas.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const move = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[event.key];
    if (move) {
      event.preventDefault();
      keyboardCursor.hidden = false;
      const step = event.shiftKey ? 0.01 : 0.04;
      const next = [
        Math.max(0, Math.min(1, keyboardPoint[0] + move[0] * step)),
        Math.max(0, Math.min(1, keyboardPoint[1] + move[1] * step))
      ];
      if (next[0] === keyboardPoint[0] && next[1] === keyboardPoint[1]) return;
      keyboardPoint = next;
      updateKeyboardCursor();
      if (keyboardDrawing && currentStroke) appendPoint(currentStroke, keyboardPoint);
      broadcastCursor(keyboardPoint, true);
      clearTimeout(announceTimer);
      announceTimer = setTimeout(() => {
        keyboardPosition.textContent = "Ponto a " + Math.round(keyboardPoint[0] * 100) + "% da esquerda e "
          + Math.round(keyboardPoint[1] * 100) + "% do topo.";
      }, 350);
      return;
    }
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      if (event.repeat) return;
      if (event.key === "Enter" && !keyboardDrawing && tool !== "bucket") {
        beginStroke(keyboardPoint); // Enter marca um ponto
        finishStroke();
      } else {
        pressAtKeyboardPoint();
      }
      return;
    }
    if (event.key === "Escape" && keyboardDrawing) {
      event.preventDefault();
      keyboardDrawing = false;
      finishStroke({ discard: true });
      showFeedback("Traço cancelado.");
      return;
    }
    const shortcut = { p: "pen", e: "eraser", b: "bucket" }[event.key.toLowerCase()];
    if (shortcut) {
      setTool(shortcut);
      showFeedback(TOOL_LABELS[shortcut] + " selecionada.");
    } else if (event.key === "[" || event.key === "]") {
      widthInput.value = String(Math.max(1, Math.min(32, Number(widthInput.value) + (event.key === "]" ? 1 : -1))));
      updateBrush();
    }
  });

  canvas.addEventListener("focus", () => {
    // O ponto do teclado só aparece quando o foco veio do teclado (não de um clique ou toque).
    keyboardCursor.hidden = !canvas.matches(":focus-visible");
    updateKeyboardCursor();
  });
  canvas.addEventListener("blur", () => {
    keyboardCursor.hidden = true;
    stopKeyboardDrawing();
    broadcastCursor(keyboardPoint, false);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && workspace.classList.contains("is-expanded") && !currentStroke) {
      setExpanded(false);
      return;
    }
    if (!(event.ctrlKey || event.metaKey)) return;
    if (event.target instanceof HTMLElement && event.target.closest("input, textarea, select, [contenteditable='true']")) return;
    const key = event.key.toLowerCase();
    if (key === "z") {
      event.preventDefault();
      if (event.shiftKey) redoLast(); else void undoLast();
    } else if (key === "y") {
      event.preventDefault();
      redoLast();
    }
  });

  // ===== 10. Interface =====================================================
  let feedbackTimer = 0;

  function showFeedback(message) {
    feedback.textContent = message;
    clearTimeout(feedbackTimer);
    if (message) feedbackTimer = setTimeout(() => { feedback.textContent = ""; }, 4500);
  }

  function updateEmptyHint() {
    emptyHint.hidden = actions.size > 0 || Boolean(currentStroke);
  }

  function updateHistoryButtons() {
    undoButton.disabled = historyBusy || !undoCandidate();
    redoButton.disabled = historyBusy || redoStack.length === 0;
  }

  function updateBrush() {
    const width = Number(widthInput.value);
    const color = tool === "eraser" ? BOARD_COLOR : colorInput.value;
    const description = tool === "bucket" ? TOOL_LABELS.bucket : TOOL_LABELS[tool] + " · " + width + " px";
    widthValue.value = width + " px";
    widthInput.setAttribute("aria-valuetext", width + (width === 1 ? " pixel" : " pixels"));
    brushStatus.textContent = description;
    brushStatus.parentElement.dataset.tool = tool;
    brushStatus.parentElement.style.setProperty("--brush-color", color);
    brushSwatch.style.setProperty("--brush-color", color);
    pointerCursor.dataset.tool = tool;
    pointerCursorLabel.textContent = description;
    pointerCursor.style.setProperty("--brush-size", width + "px");
    pointerCursor.style.setProperty("--brush-color", color);
  }

  function setTool(next) {
    tool = next;
    for (const [name, button] of Object.entries(toolButtons)) {
      button.classList.toggle("is-active", name === next);
      button.setAttribute("aria-pressed", String(name === next));
    }
    colorInput.disabled = next === "eraser";
    canvas.classList.toggle("is-bucket", next === "bucket");
    updateBrush();
  }

  function setExpanded(expanded) {
    workspace.classList.toggle("is-expanded", expanded);
    document.documentElement.classList.toggle("canvas-locked", expanded);
    expandButton.setAttribute("aria-pressed", String(expanded));
    expandButton.querySelector(".tool-label").textContent = expanded ? "Reduzir" : "Ampliar";
    for (const element of document.querySelectorAll(".canvas-back, .canvas-heading")) element.inert = expanded;
    canvas.focus({ preventScroll: true });
    scheduleResize();
  }

  for (const [name, button] of Object.entries(toolButtons)) button.addEventListener("click", () => setTool(name));
  undoButton.addEventListener("click", () => { void undoLast(); });
  redoButton.addEventListener("click", redoLast);
  expandButton.addEventListener("click", () => setExpanded(!workspace.classList.contains("is-expanded")));
  widthInput.addEventListener("input", updateBrush);
  colorInput.addEventListener("input", updateBrush);
  displayName.addEventListener("input", () => {
    userName = displayName.value.trim().slice(0, MAX_NAME_LENGTH);
    if (!storageSet(NAME_KEY, userName)) showFeedback("O nome não pôde ser salvo neste aparelho.");
  });

  window.addEventListener("resize", scheduleResize);
  if ("ResizeObserver" in window) new ResizeObserver(scheduleResize).observe(board);
  window.addEventListener("beforeunload", (event) => {
    if (sync.pending > 0) { event.preventDefault(); event.returnValue = ""; }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) broadcastCursor(keyboardPoint, false);
  });

  // ===== 11. Início ========================================================
  setTool("pen");
  updateHistoryButtons();
  renderStatus();
  targetDims = measure();
  void sync.start();
  void loadFirstTime();
})();
