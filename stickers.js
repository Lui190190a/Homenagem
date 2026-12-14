(() => {
  const $ = (id) => document.getElementById(id);
  const stage = $('stage');
  const context = stage.getContext('2d');
  const shell = $('canvasShell');
  const SIZE = { width: 900, height: 620 };
  const MAX_UPLOAD = 40 * 1024 * 1024;
  const MAX_EXPORT = 2048;
  const MAX_SIDE = 2048;          // fotos maiores são reduzidas ao abrir (a figurinha nunca precisa de mais)
  const SITE_EXPORT = 800;        // tamanho do PNG leve para o site
  const HISTORY_CHARS = 60e6;     // limite de memória do desfazer, por figurinha
  const HISTORY_LIMIT = 8;

  let items = [];
  let selectedId = null;
  let mode = 'move';
  let pickingBackground = false;
  let moving = null;
  let painting = null;
  let panning = null;
  let zoom = 1;
  let pan = { x: 0, y: 0 };
  let saveTimer = null;
  let backgroundTimer = null;
  let userStarted = false;
  let databasePromise = null;

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const current = () => items.find((item) => item.id === selectedId);
  const makeId = () => crypto.randomUUID?.() || Math.random().toString(36).slice(2);

  function announce(message) {
    $('status').textContent = message;
  }

  function imageCanvas(item) {
    if (item.img instanceof HTMLCanvasElement) return item.img;
    const canvas = document.createElement('canvas');
    canvas.width = item.originalImg.naturalWidth;
    canvas.height = item.originalImg.naturalHeight;
    canvas.getContext('2d').drawImage(item.img, 0, 0);
    item.img = canvas;
    return canvas;
  }

  function updateView() {
    stage.style.transform = `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`;
    shell.classList.toggle('is-panning', Boolean(panning));
    $('zoom').value = Math.round(zoom * 100);
    $('zoomValue').textContent = `${Math.round(zoom * 100)}%`;
  }

  function render({ layers = true, skipOutline = false } = {}) {
    context.clearRect(0, 0, stage.width, stage.height);
    for (const item of items) {
      const width = item.baseW * item.scale;
      const height = item.baseH * item.scale;
      context.save();
      context.translate(item.x, item.y);
      context.rotate((item.rotation * Math.PI) / 180);
      context.scale(item.flip ? -1 : 1, 1);

      if (item.shadow > 0) {
        context.shadowColor = 'rgba(0,0,0,.55)';
        context.shadowBlur = item.shadow;
        context.shadowOffsetY = item.shadow * 0.35;
      }
      if (item.outline > 0 && !(skipOutline && item.id === selectedId)) {
        const border = outlineCanvas(item, width, height);
        context.drawImage(border, -width / 2 - item.outline - 2, -height / 2 - item.outline - 2);
      }
      context.drawImage(item.img, -width / 2, -height / 2, width, height);
      context.restore();

      if (item.id === selectedId && mode === 'move') {
        context.save();
        context.translate(item.x, item.y);
        context.rotate((item.rotation * Math.PI) / 180);
        context.strokeStyle = '#c9b58b';
        context.lineWidth = 1.5;
        context.setLineDash([6, 4]);
        context.strokeRect(-width / 2 - 5, -height / 2 - 5, width + 10, height + 10);
        context.setLineDash([]);
        for (const [x, y] of [
          [-width / 2 - 5, -height / 2 - 5], [width / 2 + 5, -height / 2 - 5],
          [-width / 2 - 5, height / 2 + 5], [width / 2 + 5, height / 2 + 5],
        ]) {
          context.fillStyle = '#17221d';
          context.strokeStyle = '#c9b58b';
          context.beginPath();
          context.rect(x - 4, y - 4, 8, 8);
          context.fill();
          context.stroke();
        }
        context.restore();
      }
    }

    $('stageHint').style.display = items.length ? 'none' : 'block';
    $('selectionLabel').textContent = current()?.name || 'Quadro de composição';
    $('layerCount').textContent = items.length;
    if (layers) drawLayers();
    syncControls();
  }

  function drawLayers() {
    const list = $('layerList');
    list.replaceChildren();
    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-layers';
      empty.textContent = 'Suas imagens aparecem aqui.';
      list.append(empty);
      return;
    }
    [...items].reverse().forEach((item, index) => {
      const row = document.createElement('button');
      row.className = `layer-item${item.id === selectedId ? ' selected' : ''}`;
      row.type = 'button';
      row.onclick = () => { selectedId = item.id; render(); };
      const thumb = document.createElement('img');
      thumb.className = 'thumb';
      thumb.src = item.url;
      thumb.alt = '';
      const name = document.createElement('span');
      name.className = 'layer-name';
      name.textContent = item.name;
      const number = document.createElement('span');
      number.className = 'layer-number';
      number.textContent = items.length - index;
      row.append(thumb, name, number);
      list.append(row);
    });
  }

  function syncControls() {
    const item = current();
    for (const control of document.querySelectorAll('.inspector input, .inspector button')) {
      if (control.id !== 'zoom' && control.id !== 'fitView') control.disabled = !item;
    }
    $('pickBg').classList.toggle('active', pickingBackground);
    $('moveMode').classList.toggle('is-selected', mode === 'move');
    $('eraseMode').classList.toggle('is-selected', mode === 'erase');
    $('restoreMode').classList.toggle('is-selected', mode === 'restore');
    $('undoAction').disabled = !item?.undoHistory?.length;
    $('redoAction').disabled = !item?.redoHistory?.length;
    if (!item) return;

    $('outlineColor').value = item.outlineColor;
    $('outlineSize').value = item.outline;
    $('outlineValue').textContent = `${item.outline} px`;
    $('shadowSize').value = item.shadow;
    $('shadowValue').textContent = item.shadow;
    $('scale').value = Math.round(item.scale * 100);
    $('scaleValue').textContent = `${Math.round(item.scale * 100)}%`;
    $('rotation').value = item.rotation;
    $('rotationValue').textContent = `${item.rotation}°`;
    $('brushSize').value = item.brushSize;
    $('brushValue').textContent = `${item.brushSize} px`;
    $('toleranceValue').textContent = $('tolerance').value;
  }

  function outlineCanvas(item, width, height, thickness = item.outline) {
    const key = [Math.ceil(width), Math.ceil(height), thickness, item.outlineColor, item.revision].join('|');
    if (item.outlineCache?.key === key) return item.outlineCache.canvas;

    const pad = thickness + 2;
    const sourceWidth = Math.max(1, Math.ceil(width));
    const sourceHeight = Math.max(1, Math.ceil(height));
    const mask = document.createElement('canvas');
    mask.width = sourceWidth;
    mask.height = sourceHeight;
    const maskContext = mask.getContext('2d');
    maskContext.drawImage(item.img, 0, 0, sourceWidth, sourceHeight);
    maskContext.globalCompositeOperation = 'source-in';
    maskContext.fillStyle = item.outlineColor;
    maskContext.fillRect(0, 0, sourceWidth, sourceHeight);

    const result = document.createElement('canvas');
    result.width = Math.ceil(width + pad * 2);
    result.height = Math.ceil(height + pad * 2);
    const resultContext = result.getContext('2d');
    const steps = Math.max(48, Math.min(180, Math.ceil(thickness * 3)));
    for (let step = 0; step < steps; step += 1) {
      const angle = (step * Math.PI * 2) / steps;
      resultContext.drawImage(mask, pad + Math.cos(angle) * thickness, pad + Math.sin(angle) * thickness, width, height);
    }
    item.outlineCache = { key, canvas: result };
    return result;
  }

  function loadFile(file) {
    userStarted = true;
    if (!file.type.match(/^image\/(png|jpeg|webp)$/)) {
      announce('Escolha um arquivo PNG, JPG ou WebP.');
      return;
    }
    if (file.size > MAX_UPLOAD) {
      announce('Essa imagem passa do limite de 40 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const first = new Image();
      first.onload = async () => {
        let image = first;
        let data = reader.result;
        if (Math.max(first.naturalWidth, first.naturalHeight) > MAX_SIDE) {
          // Foto grande: reduz uma vez, aqui. Gasta bem menos memória e não perde nada que apareça no site.
          const ratio = MAX_SIDE / Math.max(first.naturalWidth, first.naturalHeight);
          const small = document.createElement('canvas');
          small.width = Math.round(first.naturalWidth * ratio);
          small.height = Math.round(first.naturalHeight * ratio);
          const smallContext = small.getContext('2d');
          smallContext.imageSmoothingQuality = 'high';
          smallContext.drawImage(first, 0, 0, small.width, small.height);
          data = small.toDataURL(file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.92);
          try { image = await loadImage(data); } catch (error) { image = first; data = reader.result; }
        }
        const factor = Math.min(1, 620 / image.width, 470 / image.height);
        const item = {
          id: makeId(), name: file.name.replace(/\.[^.]+$/, ''), img: image, originalImg: image,
          url: data, source: data, baseW: image.width * factor, baseH: image.height * factor,
          x: SIZE.width / 2, y: SIZE.height / 2, scale: 1, rotation: 0, flip: false,
          outline: 10, outlineColor: '#ffffff', shadow: 0, brushSize: 24,
          bgColor: null, revision: 0, undoHistory: [], redoHistory: [],
        };
        items.push(item);
        selectedId = item.id;
        mode = 'move';
        render();
        scheduleSave();
        announce('Imagem adicionada.');
      };
      first.onerror = () => announce('Não foi possível abrir esta imagem.');
      first.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  $('imageFiles').addEventListener('change', (event) => {
    [...event.target.files].forEach(loadFile);
    event.target.value = '';
  });
  shell.addEventListener('dragover', (event) => { event.preventDefault(); shell.style.outline = '2px solid #c9b58b'; });
  shell.addEventListener('dragleave', () => { shell.style.outline = ''; });
  shell.addEventListener('drop', (event) => {
    event.preventDefault();
    shell.style.outline = '';
    [...event.dataTransfer.files].forEach(loadFile);
  });

  function stagePoint(event) {
    const rect = stage.getBoundingClientRect();
    const unscaledWidth = rect.width / zoom;
    const unscaledHeight = rect.height / zoom;
    return {
      x: ((event.clientX - rect.left) / zoom) * (stage.width / unscaledWidth),
      y: ((event.clientY - rect.top) / zoom) * (stage.height / unscaledHeight),
    };
  }

  function hitTest(point, item) {
    const width = item.baseW * item.scale;
    const height = item.baseH * item.scale;
    const dx = point.x - item.x;
    const dy = point.y - item.y;
    const radians = (-item.rotation * Math.PI) / 180;
    const x = (dx * Math.cos(radians) - dy * Math.sin(radians)) * (item.flip ? -1 : 1);
    const y = dx * Math.sin(radians) + dy * Math.cos(radians);
    return Math.abs(x) <= width / 2 && Math.abs(y) <= height / 2;
  }

  function imagePoint(point, item) {
    const dx = point.x - item.x;
    const dy = point.y - item.y;
    const radians = (-item.rotation * Math.PI) / 180;
    const localX = (dx * Math.cos(radians) - dy * Math.sin(radians)) * (item.flip ? -1 : 1);
    const localY = dx * Math.sin(radians) + dy * Math.cos(radians);
    const canvas = imageCanvas(item);
    return {
      x: clamp((localX / (item.baseW * item.scale) + 0.5) * canvas.width, 0, canvas.width),
      y: clamp((localY / (item.baseH * item.scale) + 0.5) * canvas.height, 0, canvas.height),
    };
  }

  function beginHistory(item) {
    const canvas = imageCanvas(item);
    item.undoHistory.push(canvas.toDataURL('image/png'));
    while (item.undoHistory.length > HISTORY_LIMIT
      || (item.undoHistory.length > 1 && item.undoHistory.reduce((sum, entry) => sum + entry.length, 0) > HISTORY_CHARS)) item.undoHistory.shift();
    item.redoHistory = [];
  }

  function loadImage(dataUrl) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = dataUrl;
    });
  }

  async function stepHistory(from, to) {
    const item = current();
    if (!item || !from.length) return;
    const canvas = imageCanvas(item);
    to.push(canvas.toDataURL('image/png'));
    try {
      item.img = await loadImage(from.pop());
      item.url = item.img.src;
      item.revision += 1;
      item.outlineCache = null;
      render();
      scheduleSave();
    } catch {
      announce('Não foi possível recuperar essa edição.');
    }
  }

  function removeConnectedBackground(item) {
    const width = item.originalImg.naturalWidth;
    const height = item.originalImg.naturalHeight;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const pixelContext = canvas.getContext('2d', { willReadFrequently: true });
    pixelContext.drawImage(item.originalImg, 0, 0);
    const pixels = pixelContext.getImageData(0, 0, width, height);
    const data = pixels.data;
    const [red, green, blue] = item.bgColor;
    const tolerance = Number($('tolerance').value);
    const visited = new Uint8Array(width * height);
    const stack = [];

    for (let x = 0; x < width; x += 1) stack.push(x, (height - 1) * width + x);
    for (let y = 1; y < height - 1; y += 1) stack.push(y * width, y * width + width - 1);

    while (stack.length) {
      const index = stack.pop();
      if (index < 0 || index >= width * height || visited[index]) continue;
      visited[index] = 1;
      const offset = index * 4;
      if (!data[offset + 3]) continue;
      const distance = Math.hypot(data[offset] - red, data[offset + 1] - green, data[offset + 2] - blue);
      if (distance > tolerance * 1.732) continue;
      data[offset + 3] = 0;
      const x = index % width;
      const y = (index / width) | 0;
      if (x > 0) stack.push(index - 1);
      if (x < width - 1) stack.push(index + 1);
      if (y > 0) stack.push(index - width);
      if (y < height - 1) stack.push(index + width);
    }

    pixelContext.putImageData(pixels, 0, 0);
    item.img = canvas;
    item.url = canvas.toDataURL('image/png');
    item.revision += 1;
    item.outlineCache = null;
    render();
    scheduleSave();
    announce('Fundo removido. Amplie a imagem para corrigir as bordas.');
  }

  function colorAt(point, item) {
    const x = clamp(Math.floor(point.x), 0, item.originalImg.naturalWidth - 1);
    const y = clamp(Math.floor(point.y), 0, item.originalImg.naturalHeight - 1);
    if (!item.sampleCanvas) {
      item.sampleCanvas = document.createElement('canvas');
      item.sampleCanvas.width = item.originalImg.naturalWidth;
      item.sampleCanvas.height = item.originalImg.naturalHeight;
      item.sampleCanvas.getContext('2d').drawImage(item.originalImg, 0, 0);
    }
    return item.sampleCanvas.getContext('2d', { willReadFrequently: true }).getImageData(x, y, 1, 1).data;
  }

  function brushPixels(item) {
    return item.brushSize * (imageCanvas(item).width / (item.baseW * item.scale));
  }

  function paintSegment(item, first, last, brushMode) {
    const canvas = imageCanvas(item);
    const c = canvas.getContext('2d');
    const radius = brushPixels(item) / 2;
    const distance = Math.hypot(last.x - first.x, last.y - first.y);
    const count = Math.max(1, Math.ceil(distance / Math.max(1, radius / 2)));
    const points = [];
    for (let i = 0; i <= count; i += 1) {
      const t = i / count;
      points.push({ x: first.x + (last.x - first.x) * t, y: first.y + (last.y - first.y) * t });
    }

    if (brushMode === 'erase') {
      c.save();
      c.globalCompositeOperation = 'destination-out';
      c.beginPath();
      c.moveTo(first.x, first.y);
      c.lineTo(last.x, last.y);
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.lineWidth = radius * 2;
      c.strokeStyle = '#000';
      c.stroke();
      c.restore();
    } else {
      const bounds = points.reduce((box, point) => ({
        left: Math.min(box.left, point.x), top: Math.min(box.top, point.y),
        right: Math.max(box.right, point.x), bottom: Math.max(box.bottom, point.y),
      }), { left: first.x, top: first.y, right: last.x, bottom: last.y });
      const left = clamp(Math.floor(bounds.left - radius - 2), 0, canvas.width);
      const top = clamp(Math.floor(bounds.top - radius - 2), 0, canvas.height);
      const right = clamp(Math.ceil(bounds.right + radius + 2), 0, canvas.width);
      const bottom = clamp(Math.ceil(bounds.bottom + radius + 2), 0, canvas.height);
      c.save();
      c.beginPath();
      for (const point of points) {
        c.moveTo(point.x + radius, point.y);
        c.arc(point.x, point.y, radius, 0, Math.PI * 2);
      }
      c.clip();
      c.drawImage(item.originalImg, left, top, right - left, bottom - top, left, top, right - left, bottom - top);
      c.restore();
    }
    item.revision += 1;
    item.outlineCache = null;
  }

  function startPainting(event, item, point) {
    const pixel = imagePoint(point, item);
    beginHistory(item);
    painting = { id: item.id, last: pixel, mode };
    paintSegment(item, pixel, pixel, mode);
    stage.setPointerCapture(event.pointerId);
    render({ layers: false, skipOutline: true });
  }

  stage.addEventListener('pointerdown', (event) => {
    const point = stagePoint(event);
    const item = current();
    if (pickingBackground && item && hitTest(point, item)) {
      const pixel = colorAt(imagePoint(point, item), item);
      if (pixel[3] < 20) {
        announce('Escolha uma cor opaca do fundo.');
        return;
      }
      beginHistory(item);
      item.bgColor = [pixel[0], pixel[1], pixel[2]];
      pickingBackground = false;
      removeConnectedBackground(item);
      return;
    }

    if (mode !== 'move' && item && hitTest(point, item)) {
      startPainting(event, item, point);
      return;
    }

    const hit = [...items].reverse().find((candidate) => hitTest(point, candidate));
    if (mode === 'move' && hit) {
      selectedId = hit.id;
      moving = { id: hit.id, dx: point.x - hit.x, dy: point.y - hit.y };
      stage.setPointerCapture(event.pointerId);
      render();
      return;
    }

    if (zoom > 1 && mode === 'move') {
      panning = { x: event.clientX - pan.x, y: event.clientY - pan.y };
      stage.setPointerCapture(event.pointerId);
      render({ layers: false });
      return;
    }

    selectedId = hit?.id || null;
    render();
  });

  stage.addEventListener('pointermove', (event) => {
    if (panning) {
      pan = { x: event.clientX - panning.x, y: event.clientY - panning.y };
      updateView();
      return;
    }
    if (painting) {
      const item = items.find((candidate) => candidate.id === painting.id);
      if (!item) return;
      const next = imagePoint(stagePoint(event), item);
      paintSegment(item, painting.last, next, painting.mode);
      painting.last = next;
      render({ layers: false, skipOutline: true });
      return;
    }
    if (moving) {
      const point = stagePoint(event);
      const item = items.find((candidate) => candidate.id === moving.id);
      if (item) {
        item.x = point.x - moving.dx;
        item.y = point.y - moving.dy;
        render({ layers: false });
      }
      return;
    }
    stage.style.cursor = pickingBackground ? 'crosshair' : mode === 'move' ? 'grab' : 'crosshair';
  });

  function finishPointer() {
    if (painting) {
      const item = items.find((candidate) => candidate.id === painting.id);
      if (item) {
        item.bgColor = null;
        item.url = imageCanvas(item).toDataURL('image/png');
        render();
        scheduleSave();
      }
    } else if (moving) {
      scheduleSave();
    }
    painting = null;
    moving = null;
    panning = null;
    updateView();
    render({ layers: false });
  }
  stage.addEventListener('pointerup', finishPointer);
  stage.addEventListener('pointercancel', finishPointer);

  function setMode(nextMode) {
    mode = nextMode;
    pickingBackground = false;
    syncControls();
    const messages = { move: 'Arraste para mover a figurinha.', erase: 'Pinte sobre a imagem para apagar.', restore: 'Pinte para recuperar partes da imagem original.' };
    announce(messages[mode]);
  }
  $('moveMode').onclick = () => setMode('move');
  $('eraseMode').onclick = () => setMode('erase');
  $('restoreMode').onclick = () => setMode('restore');
  $('pickBg').onclick = () => {
    pickingBackground = !pickingBackground;
    mode = 'move';
    syncControls();
    announce(pickingBackground ? 'Clique numa cor de fundo que encoste na borda da imagem.' : '');
  };

  $('tolerance').oninput = () => {
    syncControls();
    clearTimeout(backgroundTimer);
    backgroundTimer = setTimeout(() => { if (current()?.bgColor) removeConnectedBackground(current()); }, 100);
  };
  $('brushSize').oninput = () => { syncControls(); };
  $('undoAction').onclick = () => stepHistory(current()?.undoHistory || [], current()?.redoHistory || []);
  $('redoAction').onclick = () => stepHistory(current()?.redoHistory || [], current()?.undoHistory || []);
  $('undoCut').onclick = () => {
    const item = current();
    if (!item) return;
    beginHistory(item);
    item.img = item.originalImg;
    item.url = item.source;
    item.bgColor = null;
    item.revision += 1;
    item.outlineCache = null;
    render();
    scheduleSave();
    announce('Imagem original restaurada.');
  };

  $('outlineColor').oninput = (event) => { const item = current(); if (item) { item.outlineColor = event.target.value; item.outlineCache = null; render(); scheduleSave(); } };
  $('outlineSize').oninput = (event) => { const item = current(); if (item) { item.outline = Number(event.target.value); render(); scheduleSave(); } };
  $('shadowSize').oninput = (event) => { const item = current(); if (item) { item.shadow = Number(event.target.value); render(); scheduleSave(); } };
  $('scale').oninput = (event) => { const item = current(); if (item) { item.scale = Number(event.target.value) / 100; render(); scheduleSave(); } };
  $('rotation').oninput = (event) => { const item = current(); if (item) { item.rotation = Number(event.target.value); render(); scheduleSave(); } };
  $('flipH').onclick = () => { const item = current(); if (item) { item.flip = !item.flip; render(); scheduleSave(); } };
  $('resetTransform').onclick = () => { const item = current(); if (item) { item.x = SIZE.width / 2; item.y = SIZE.height / 2; item.scale = 1; item.rotation = 0; item.flip = false; render(); scheduleSave(); } };
  $('deleteLayer').onclick = () => { items = items.filter((item) => item.id !== selectedId); selectedId = items.at(-1)?.id || null; render(); scheduleSave(); };
  $('bringFront').onclick = () => { const index = items.findIndex((item) => item.id === selectedId); if (index >= 0) { items.push(items.splice(index, 1)[0]); render(); scheduleSave(); } };
  $('sendBack').onclick = () => { const index = items.findIndex((item) => item.id === selectedId); if (index >= 0) { items.unshift(items.splice(index, 1)[0]); render(); scheduleSave(); } };

  $('zoom').oninput = (event) => {
    zoom = Number(event.target.value) / 100;
    updateView();
  };
  $('fitView').onclick = () => { zoom = 1; pan = { x: 0, y: 0 }; updateView(); };

  function exportSticker(item, maxExport = MAX_EXPORT) {
    const sourceWidth = item.originalImg.naturalWidth;
    const sourceHeight = item.originalImg.naturalHeight;
    const radians = (item.rotation * Math.PI) / 180;
    const rawWidth = sourceWidth * item.scale;
    const rawHeight = sourceHeight * item.scale;
    const rotatedWidth = Math.abs(rawWidth * Math.cos(radians)) + Math.abs(rawHeight * Math.sin(radians));
    const rotatedHeight = Math.abs(rawHeight * Math.cos(radians)) + Math.abs(rawWidth * Math.sin(radians));
    const outputScale = Math.min(1, maxExport / Math.max(rotatedWidth, rotatedHeight));
    let width = rawWidth * outputScale;
    let height = rawHeight * outputScale;
    let border = item.outline * (width / (item.baseW * item.scale));
    let shadow = item.shadow * (width / (item.baseW * item.scale));
    let margin = border + shadow + 14;
    let outWidth = Math.ceil(Math.abs(width * Math.cos(radians)) + Math.abs(height * Math.sin(radians)) + margin * 2);
    let outHeight = Math.ceil(Math.abs(height * Math.cos(radians)) + Math.abs(width * Math.sin(radians)) + margin * 2);
    const finalScale = Math.min(1, maxExport / Math.max(outWidth, outHeight));
    width *= finalScale;
    height *= finalScale;
    border *= finalScale;
    shadow *= finalScale;
    margin *= finalScale;
    outWidth = Math.ceil(Math.abs(width * Math.cos(radians)) + Math.abs(height * Math.sin(radians)) + margin * 2);
    outHeight = Math.ceil(Math.abs(height * Math.cos(radians)) + Math.abs(width * Math.sin(radians)) + margin * 2);
    const out = document.createElement('canvas');
    out.width = outWidth;
    out.height = outHeight;
    const c = out.getContext('2d');
    c.translate(outWidth / 2, outHeight / 2);
    c.rotate(radians);
    c.scale(item.flip ? -1 : 1, 1);
    if (border > 0) {
      const outline = outlineCanvas(item, width, height, border);
      if (shadow > 0) {
        c.shadowColor = 'rgba(0,0,0,.55)';
        c.shadowBlur = shadow;
        c.shadowOffsetY = shadow * 0.35;
      }
      c.drawImage(outline, -width / 2 - border - 2, -height / 2 - border - 2);
    }
    if (shadow > 0) {
      c.shadowColor = 'rgba(0,0,0,.55)';
      c.shadowBlur = shadow;
      c.shadowOffsetY = shadow * 0.35;
    }
    c.drawImage(item.img, -width / 2, -height / 2, width, height);
    return out;
  }

  function downloadSticker(maxExport, suffix) {
    const item = current();
    if (!item) { announce('Selecione uma figurinha para baixar.'); return; }
    const output = exportSticker(item, maxExport);
    const link = document.createElement('a');
    link.download = `${item.name || 'figurinha'}${suffix}.png`;
    link.href = output.toDataURL('image/png');
    link.click();
    announce(`PNG transparente pronto · ${output.width} × ${output.height} px.`);
  }
  $('exportPng').onclick = () => downloadSticker(MAX_EXPORT, '');
  $('exportLight').onclick = () => downloadSticker(SITE_EXPORT, '-site');

  function projectObject() {
    return {
      format: 'oficina-figurinhas', version: 1, selected: selectedId,
      items: items.map((item) => ({
        id: item.id, name: item.name, url: item.url, source: item.source === item.url ? undefined : item.source,
        baseW: item.baseW, baseH: item.baseH, x: item.x, y: item.y,
        scale: item.scale, rotation: item.rotation, flip: item.flip,
        outline: item.outline, outlineColor: item.outlineColor, shadow: item.shadow,
        brushSize: item.brushSize, bgColor: item.bgColor,
      })),
    };
  }

  $('saveProject').onclick = () => {
    const blob = new Blob([JSON.stringify(projectObject(), null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'minhas-figurinhas.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    announce('Cópia do projeto baixada.');
  };

  $('openProject').onclick = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const project = JSON.parse(await file.text());
        if (project.format !== 'oficina-figurinhas' || !Array.isArray(project.items)) throw new Error('invalid');
        items = await Promise.all(project.items.map(async (entry) => ({
          ...entry, source: entry.source || entry.url,
          img: await loadImage(entry.url),
          originalImg: await loadImage(entry.source || entry.url),
          revision: 0, undoHistory: [], redoHistory: [], brushSize: entry.brushSize || 24,
        })));
        selectedId = project.selected || items.at(-1)?.id || null;
        render();
        scheduleSave();
        announce('Projeto aberto.');
      } catch {
        announce('Esse arquivo não parece ser um projeto válido.');
      }
    };
    input.click();
  };

  function openDatabase() {
    if (databasePromise) return databasePromise;
    databasePromise = new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) { reject(new Error('IndexedDB indisponível')); return; }
      const request = indexedDB.open('oficina-figurinhas', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('drafts');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return databasePromise;
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    $('draftState').textContent = 'Salvando…';
    saveTimer = setTimeout(async () => {
      try {
        const db = await openDatabase();
        await new Promise((resolve, reject) => {
          const transaction = db.transaction('drafts', 'readwrite');
          transaction.objectStore('drafts').put(projectObject(), 'current');
          transaction.oncomplete = resolve;
          transaction.onerror = () => reject(transaction.error);
        });
        $('draftState').textContent = 'Salvo neste aparelho';
      } catch {
        $('draftState').textContent = 'Use “Salvar projeto” para guardar uma cópia';
      }
    }, 450);
  }

  async function restoreDraft() {
    try {
      const db = await openDatabase();
      const draft = await new Promise((resolve, reject) => {
        const request = db.transaction('drafts').objectStore('drafts').get('current');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      if (!draft?.items?.length || userStarted) return;
      const recovered = await Promise.all(draft.items.map(async (entry) => ({
        ...entry, source: entry.source || entry.url,
        img: await loadImage(entry.url),
        originalImg: await loadImage(entry.source || entry.url),
        revision: 0, undoHistory: [], redoHistory: [], brushSize: entry.brushSize || 24,
      })));
      if (userStarted) return;
      items = recovered;
      selectedId = draft.selected || items.at(-1)?.id || null;
      render();
      $('draftState').textContent = 'Salvo neste aparelho';
    } catch {
      $('draftState').textContent = 'Os projetos ficam somente neste aparelho';
    }
  }

  window.addEventListener('keydown', (event) => {
    if ((event.key === 'Delete' || event.key === 'Backspace') && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
      $('deleteLayer').click();
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      (event.shiftKey ? $('redoAction') : $('undoAction')).click();
    }
    if (event.key === 'Escape' && pickingBackground) {
      pickingBackground = false;
      syncControls();
      announce('');
    }
  });

  updateView();
  render();
  restoreDraft();
})();

