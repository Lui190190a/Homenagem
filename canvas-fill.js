/*
  Balde de tinta do mural.

  Este arquivo roda em dois lugares:
  - na página, onde expõe window.CanvasFill.fill(...);
  - num Web Worker (o próprio arquivo é carregado com new Worker), para o
    preenchimento não travar o desenho em celulares fracos.
  Se o Worker não puder ser criado, o preenchimento roda na página mesmo.
*/
(function (root) {
  "use strict";

  const LITTLE_ENDIAN = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;

  function pack(r, g, b) {
    return LITTLE_ENDIAN
      ? ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0
      : ((r << 24) | (g << 16) | (b << 8) | 255) >>> 0;
  }

  function channels(value) {
    return LITTLE_ENDIAN
      ? [value & 255, (value >>> 8) & 255, (value >>> 16) & 255]
      : [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255];
  }

  /**
   * Preenche, no lugar, a região contínua de cor idêntica à da semente.
   * Depois pinta uma camada de pixels suavizados (antialias) ao redor, com
   * tolerância, sem deixar a tinta atravessar o contorno.
   * Devolve true se algo mudou.
   */
  function floodFill(buffer, width, height, seedX, seedY, rgb, edgeTolerance) {
    const px = new Uint32Array(buffer);
    const seedIndex = Math.min(height - 1, Math.max(0, seedY)) * width + Math.min(width - 1, Math.max(0, seedX));
    const target = px[seedIndex];
    const fill = pack(rgb[0], rgb[1], rgb[2]);
    if (target === fill) return false;

    // Varredura por linhas: cada trecho horizontal é pintado de uma vez.
    const spans = [];
    const stack = [seedIndex];
    while (stack.length) {
      const index = stack.pop();
      if (px[index] !== target) continue;
      const y = (index / width) | 0;
      const row = y * width;
      let left = index - row;
      let right = left;
      while (left > 0 && px[row + left - 1] === target) left--;
      while (right < width - 1 && px[row + right + 1] === target) right++;
      for (let x = left; x <= right; x++) px[row + x] = fill;
      spans.push(y, left, right);
      for (let dy = -1; dy <= 1; dy += 2) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        const nrow = ny * width;
        let inside = false;
        for (let x = left; x <= right; x++) {
          const match = px[nrow + x] === target;
          if (match && !inside) stack.push(nrow + x);
          inside = match;
        }
      }
    }

    // Borda suave: só os vizinhos imediatos do miolo, com tolerância.
    const [tr, tg, tb] = channels(target);
    const tolerance = edgeTolerance;
    const soften = (index) => {
      const value = px[index];
      if (value === fill) return;
      const [r, g, b] = channels(value);
      if (Math.abs(r - tr) <= tolerance && Math.abs(g - tg) <= tolerance && Math.abs(b - tb) <= tolerance) {
        px[index] = fill;
      }
    };
    for (let i = 0; i < spans.length; i += 3) {
      const y = spans[i];
      const left = spans[i + 1];
      const right = spans[i + 2];
      const row = y * width;
      if (left > 0) soften(row + left - 1);
      if (right < width - 1) soften(row + right + 1);
      if (y > 0) for (let x = left; x <= right; x++) soften(row - width + x);
      if (y < height - 1) for (let x = left; x <= right; x++) soften(row + width + x);
    }
    return true;
  }

  // ---- Dentro do Worker ---------------------------------------------------
  const inWorker = typeof root.WorkerGlobalScope !== "undefined" && root instanceof root.WorkerGlobalScope;
  if (inWorker) {
    root.onmessage = (event) => {
      const { id, buffer, width, height, x, y, rgb, edgeTolerance } = event.data;
      let changed = false;
      try {
        changed = floodFill(buffer, width, height, x, y, rgb, edgeTolerance);
      } catch (error) {
        root.postMessage({ id, error: String(error) });
        return;
      }
      root.postMessage({ id, buffer, changed }, [buffer]);
    };
    return;
  }

  // ---- Na página ----------------------------------------------------------
  let worker = null;
  let workerBroken = false;
  let nextId = 1;
  const waiting = new Map();
  const scriptUrl = (document.currentScript && document.currentScript.src) || "canvas-fill.js";

  function failWorker() {
    workerBroken = true;
    if (worker) worker.terminate();
    worker = null;
    for (const entry of waiting.values()) entry.reject(new Error("worker"));
    waiting.clear();
  }

  function getWorker() {
    if (worker || workerBroken || typeof Worker !== "function") return worker;
    try {
      worker = new Worker(scriptUrl);
      worker.onmessage = (event) => {
        const entry = waiting.get(event.data.id);
        if (!entry) return;
        waiting.delete(event.data.id);
        if (event.data.error) entry.reject(new Error(event.data.error));
        else entry.resolve(event.data);
      };
      worker.onerror = failWorker;
    } catch (error) {
      workerBroken = true;
      worker = null;
    }
    return worker;
  }

  /**
   * Preenche uma ImageData. Devolve uma Promise com { imageData, changed }.
   * A ImageData recebida não deve ser usada depois da chamada.
   */
  async function fill(imageData, x, y, rgb, edgeTolerance) {
    const { width, height } = imageData;
    const active = getWorker();
    if (active) {
      try {
        const buffer = imageData.data.buffer;
        const result = await new Promise((resolve, reject) => {
          const id = nextId++;
          waiting.set(id, { resolve, reject });
          active.postMessage({ id, buffer, width, height, x, y, rgb, edgeTolerance }, [buffer]);
        });
        return {
          imageData: new ImageData(new Uint8ClampedArray(result.buffer), width, height),
          changed: result.changed
        };
      } catch (error) {
        failWorker();
        // O buffer foi transferido; quem chamou precisa reler a imagem.
        return { imageData: null, changed: false, retry: true };
      }
    }
    const changed = floodFill(imageData.data.buffer, width, height, x, y, rgb, edgeTolerance);
    return { imageData, changed };
  }

  root.CanvasFill = { fill, floodFill };
})(typeof self !== "undefined" ? self : this);
