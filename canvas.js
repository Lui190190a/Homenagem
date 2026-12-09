(() => {
  const SUPABASE_URL = "https://pvhvqqaaoohgotvasjcy.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_Oimre__QlzQQA8WMg2yR4Q_ZealTRzH";
  const BOARD_COLOR = "#f5eedc";
  const MAX_POINTS = 500;
  const canvas = document.querySelector("#sharedCanvas");
  const context = canvas.getContext("2d");
  const connectionStatus = document.querySelector("#connectionStatus");
  const statusText = document.querySelector("#statusText");
  const feedback = document.querySelector("#canvasFeedback");
  const emptyHint = document.querySelector("#emptyHint");
  const colorInput = document.querySelector("#strokeColor");
  const widthInput = document.querySelector("#strokeWidth");
  const widthValue = document.querySelector("#widthValue");
  const penTool = document.querySelector("#penTool");
  const eraserTool = document.querySelector("#eraserTool");
  const strokes = [];
  let currentStroke = null;
  let tool = "pen";
  let pixelRatio = 1;
  let boardWidth = 1;
  let boardHeight = 1;
  let feedbackTimer = null;

  function setStatus(state, message) {
    connectionStatus.dataset.state = state;
    statusText.textContent = message;
  }

  function showFeedback(message) {
    feedback.textContent = message;
    window.clearTimeout(feedbackTimer);
    if (message) feedbackTimer = window.setTimeout(() => { feedback.textContent = ""; }, 4500);
  }

  function normalizeStroke(row) {
    if (!row || typeof row !== "object") return null;
    const width = Number(row.line_width ?? row.width);
    const points = row.points;
    if (typeof row.color !== "string"
      || !/^#[0-9a-f]{6}$/i.test(row.color)
      || !Number.isInteger(width) || width < 1 || width > 32
      || !Array.isArray(points) || points.length < 1 || points.length > MAX_POINTS
      || !points.every((point) => Array.isArray(point) && point.length === 2
        && Number.isFinite(point[0]) && Number.isFinite(point[1])
        && point[0] >= 0 && point[0] <= 1 && point[1] >= 0 && point[1] <= 1)) return null;
    return {
      id: row.id ?? null,
      client_id: typeof row.client_id === "string" ? row.client_id : "",
      color: row.color.toLowerCase(),
      line_width: width,
      points
    };
  }

  function upsertStroke(row) {
    const stroke = normalizeStroke(row);
    if (!stroke) return false;
    const index = strokes.findIndex((saved) => (stroke.client_id && saved.client_id === stroke.client_id)
      || (stroke.id !== null && saved.id !== null && String(saved.id) === String(stroke.id)));
    if (index >= 0) strokes[index] = stroke;
    else strokes.push(stroke);
    return true;
  }

  function removeStroke(row) {
    if (!row) return false;
    const before = strokes.length;
    const id = row.id === undefined || row.id === null ? null : String(row.id);
    const clientId = typeof row.client_id === "string" ? row.client_id : "";
    for (let index = strokes.length - 1; index >= 0; index--) {
      if ((id && String(strokes[index].id) === id) || (clientId && strokes[index].client_id === clientId)) {
        strokes.splice(index, 1);
      }
    }
    return strokes.length !== before;
  }

  function drawStroke(stroke) {
    const points = stroke.points;
    if (!points.length) return;
    context.save();
    context.strokeStyle = stroke.color;
    context.fillStyle = stroke.color;
    context.lineWidth = stroke.line_width;
    context.lineCap = "round";
    context.lineJoin = "round";
    if (points.length === 1) {
      context.beginPath();
      context.arc(points[0][0] * boardWidth, points[0][1] * boardHeight, stroke.line_width / 2, 0, Math.PI * 2);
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

  function redrawCanvas() {
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.clearRect(0, 0, boardWidth, boardHeight);
    strokes.forEach(drawStroke);
    if (currentStroke) drawStroke(currentStroke);
    emptyHint.hidden = strokes.length > 0 || Boolean(currentStroke);
  }

  function resizeCanvas() {
    const bounds = canvas.getBoundingClientRect();
    boardWidth = Math.max(1, bounds.width);
    boardHeight = Math.max(1, bounds.height);
    pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(boardWidth * pixelRatio);
    canvas.height = Math.round(boardHeight * pixelRatio);
    redrawCanvas();
  }

  function getPoint(event) {
    const bounds = canvas.getBoundingClientRect();
    return [
      Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)),
      Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height))
    ];
  }

  function drawSegment(from, to, stroke) {
    context.save();
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.strokeStyle = stroke.color;
    context.fillStyle = stroke.color;
    context.lineWidth = stroke.line_width;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.beginPath();
    if (!from) {
      context.arc(to[0] * boardWidth, to[1] * boardHeight, stroke.line_width / 2, 0, Math.PI * 2);
      context.fill();
    } else {
      context.moveTo(from[0] * boardWidth, from[1] * boardHeight);
      context.lineTo(to[0] * boardWidth, to[1] * boardHeight);
      context.stroke();
    }
    context.restore();
  }

  async function saveStroke(stroke) {
    try {
      const response = await fetch("/api/canvas", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          clientId: stroke.client_id,
          color: stroke.color,
          width: stroke.line_width,
          points: stroke.points
        })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.stroke) {
        throw new Error(payload.error || "Canvas API returned " + response.status);
      }
      upsertStroke(payload.stroke);
      redrawCanvas();
      showFeedback("");
    } catch (error) {
      console.error("Could not save canvas stroke:", error);
      const saved = strokes.find((item) => item.client_id === stroke.client_id);
      if (saved && saved.id === null) removeStroke({ client_id: stroke.client_id });
      redrawCanvas();
      showFeedback(error instanceof Error ? error.message : "Não foi possível salvar o traço.");
    }
  }

  function handlePointerDown(event) {
    if (event.button !== undefined && event.button !== 0) return;
    event.preventDefault();
    const point = getPoint(event);
    currentStroke = {
      id: null,
      client_id: window.crypto.randomUUID(),
      color: tool === "eraser" ? BOARD_COLOR : colorInput.value,
      line_width: Number(widthInput.value),
      points: [point]
    };
    canvas.setPointerCapture(event.pointerId);
    drawSegment(null, point, currentStroke);
    emptyHint.hidden = true;
  }

  function handlePointerMove(event) {
    if (!currentStroke) return;
    const events = typeof event.getCoalescedEvents === "function" ? event.getCoalescedEvents() : [event];
    for (const sample of events) {
      const point = getPoint(sample);
      const last = currentStroke.points[currentStroke.points.length - 1];
      if (Math.hypot(point[0] - last[0], point[1] - last[1]) < 0.00015) continue;
      if (currentStroke.points.length < MAX_POINTS) currentStroke.points.push(point);
      else currentStroke.points[currentStroke.points.length - 1] = point;
      drawSegment(last, point, currentStroke);
    }
  }

  function finishStroke(event) {
    if (!currentStroke) return;
    if (event && canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    const finished = currentStroke;
    currentStroke = null;
    upsertStroke(finished);
    redrawCanvas();
    saveStroke(finished);
  }

  function setTool(nextTool) {
    tool = nextTool;
    const penActive = tool === "pen";
    penTool.classList.toggle("is-active", penActive);
    penTool.setAttribute("aria-pressed", String(penActive));
    eraserTool.classList.toggle("is-active", !penActive);
    eraserTool.setAttribute("aria-pressed", String(!penActive));
    colorInput.disabled = !penActive;
  }

  async function loadSavedStrokes() {
    const response = await fetch("/api/canvas", { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error("Canvas API returned " + response.status);
    const payload = await response.json();
    if (!Array.isArray(payload.strokes)) throw new Error("Canvas API returned an invalid response");
    payload.strokes.forEach(upsertStroke);
    redrawCanvas();
  }

  function handleBroadcast(message, type) {
    const payload = message && message.payload ? message.payload : message;
    const row = type === "DELETE" ? payload.old : payload.new;
    const changed = type === "DELETE" ? removeStroke(row) : upsertStroke(row);
    if (changed) redrawCanvas();
  }

  canvas.addEventListener("pointerdown", handlePointerDown);
  canvas.addEventListener("pointermove", handlePointerMove);
  canvas.addEventListener("pointerup", finishStroke);
  canvas.addEventListener("pointercancel", finishStroke);
  penTool.addEventListener("click", () => setTool("pen"));
  eraserTool.addEventListener("click", () => setTool("eraser"));
  widthInput.addEventListener("input", () => { widthValue.value = widthInput.value + " px"; });
  window.addEventListener("resize", resizeCanvas);
  if ("ResizeObserver" in window) new ResizeObserver(resizeCanvas).observe(canvas.parentElement);
  resizeCanvas();

  loadSavedStrokes().catch((error) => {
    console.error("Could not load saved canvas strokes:", error);
    showFeedback("Não foi possível carregar os desenhos salvos.");
  });

  if (!window.supabase || typeof window.supabase.createClient !== "function") {
    setStatus("error", "O serviço de conexão não carregou.");
    showFeedback("Atualize a página para tentar conectar novamente.");
    return;
  }

  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
  client.channel("canvas:shared")
    .on("broadcast", { event: "INSERT" }, (message) => handleBroadcast(message, "INSERT"))
    .on("broadcast", { event: "DELETE" }, (message) => handleBroadcast(message, "DELETE"))
    .subscribe((status) => {
      if (status === "SUBSCRIBED") {
        setStatus("connected", "Conectado · ao vivo");
        loadSavedStrokes().catch((error) => {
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
