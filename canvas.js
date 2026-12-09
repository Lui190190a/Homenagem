(() => {
  const SUPABASE_URL = "https://pvhvqqaaoohgotvasjcy.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_Oimre__QlzQQA8WMg2yR4Q_ZealTRzH";
  const BOARD_COLOR = "#f5eedc";
  const MAX_POINTS = 500;
  const FILL_CORE_TOLERANCE = 0;
  const FILL_EDGE_TOLERANCE = 80;
  const MAX_NAME_LENGTH = 24;
  const OWNER_STORAGE_KEY = "cartas-canvas-owner";
  const UNDO_HISTORY_STORAGE_KEY = "cartas-canvas-undo-history";
  const UNDO_HISTORY_LIMIT = 3;
  const NAME_STORAGE_KEY = "cartas-canvas-name";
  const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const canvas = document.querySelector("#sharedCanvas");
  const context = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
  const connectionStatus = document.querySelector("#connectionStatus");
  const statusText = document.querySelector("#statusText");
  const feedback = document.querySelector("#canvasFeedback");
  const emptyHint = document.querySelector("#emptyHint");
  const colorInput = document.querySelector("#strokeColor");
  const widthInput = document.querySelector("#strokeWidth");
  const widthValue = document.querySelector("#widthValue");
  const displayName = document.querySelector("#displayName");
  const cursorLayer = document.querySelector("#cursorLayer");
  const pointerCursor = document.querySelector("#pointerCursor");
  const pointerCursorLabel = pointerCursor.querySelector(".drawing-cursor-label");
  const brushStatus = document.querySelector("#brushStatus");
  const brushSwatch = document.querySelector("#brushSwatch");
  const keyboardCursor = document.querySelector("#keyboardCursor");
  const keyboardPosition = document.querySelector("#keyboardPosition");
  const penTool = document.querySelector("#penTool");
  const eraserTool = document.querySelector("#eraserTool");
  const bucketTool = document.querySelector("#bucketTool");
  const undoButton = document.querySelector("#undoButton");
  const redoButton = document.querySelector("#redoButton");
  const actions = [];
  const redoStack = [];
  const undoSnapshots = new Map();
  let pendingUndoClientId = null;
  let undoHistory = [];
  let undoHistoryNeedsBootstrap = false;
  let hasLoadedSavedActions = false;
  let canvasCacheSaveToken = 0;
  const CANVAS_CACHE_DB = "cartas-canvas-cache";
  const CANVAS_CACHE_STORE = "snapshots";
  const CANVAS_CACHE_KEY = "shared";
  const remoteCursors = new Map();
  let currentStroke = null;
  let tool = "pen";
  let pixelRatio = 1;
  let boardWidth = 1;
  let boardHeight = 1;
  let feedbackTimer = null;
  let renderVersion = 0;
  let renderInProgress = false;
  let historyBusy = false;
  let channel = null;
  let userName = "";
  let pendingCursor = null;
  let cursorTimer = null;
  let lastCursorSentAt = 0;
  let cursorSendErrorShown = false;
  let keyboardPoint = [0.5, 0.5];
  let keyboardDrawing = false;
  let keyboardAnnouncementTimer = null;
  let renderScheduled = false;

  function createOwnerId() {
    try {
      const saved = window.localStorage.getItem(OWNER_STORAGE_KEY);
      if (typeof saved === "string" && UUID_PATTERN.test(saved)) return saved;
      const ownerId = window.crypto.randomUUID();
      window.localStorage.setItem(OWNER_STORAGE_KEY, ownerId);
      return ownerId;
    } catch (error) {
      console.error("Could not save this canvas device ID:", error);
      return window.crypto.randomUUID();
    }
  }

  const ownerId = createOwnerId();

  function undoHistoryStorageKey() {
    return UNDO_HISTORY_STORAGE_KEY + ":" + ownerId;
  }

  function loadUndoHistory() {
    try {
      const stored = window.localStorage.getItem(undoHistoryStorageKey());
      if (stored === null) {
        undoHistoryNeedsBootstrap = true;
        return [];
      }
      const saved = JSON.parse(stored);
      return Array.isArray(saved)
        ? saved.filter((clientId) => typeof clientId === "string" && UUID_PATTERN.test(clientId)).slice(-UNDO_HISTORY_LIMIT)
        : [];
    } catch (error) {
      console.error("Could not load the undo history:", error);
      undoHistoryNeedsBootstrap = true;
      return [];
    }
  }

  function saveUndoHistory() {
    try {
      window.localStorage.setItem(undoHistoryStorageKey(), JSON.stringify(undoHistory));
    } catch (error) {
      console.error("Could not save the undo history:", error);
      showFeedback("O histórico de desfazer não pôde ser salvo neste dispositivo.");
    }
  }

  undoHistory = loadUndoHistory();

  function recordUndoAction(clientId) {
    undoHistory = undoHistory.filter((savedId) => savedId !== clientId);
    undoHistory.push(clientId);
    undoHistory = undoHistory.slice(-UNDO_HISTORY_LIMIT);
    const retainedIds = new Set(undoHistory);
    for (const savedId of undoSnapshots.keys()) {
      if (!retainedIds.has(savedId)) undoSnapshots.delete(savedId);
    }
    saveUndoHistory();
    updateHistoryButtons();
  }

  function forgetUndoAction(clientId) {
    undoSnapshots.delete(clientId);
    const nextHistory = undoHistory.filter((savedId) => savedId !== clientId);
    if (nextHistory.length === undoHistory.length) return;
    undoHistory = nextHistory;
    saveUndoHistory();
  }

  function reconcileUndoHistory() {
    if (undoHistoryNeedsBootstrap) {
      undoHistory = actions
        .filter((action) => action.owner_id === ownerId && action.id !== null)
        .sort(compareActions)
        .slice(-UNDO_HISTORY_LIMIT)
        .map((action) => action.client_id);
      undoHistoryNeedsBootstrap = false;
      saveUndoHistory();
      return;
    }
    const availableIds = new Set(actions
      .filter((action) => action.owner_id === ownerId && action.id !== null)
      .map((action) => action.client_id));
    const nextHistory = undoHistory.filter((clientId) => availableIds.has(clientId)).slice(-UNDO_HISTORY_LIMIT);
    if (nextHistory.length !== undoHistory.length) {
      undoHistory = nextHistory;
      saveUndoHistory();
    }
  }

  function getUndoAction() {
    for (let index = undoHistory.length - 1; index >= 0; index--) {
      const action = actions.find((item) => item.client_id === undoHistory[index]
        && item.owner_id === ownerId && item.id !== null);
      if (action) return action;
    }
    return null;
  }

  function loadSavedName() {
    try {
      return (window.localStorage.getItem(NAME_STORAGE_KEY) || "").trim().slice(0, MAX_NAME_LENGTH);
    } catch (error) {
      console.error("Could not load the canvas display name:", error);
      return "";
    }
  }

  userName = loadSavedName();
  displayName.value = userName;

  function setStatus(state, message) {
    connectionStatus.dataset.state = state;
    statusText.textContent = message;
  }

  function showFeedback(message) {
    feedback.textContent = message;
    window.clearTimeout(feedbackTimer);
    if (message) feedbackTimer = window.setTimeout(() => { feedback.textContent = ""; }, 4500);
  }

  function normalizeAction(row) {
    if (!row || typeof row !== "object") return null;
    const width = Number(row.line_width ?? row.width);
    const points = row.points;
    const actionType = row.action_type === undefined ? "stroke" : row.action_type;
    if (actionType !== "stroke" && actionType !== "fill") return null;
    if (typeof row.color !== "string"
      || !/^#[0-9a-f]{6}$/i.test(row.color)
      || !Number.isInteger(width) || width < 1 || width > 32
      || !Array.isArray(points) || points.length < 1 || points.length > MAX_POINTS
      || (actionType === "fill" && points.length !== 1)
      || !points.every((point) => Array.isArray(point) && point.length === 2
        && Number.isFinite(point[0]) && Number.isFinite(point[1])
        && point[0] >= 0 && point[0] <= 1 && point[1] >= 0 && point[1] <= 1)) return null;
    return {
      id: row.id ?? null,
      client_id: typeof row.client_id === "string" ? row.client_id : "",
      owner_id: typeof row.owner_id === "string" ? row.owner_id : "",
      action_type: actionType,
      color: row.color.toLowerCase(),
      line_width: width,
      points
    };
  }

  function upsertAction(row) {
    const action = normalizeAction(row);
    if (!action) return false;
    const index = actions.findIndex((saved) => (action.client_id && saved.client_id === action.client_id)
      || (action.id !== null && saved.id !== null && String(saved.id) === String(action.id)));
    if (index >= 0) actions[index] = action;
    else actions.push(action);
    updateHistoryButtons();
    return true;
  }

  function removeAction(row) {
    if (!row) return false;
    const before = actions.length;
    const id = row.id === undefined || row.id === null ? null : String(row.id);
    const clientId = typeof row.client_id === "string" ? row.client_id : "";
    const removedClientIds = new Set();
    for (let index = actions.length - 1; index >= 0; index--) {
      if ((id && String(actions[index].id) === id) || (clientId && actions[index].client_id === clientId)) {
        if (actions[index].owner_id === ownerId) removedClientIds.add(actions[index].client_id);
        actions.splice(index, 1);
      }
    }
    removedClientIds.forEach(forgetUndoAction);
    updateHistoryButtons();
    return actions.length !== before;
  }

  function sameDrawingAction(first, second) {
    return first.action_type === second.action_type
      && first.color === second.color
      && first.line_width === second.line_width
      && first.points.length === second.points.length
      && first.points.every((point, index) => point[0] === second.points[index][0] && point[1] === second.points[index][1]);
  }

  function compareActions(first, second) {
    if (first.id === null) return second.id === null ? 0 : 1;
    if (second.id === null) return -1;
    return Number(first.id) - Number(second.id);
  }

  function latestPersistedActionId() {
    return actions.reduce((latest, action) => action.id === null ? latest : Math.max(latest, Number(action.id)), 0);
  }

  function openCanvasCacheDb() {
    if (!window.indexedDB) return Promise.reject(new Error("IndexedDB is unavailable"));
    return new Promise((resolve, reject) => {
      const request = window.indexedDB.open(CANVAS_CACHE_DB, 1);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(CANVAS_CACHE_STORE)) {
          database.createObjectStore(CANVAS_CACHE_STORE);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Could not open the canvas cache"));
    });
  }

  async function readCanvasCache() {
    const database = await openCanvasCacheDb();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(CANVAS_CACHE_STORE, "readonly");
      const request = transaction.objectStore(CANVAS_CACHE_STORE).get(CANVAS_CACHE_KEY);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error || new Error("Could not read the canvas cache"));
      transaction.oncomplete = () => database.close();
    });
  }

  async function writeCanvasCache(snapshot) {
    const database = await openCanvasCacheDb();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(CANVAS_CACHE_STORE, "readwrite");
      transaction.objectStore(CANVAS_CACHE_STORE).put(snapshot, CANVAS_CACHE_KEY);
      transaction.oncomplete = () => { database.close(); resolve(); };
      transaction.onerror = () => { database.close(); reject(transaction.error || new Error("Could not save the canvas cache")); };
      transaction.onabort = () => { database.close(); reject(transaction.error || new Error("Canvas cache write was aborted")); };
    });
  }

  function canvasBlob(targetCanvas) {
    return new Promise((resolve, reject) => {
      targetCanvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Canvas image encoding failed")), "image/png");
    });
  }

  async function imageDataBlob(imageData) {
    const imageCanvas = document.createElement("canvas");
    imageCanvas.width = imageData.width;
    imageCanvas.height = imageData.height;
    imageCanvas.getContext("2d").putImageData(imageData, 0, 0);
    return canvasBlob(imageCanvas);
  }

  async function blobImageData(blob) {
    if (!blob || typeof window.createImageBitmap !== "function") return null;
    const bitmap = await window.createImageBitmap(blob);
    const imageCanvas = document.createElement("canvas");
    imageCanvas.width = canvas.width;
    imageCanvas.height = canvas.height;
    const imageContext = imageCanvas.getContext("2d", { willReadFrequently: true });
    imageContext.drawImage(bitmap, 0, 0, imageCanvas.width, imageCanvas.height);
    bitmap.close();
    return imageContext.getImageData(0, 0, imageCanvas.width, imageCanvas.height);
  }

  function isCanvasCacheUsable(snapshot) {
    if (!snapshot || snapshot.version !== 1 || !snapshot.image
      || !Number.isFinite(snapshot.baseActionId) || !Array.isArray(snapshot.actionIds)) return false;
    const persisted = actions.filter((action) => action.id !== null);
    const ids = new Set(persisted.map((action) => String(action.id)));
    const baseId = Number(snapshot.baseActionId);
    const latestId = latestPersistedActionId();
    if (latestId < baseId) return false;
    const floorId = persisted.length
      ? Math.min(...persisted.map((action) => Number(action.id)))
      : Number.POSITIVE_INFINITY;
    if (Number.isFinite(floorId) && floorId > baseId + 1) return false;
    const mayHavePrunedOldRows = persisted.length >= 1000;
    return !snapshot.actionIds.some((id) => {
      const actionId = Number(id);
      if (actionId > baseId || ids.has(String(id))) return false;
      return !(mayHavePrunedOldRows && Number.isFinite(floorId) && actionId < floorId);
    });
  }

  async function restoreCanvasCache(snapshot) {
    if (!isCanvasCacheUsable(snapshot)) return false;
    try {
      const imageData = await blobImageData(snapshot.image);
      if (!imageData) return false;
      for (const saved of snapshot.undoSnapshots || []) {
        if (!saved || !undoHistory.includes(saved.clientId)) continue;
        const undoImage = await blobImageData(saved.image);
        if (undoImage) undoSnapshots.set(saved.clientId, {
          imageData: undoImage,
          baseActionId: Number(saved.baseActionId) || 0
        });
      }
      await renderFromUndoSnapshot({ imageData, baseActionId: Number(snapshot.baseActionId) });
      return true;
    } catch (error) {
      console.warn("Could not restore the saved canvas image:", error);
      return false;
    }
  }

  async function saveCanvasCache() {
    if (!hasLoadedSavedActions || !window.indexedDB || currentStroke || actions.some((action) => action.id === null)) return;
    const saveToken = ++canvasCacheSaveToken;
    const baseActionId = latestPersistedActionId();
    try {
      const image = await canvasBlob(canvas);
      const undoStates = [];
      for (const clientId of undoHistory) {
        const saved = undoSnapshots.get(clientId);
        if (!saved) continue;
        undoStates.push({
          clientId,
          baseActionId: saved.baseActionId,
          image: await imageDataBlob(saved.imageData)
        });
      }
      if (saveToken !== canvasCacheSaveToken) return;
      await writeCanvasCache({
        version: 1,
        width: canvas.width,
        height: canvas.height,
        baseActionId,
        actionIds: actions.filter((action) => action.id !== null && Number(action.id) <= baseActionId)
          .map((action) => String(action.id)),
        image,
        undoSnapshots: undoStates,
        savedAt: Date.now()
      });
    } catch (error) {
      console.warn("Could not save the local canvas image:", error);
    }
  }

  function captureUndoSnapshot(clientId, baseActionId = latestPersistedActionId()) {
    if (!clientId) return null;
    try {
      const snapshot = { imageData: context.getImageData(0, 0, canvas.width, canvas.height), baseActionId };
      undoSnapshots.delete(clientId);
      undoSnapshots.set(clientId, snapshot);
      while (undoSnapshots.size > UNDO_HISTORY_LIMIT + 1) {
        undoSnapshots.delete(undoSnapshots.keys().next().value);
      }
      return snapshot;
    } catch (error) {
      console.error("Could not capture the canvas undo state:", error);
      return null;
    }
  }

  function drawStroke(action) {
    const points = action.points;
    if (!points.length) return;
    context.save();
    context.strokeStyle = action.color;
    context.fillStyle = action.color;
    context.lineWidth = action.line_width;
    context.lineCap = "round";
    context.lineJoin = "round";
    if (points.length === 1) {
      context.beginPath();
      context.arc(points[0][0] * boardWidth, points[0][1] * boardHeight, action.line_width / 2, 0, Math.PI * 2);
      context.fill();
    } else {
      context.beginPath();
      context.moveTo(points[0][0] * boardWidth, points[0][1] * boardHeight);
      for (let index = 1; index < points.length; index++) {
        context.lineTo(points[index][0] * boardWidth, points[index][1] * boardHeight);
      }
      context.stroke();
    }
    context.restore();
  }

  function parseColor(color) {
    return [
      Number.parseInt(color.slice(1, 3), 16),
      Number.parseInt(color.slice(3, 5), 16),
      Number.parseInt(color.slice(5, 7), 16)
    ];
  }

  async function fillArea(action, version) {
    const width = canvas.width;
    const height = canvas.height;
    const image = context.getImageData(0, 0, width, height);
    const pixels = image.data;
    const point = action.points[0];
    const seedX = Math.min(width - 1, Math.floor(point[0] * width));
    const seedY = Math.min(height - 1, Math.floor(point[1] * height));
    const seedIndex = seedY * width + seedX;
    const seedOffset = seedIndex * 4;
    const targetR = pixels[seedOffset];
    const targetG = pixels[seedOffset + 1];
    const targetB = pixels[seedOffset + 2];
    const fillColor = parseColor(action.color);
    if (targetR === fillColor[0] && targetG === fillColor[1] && targetB === fillColor[2]) return true;

    const pixelCount = width * height;
    const visited = new Uint8Array(pixelCount);
    const queue = new Int32Array(pixelCount);
    let head = 0;
    let tail = 0;
    function isNearTarget(offset, tolerance) {
      return Math.abs(pixels[offset] - targetR) <= tolerance
        && Math.abs(pixels[offset + 1] - targetG) <= tolerance
        && Math.abs(pixels[offset + 2] - targetB) <= tolerance;
    }
    function paint(pixelIndex) {
      const offset = pixelIndex * 4;
      pixels[offset] = fillColor[0];
      pixels[offset + 1] = fillColor[1];
      pixels[offset + 2] = fillColor[2];
      pixels[offset + 3] = 255;
    }
    function enqueue(pixelIndex) {
      if (visited[pixelIndex]) return;
      visited[pixelIndex] = 2;
      const offset = pixelIndex * 4;
      if (!isNearTarget(offset, FILL_CORE_TOLERANCE)) return;
      visited[pixelIndex] = 1;
      paint(pixelIndex);
      queue[tail++] = pixelIndex;
    }

    enqueue(seedIndex);
    while (head < tail) {
      const pixelIndex = queue[head++];
      const x = pixelIndex % width;
      const y = Math.floor(pixelIndex / width);
      if (x > 0) enqueue(pixelIndex - 1);
      if (x + 1 < width) enqueue(pixelIndex + 1);
      if (y > 0) enqueue(pixelIndex - width);
      if (y + 1 < height) enqueue(pixelIndex + width);
      if (head % 16000 === 0) {
        await new Promise((resolve) => window.setTimeout(resolve, 0));
        if (version !== renderVersion) return false;
      }
    }

    // Paint one antialiased edge pixel around the detected area without
    // allowing the fill to travel through softened drawing or eraser edges.
    function paintEdge(neighbor) {
      if (visited[neighbor] === 1) return;
      const offset = neighbor * 4;
      if (isNearTarget(offset, FILL_EDGE_TOLERANCE)) {
        visited[neighbor] = 1;
        paint(neighbor);
      }
    }
    for (let index = 0; index < tail; index++) {
      const pixelIndex = queue[index];
      const x = pixelIndex % width;
      const y = Math.floor(pixelIndex / width);
      if (x > 0) paintEdge(pixelIndex - 1);
      if (x + 1 < width) paintEdge(pixelIndex + 1);
      if (y > 0) paintEdge(pixelIndex - width);
      if (y + 1 < height) paintEdge(pixelIndex + width);
      if (index % 32000 === 0) {
        await new Promise((resolve) => window.setTimeout(resolve, 0));
        if (version !== renderVersion) return false;
      }
    }

    if (version !== renderVersion) return false;
    context.putImageData(image, 0, 0);
    return true;
  }

  async function applyFillToCurrentCanvas(action) {
    if (renderInProgress || renderScheduled) return false;
    const version = ++renderVersion;
    renderInProgress = true;
    context.setTransform(1, 0, 0, 1, 0, 0);
    showFeedback("Preenchendo área…");
    try {
      return await fillArea(action, version);
    } catch (error) {
      console.error("Could not fill the current canvas:", error);
      showFeedback("Não foi possível preencher esta área.");
      return false;
    } finally {
      if (version === renderVersion) {
        context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
        renderInProgress = false;
        if (!currentStroke) showFeedback("");
        updateHistoryButtons();
      }
    }
  }

  async function renderCanvas() {
    const version = ++renderVersion;
    renderInProgress = true;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = BOARD_COLOR;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    const orderedActions = actions.slice().sort(compareActions);
    try {
      for (const action of orderedActions) {
        if (version !== renderVersion) return;
        if (action.owner_id === ownerId && undoHistory.includes(action.client_id)) {
          captureUndoSnapshot(action.client_id, action.id === null ? latestPersistedActionId() : Number(action.id) - 1);
        }
        if (action.action_type === "fill") {
          context.setTransform(1, 0, 0, 1, 0, 0);
          showFeedback("Preenchendo área…");
          const completed = await fillArea(action, version);
          if (!completed) return;
          context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
        } else {
          drawStroke(action);
        }
      }
      if (currentStroke) drawStroke(currentStroke);
      emptyHint.hidden = actions.length > 0 || Boolean(currentStroke);
      updateHistoryButtons();
      if (!currentStroke) showFeedback("");
      void saveCanvasCache();
    } catch (error) {
      console.error("Could not render the shared canvas:", error);
      showFeedback("Não foi possível renderizar o quadro neste dispositivo.");
    } finally {
      if (version === renderVersion) renderInProgress = false;
    }
  }

  async function renderFromUndoSnapshot(snapshot) {
    if (!snapshot || !snapshot.imageData) {
      await renderCanvas();
      return;
    }
    const version = ++renderVersion;
    renderInProgress = true;
    try {
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.putImageData(snapshot.imageData, 0, 0);
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      const laterActions = actions.slice().sort(compareActions).filter((action) =>
        action.id === null || Number(action.id) > snapshot.baseActionId);
      for (const action of laterActions) {
        if (version !== renderVersion) return;
        if (action.owner_id === ownerId && undoHistory.includes(action.client_id)) {
          captureUndoSnapshot(action.client_id, action.id === null ? snapshot.baseActionId : Number(action.id) - 1);
        }
        if (action.action_type === "fill") {
          context.setTransform(1, 0, 0, 1, 0, 0);
          const completed = await fillArea(action, version);
          if (!completed) return;
          context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
        } else {
          drawStroke(action);
        }
      }
      if (currentStroke) drawStroke(currentStroke);
      emptyHint.hidden = actions.length > 0 || Boolean(currentStroke);
      updateHistoryButtons();
      if (!currentStroke) showFeedback("");
      void saveCanvasCache();
    } catch (error) {
      console.error("Could not restore the canvas undo state:", error);
      await renderCanvas();
    } finally {
      if (version === renderVersion) renderInProgress = false;
    }
  }

  function resizeCanvas() {
    undoSnapshots.clear();
    const bounds = canvas.getBoundingClientRect();
    boardWidth = Math.max(1, bounds.width);
    boardHeight = Math.max(1, bounds.height);
    const weakDevice = (navigator.deviceMemory && navigator.deviceMemory <= 2)
      || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2);
    const mobile = window.matchMedia("(max-width: 760px)").matches;
    const maxPixels = weakDevice ? 750000 : (mobile ? 1200000 : 2200000);
    const maxRatio = Math.sqrt(maxPixels / (boardWidth * boardHeight));
    pixelRatio = Math.min(window.devicePixelRatio || 1, 1.75, maxRatio);
    canvas.width = Math.max(1, Math.round(boardWidth * pixelRatio));
    canvas.height = Math.max(1, Math.round(boardHeight * pixelRatio));
    void renderCanvas();
  }

  function getPoint(event) {
    const bounds = canvas.getBoundingClientRect();
    return [
      Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)),
      Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height))
    ];
  }

  function drawSegment(from, to, action) {
    context.save();
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.strokeStyle = action.color;
    context.fillStyle = action.color;
    context.lineWidth = action.line_width;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.beginPath();
    if (!from) {
      context.arc(to[0] * boardWidth, to[1] * boardHeight, action.line_width / 2, 0, Math.PI * 2);
      context.fill();
    } else {
      context.moveTo(from[0] * boardWidth, from[1] * boardHeight);
      context.lineTo(to[0] * boardWidth, to[1] * boardHeight);
      context.stroke();
    }
    context.restore();
  }

  function appendStrokePoint(stroke, point) {
    let points = stroke.points;
    let last = points[points.length - 1];
    if (Math.hypot(point[0] - last[0], point[1] - last[1]) < 0.00015) return;
    if (points.length >= MAX_POINTS) {
      const compacted = [points[0]];
      for (let index = 2; index < points.length - 1; index += 2) compacted.push(points[index]);
      if (points.length > 1) compacted.push(points[points.length - 1]);
      stroke.points = compacted;
      points = stroke.points;
      last = points[points.length - 1];
    }
    points.push(point);
    drawSegment(last, point, stroke);
  }

  async function saveAction(action) {
    try {
      const response = await fetch("/api/canvas", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          clientId: action.client_id,
          ownerId,
          actionType: action.action_type,
          color: action.color,
          width: action.line_width,
          points: action.points
        })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.stroke) throw new Error(payload.error || "Canvas API returned " + response.status);
      if (!upsertAction(payload.stroke)) throw new Error("Canvas API returned an invalid action");
      if (payload.stroke.owner_id === ownerId) recordUndoAction(payload.stroke.client_id);
      void saveCanvasCache();
      return true;
    } catch (error) {
      console.error("Could not save canvas action:", error);
      removeAction({ client_id: action.client_id });
      await renderCanvas();
      showFeedback(error instanceof Error ? error.message : "Não foi possível salvar a ação.");
      return false;
    }
  }

  function sendCursor(point, active, color) {
    if (!channel) return;
    pendingCursor = {
      ownerId,
      name: userName || "Visitante",
      x: point[0],
      y: point[1],
      color: /^#[0-9a-f]{6}$/i.test(color) ? color : "#c9b58b",
      active
    };
    if (cursorTimer !== null) return;
    const delay = Math.max(0, 45 - (performance.now() - lastCursorSentAt));
    cursorTimer = window.setTimeout(flushCursor, delay);
  }

  async function flushCursor() {
    cursorTimer = null;
    const payload = pendingCursor;
    pendingCursor = null;
    if (!channel || !payload) return;
    lastCursorSentAt = performance.now();
    try {
      const result = await channel.send({ type: "broadcast", event: "CURSOR", payload });
      if (result !== "ok") throw new Error("Supabase cursor broadcast returned " + result);
    } catch (error) {
      if (!cursorSendErrorShown) {
        console.error("Could not broadcast the canvas cursor:", error);
        showFeedback("O cursor não conseguiu sincronizar agora.");
        cursorSendErrorShown = true;
      }
    }
  }

  function removeRemoteCursor(owner) {
    const cursor = remoteCursors.get(owner);
    if (cursor) cursor.element.remove();
    remoteCursors.delete(owner);
  }

  function handleRemoteCursor(message) {
    const payload = message && message.payload ? message.payload : message;
    if (!payload || typeof payload.ownerId !== "string" || payload.ownerId === ownerId) return;
    if (payload.active !== true) {
      removeRemoteCursor(payload.ownerId);
      return;
    }
    if (!Number.isFinite(payload.x) || !Number.isFinite(payload.y)
      || payload.x < 0 || payload.x > 1 || payload.y < 0 || payload.y > 1) return;
    let cursor = remoteCursors.get(payload.ownerId);
    if (!cursor) {
      const element = document.createElement("div");
      element.className = "remote-cursor";
      element.innerHTML = '<span class="remote-cursor-arrow" aria-hidden="true">➤</span><span class="remote-cursor-label"></span>';
      cursor = { element, label: element.querySelector(".remote-cursor-label"), lastSeen: 0 };
      cursorLayer.appendChild(element);
      remoteCursors.set(payload.ownerId, cursor);
    }
    const name = typeof payload.name === "string" ? payload.name.trim().slice(0, MAX_NAME_LENGTH) : "";
    cursor.label.textContent = name || "Visitante";
    cursor.element.style.left = (payload.x * 100) + "%";
    cursor.element.style.top = (payload.y * 100) + "%";
    cursor.element.style.setProperty("--cursor-color", /^#[0-9a-f]{6}$/i.test(payload.color) ? payload.color : "#c9b58b");
    cursor.lastSeen = Date.now();
  }

  async function loadSavedActions() {
    const response = await fetch("/api/canvas", { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error("Canvas API returned " + response.status);
    const payload = await response.json();
    if (!Array.isArray(payload.strokes)) throw new Error("Canvas API returned an invalid response");
    const incomingActions = payload.strokes.map(normalizeAction).filter(Boolean);

    if (!hasLoadedSavedActions) {
      incomingActions.forEach(upsertAction);
      reconcileUndoHistory();
      hasLoadedSavedActions = true;
      let restored = false;
      try {
        restored = await restoreCanvasCache(await readCanvasCache());
      } catch (error) {
        console.warn("Local canvas cache is unavailable:", error);
      }
      if (!restored) await renderCanvas();
      return;
    }

    const serverIds = new Set(incomingActions.filter((action) => action.id !== null).map((action) => String(action.id)));
    let removedSavedAction = false;
    for (let index = actions.length - 1; index >= 0; index--) {
      const saved = actions[index];
      if (saved.id !== null && !serverIds.has(String(saved.id))) {
        removeAction({ id: saved.id });
        removedSavedAction = true;
      }
    }
    const previousLatestId = latestPersistedActionId();
    const knownClientIds = new Set(actions.map((action) => action.client_id));
    const newActions = incomingActions.filter((action) => action.id !== null
      && Number(action.id) > previousLatestId && !knownClientIds.has(action.client_id))
      .sort(compareActions);
    incomingActions.forEach(upsertAction);
    reconcileUndoHistory();

    if (removedSavedAction) {
      await renderCanvas();
      return;
    }
    if (!newActions.length) return;

    const canAppend = !renderInProgress && !renderScheduled && !currentStroke
      && !actions.some((action) => action.id === null);
    if (!canAppend) {
      scheduleRender();
      return;
    }
    for (const action of newActions) {
      if (action.action_type === "stroke") {
        drawStroke(action);
      } else if (!await applyFillToCurrentCanvas(action)) {
        scheduleRender();
        return;
      }
    }
    emptyHint.hidden = actions.length > 0 || Boolean(currentStroke);
    updateHistoryButtons();
    void saveCanvasCache();
  }

  function updateHistoryButtons() {
    if (!undoButton || !redoButton) return;
    undoButton.disabled = historyBusy || !getUndoAction();
    redoButton.disabled = historyBusy || redoStack.length === 0;
  }

  async function undoLastAction() {
    if (historyBusy) return;
    const action = getUndoAction();
    if (!action) return;
    const undoSnapshot = undoSnapshots.get(action.client_id) || null;
    pendingUndoClientId = action.client_id;
    historyBusy = true;
    updateHistoryButtons();
    try {
      const query = new URLSearchParams({ clientId: action.client_id, ownerId });
      const response = await fetch("/api/canvas?" + query.toString(), { method: "DELETE", headers: { Accept: "application/json" } });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.action) throw new Error(payload.error || "Canvas API returned " + response.status);
      const deleted = normalizeAction(payload.action);
      if (!deleted) throw new Error("Canvas API returned an invalid action to undo");
      removeAction({ client_id: deleted.client_id });
      redoStack.push(deleted);
      if (redoStack.length > UNDO_HISTORY_LIMIT) redoStack.shift();
      if (undoSnapshot) await renderFromUndoSnapshot(undoSnapshot);
      else await renderCanvas();
      showFeedback("Ação desfeita.");
    } catch (error) {
      console.error("Could not undo canvas action:", error);
      showFeedback(error instanceof Error ? error.message : "Não foi possível desfazer a ação.");
    } finally {
      pendingUndoClientId = null;
      historyBusy = false;
      updateHistoryButtons();
    }
  }

  async function redoLastAction() {
    if (historyBusy || redoStack.length === 0) return;
    historyBusy = true;
    updateHistoryButtons();
    const original = redoStack.pop();
    const action = {
      id: null,
      client_id: window.crypto.randomUUID(),
      owner_id: ownerId,
      action_type: original.action_type,
      color: original.color,
      line_width: original.line_width,
      points: original.points
    };
    captureUndoSnapshot(action.client_id);
    upsertAction(action);
    await renderCanvas();
    const saved = await saveAction(action);
    if (!saved) redoStack.push(original);
    historyBusy = false;
    updateHistoryButtons();
  }

  function scheduleRender() {
    if (renderScheduled) return;
    renderScheduled = true;
    window.requestAnimationFrame(() => {
      renderScheduled = false;
      void renderCanvas();
    });
  }

  function handleBroadcast(message, type) {
    const payload = message && message.payload ? message.payload : message;
    if (type === "DELETE") {
      const isLocalUndo = historyBusy && payload.old && payload.old.client_id === pendingUndoClientId;
      if (removeAction(payload.old) && !isLocalUndo) scheduleRender();
      return;
    }
    const incoming = normalizeAction(payload.new);
    if (!incoming) return;
    const existing = actions.find((saved) => (incoming.client_id && saved.client_id === incoming.client_id)
      || (incoming.id !== null && saved.id !== null && String(saved.id) === String(incoming.id)));
    const alreadyDrawn = existing && sameDrawingAction(existing, incoming);
    const latestId = actions.reduce((latest, action) => action.id === null ? latest : Math.max(latest, Number(action.id)), 0);
    const canAppend = incoming.id !== null
      && Number(incoming.id) > latestId
      && !renderInProgress
      && !renderScheduled
      && !currentStroke
      && !actions.some((action) => action.id === null);
    if (!upsertAction(incoming) || alreadyDrawn) return;
    if (canAppend) {
      if (incoming.action_type === "stroke") {
        drawStroke(incoming);
        emptyHint.hidden = true;
        updateHistoryButtons();
        void saveCanvasCache();
      } else {
        void applyFillToCurrentCanvas(incoming).then((completed) => {
          if (completed) {
            emptyHint.hidden = true;
            updateHistoryButtons();
            void saveCanvasCache();
          } else {
            scheduleRender();
          }
        });
      }
    } else {
      scheduleRender();
    }
  }

  async function fillAt(point) {
    if (renderInProgress || renderScheduled) {
      showFeedback("Aguarde o quadro terminar de atualizar.");
      return;
    }
    const action = {
      id: null,
      client_id: window.crypto.randomUUID(),
      owner_id: ownerId,
      action_type: "fill",
      color: colorInput.value,
      line_width: Number(widthInput.value),
      points: [point]
    };
    redoStack.length = 0;
    captureUndoSnapshot(action.client_id);
    upsertAction(action);
    const completed = await applyFillToCurrentCanvas(action);
    if (completed) {
      emptyHint.hidden = true;
      updateHistoryButtons();
    } else if (!renderInProgress && !renderScheduled) {
      scheduleRender();
    }
    await saveAction(action);
  }

  function beginStroke(point) {
    const clientId = window.crypto.randomUUID();
    captureUndoSnapshot(clientId);
    currentStroke = {
      id: null,
      client_id: clientId,
      owner_id: ownerId,
      action_type: "stroke",
      color: tool === "eraser" ? BOARD_COLOR : colorInput.value,
      line_width: Number(widthInput.value),
      points: [point]
    };
    drawSegment(null, point, currentStroke);
    emptyHint.hidden = true;
  }

  function handlePointerDown(event) {
    if (event.button !== undefined && event.button !== 0) return;
    if (keyboardDrawing) {
      finishStroke(null);
      keyboardDrawing = false;
    }
    event.preventDefault();
    const point = getPoint(event);
    movePointerCursor(point);
    sendCursor(point, true, colorInput.value);
    if (tool === "bucket") {
      fillAt(point);
      return;
    }
    beginStroke(point);
    canvas.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event) {
    const samples = typeof event.getCoalescedEvents === "function" ? event.getCoalescedEvents() : [event];
    const lastSample = samples[samples.length - 1] || event;
    const cursorPoint = getPoint(lastSample);
    movePointerCursor(cursorPoint);
    sendCursor(cursorPoint, true, tool === "eraser" ? BOARD_COLOR : colorInput.value);
    if (!currentStroke) return;
    for (const sample of samples) appendStrokePoint(currentStroke, getPoint(sample));
  }

  function finishStroke(event) {
    if (!currentStroke) return;
    if (event && canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    if (event && (event.pointerType === "touch" || event.type === "pointercancel")) pointerCursor.hidden = true;
    const finished = currentStroke;
    currentStroke = null;
    redoStack.length = 0;
    upsertAction(finished);
    void saveAction(finished);
  }

  function updateKeyboardCursor() {
    keyboardCursor.style.left = (keyboardPoint[0] * 100) + "%";
    keyboardCursor.style.top = (keyboardPoint[1] * 100) + "%";
  }

  function handleCanvasKeydown(event) {
    const movement = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[event.key];
    if (movement) {
      event.preventDefault();
      const step = event.shiftKey ? 0.01 : 0.04;
      const next = [
        Math.max(0, Math.min(1, keyboardPoint[0] + movement[0] * step)),
        Math.max(0, Math.min(1, keyboardPoint[1] + movement[1] * step))
      ];
      if (next[0] === keyboardPoint[0] && next[1] === keyboardPoint[1]) return;
      keyboardPoint = next;
      updateKeyboardCursor();
      if (keyboardDrawing && currentStroke) appendStrokePoint(currentStroke, keyboardPoint);
      sendCursor(keyboardPoint, true, tool === "eraser" ? BOARD_COLOR : colorInput.value);
      window.clearTimeout(keyboardAnnouncementTimer);
      keyboardAnnouncementTimer = window.setTimeout(() => {
        keyboardPosition.textContent = "Ponto " + Math.round(keyboardPoint[0] * 100) + "% na horizontal e " + Math.round(keyboardPoint[1] * 100) + "% na vertical.";
      }, 350);
      return;
    }
    if (event.key === " " || event.code === "Space") {
      event.preventDefault();
      if (event.repeat) return;
      if (tool === "bucket") {
        fillAt(keyboardPoint);
      } else if (keyboardDrawing) {
        finishStroke(null);
        keyboardDrawing = false;
      } else {
        beginStroke(keyboardPoint);
        keyboardDrawing = true;
      }
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (event.repeat) return;
      if (tool === "bucket") {
        fillAt(keyboardPoint);
      } else if (keyboardDrawing) {
        finishStroke(null);
        keyboardDrawing = false;
      } else {
        beginStroke(keyboardPoint);
        finishStroke(null);
      }
      return;
    }
    if (event.key === "Escape" && keyboardDrawing) {
      event.preventDefault();
      currentStroke = null;
      keyboardDrawing = false;
      void renderCanvas();
      showFeedback("Traço cancelado.");
    }
  }

  function updateBrushIndicator() {
    const width = Number(widthInput.value);
    const color = tool === "eraser" ? BOARD_COLOR : colorInput.value;
    const toolLabel = tool === "pen" ? "Caneta" : tool === "eraser" ? "Borracha" : "Balde";
    const description = tool === "bucket" ? toolLabel : `${toolLabel} · ${width} px`;
    widthValue.value = width + " px";
    brushStatus.textContent = description;
    brushStatus.dataset.tool = tool;
    brushStatus.style.setProperty("--brush-color", color);
    brushSwatch.style.setProperty("--brush-color", color);
    pointerCursor.dataset.tool = tool;
    pointerCursorLabel.textContent = description;
    pointerCursor.style.setProperty("--brush-size", width + "px");
    pointerCursor.style.setProperty("--brush-color", color);
  }

  function movePointerCursor(point) {
    pointerCursor.style.left = (point[0] * 100) + "%";
    pointerCursor.style.top = (point[1] * 100) + "%";
    pointerCursor.hidden = false;
  }

  function setTool(nextTool) {
    tool = nextTool;
    const activeTools = { pen: penTool, eraser: eraserTool, bucket: bucketTool };
    Object.entries(activeTools).forEach(([name, button]) => {
      const active = name === nextTool;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    colorInput.disabled = nextTool === "eraser";
    canvas.classList.toggle("is-bucket", nextTool === "bucket");
    updateBrushIndicator();
  }

  canvas.addEventListener("pointerdown", handlePointerDown);
  canvas.addEventListener("pointermove", handlePointerMove);
  canvas.addEventListener("pointerup", finishStroke);
  canvas.addEventListener("pointercancel", finishStroke);
  canvas.addEventListener("pointerleave", () => {
    if (currentStroke) return;
    pointerCursor.hidden = true;
    const point = pendingCursor ? [pendingCursor.x, pendingCursor.y] : [0, 0];
    sendCursor(point, false, colorInput.value);
  });
  canvas.addEventListener("keydown", handleCanvasKeydown);
  canvas.addEventListener("focus", () => {
    keyboardCursor.hidden = false;
    updateKeyboardCursor();
  });
  canvas.addEventListener("blur", () => {
    keyboardCursor.hidden = true;
    if (keyboardDrawing) {
      finishStroke(null);
      keyboardDrawing = false;
    }
    sendCursor(keyboardPoint, false, colorInput.value);
  });
  penTool.addEventListener("click", () => setTool("pen"));
  eraserTool.addEventListener("click", () => setTool("eraser"));
  bucketTool.addEventListener("click", () => setTool("bucket"));
  undoButton.addEventListener("click", () => { void undoLastAction(); });
  redoButton.addEventListener("click", () => { void redoLastAction(); });
  displayName.addEventListener("input", () => {
    userName = displayName.value.trim().slice(0, MAX_NAME_LENGTH);
    try {
      window.localStorage.setItem(NAME_STORAGE_KEY, userName);
    } catch (error) {
      console.error("Could not save the canvas display name on this device:", error);
      showFeedback("O nome não pôde ser salvo neste dispositivo.");
    }
  });
  widthInput.addEventListener("input", updateBrushIndicator);
  colorInput.addEventListener("input", updateBrushIndicator);
  document.addEventListener("keydown", (event) => {
    const target = event.target;
    if (!(event.ctrlKey || event.metaKey) || target instanceof HTMLElement && target.closest("input, textarea, select, [contenteditable='true']")) return;
    const key = event.key.toLowerCase();
    if (key === "z") {
      event.preventDefault();
      if (event.shiftKey) void redoLastAction();
      else void undoLastAction();
    } else if (key === "y") {
      event.preventDefault();
      void redoLastAction();
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && pendingCursor) sendCursor([pendingCursor.x, pendingCursor.y], false, pendingCursor.color);
  });
  window.addEventListener("resize", resizeCanvas);
  if ("ResizeObserver" in window) new ResizeObserver(resizeCanvas).observe(canvas.parentElement);
  window.setInterval(() => {
    const now = Date.now();
    for (const [owner, cursor] of remoteCursors) {
      if (now - cursor.lastSeen > 5000) removeRemoteCursor(owner);
    }
  }, 1500);
  resizeCanvas();
  updateHistoryButtons();
  updateBrushIndicator();

  loadSavedActions().catch((error) => {
    console.error("Could not load saved canvas actions:", error);
    showFeedback("Não foi possível carregar os desenhos salvos.");
  });

  if (!window.supabase || typeof window.supabase.createClient !== "function") {
    setStatus("error", "O serviço de conexão não carregou.");
    showFeedback("Atualize a página para tentar conectar novamente.");
    return;
  }

  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
  channel = client.channel("canvas:shared")
    .on("broadcast", { event: "INSERT" }, (message) => handleBroadcast(message, "INSERT"))
    .on("broadcast", { event: "DELETE" }, (message) => handleBroadcast(message, "DELETE"))
    .on("broadcast", { event: "CURSOR" }, handleRemoteCursor)
    .subscribe((status) => {
      if (status === "SUBSCRIBED") {
        setStatus("connected", "Conectado · ao vivo");
        loadSavedActions().catch((error) => {
          console.error("Could not refresh the shared canvas:", error);
          showFeedback("Conexão ativa, mas não foi possível atualizar o histórico.");
        });
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        setStatus("error", "Sem conexão em tempo real");
      } else if (status === "CLOSED") {
        setStatus("connecting", "Reconectando ao mural…");
      }
    });
})();
