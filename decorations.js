(() => {
  const views = {
    home: document.querySelector("#homeView"),
    gate: document.querySelector("#gateView"),
    letter: document.querySelector("#letterView")
  };
  if (!views.home || !views.gate || !views.letter) return;

  const params = new URLSearchParams(location.search);
  let editorMode = params.get("editor") === "1";
  let editorAuthenticated = false;
  let people = [];
  let assets = [];
  let placements = [];
  let selectedId = null;
  let currentType = "home";
  let currentPerson = null;
  let currentLayer = "front";
  let currentWidth = 24;
  let currentRotation = 0;
  let placementArmed = false;
  const saveTimers = new Map();

  const keyFor = (type, personId) => type + ":" + (personId || "");
  const safe = (value) => String(value).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[c]);

  function visibleTarget(type, personId) {
    if (type === "home") return views.home;
    if (type === "envelope") return document.querySelector('.person-card.envelope[data-person-id="' + CSS.escape(personId || "") + '"]');
    if (type === "gate") return views.gate.dataset.personId === personId ? document.querySelector("#gateContent .gate-sheet") : null;
    if (type === "letter") return views.letter.dataset.personId === personId ? document.querySelector("#notebookPaper") : null;
    return null;
  }

  function ensureHost(target, key, layer) {
    const hostKey = key + ":" + layer;
    if (getComputedStyle(target).position === "static") target.style.position = "relative";
    let host = [...target.children].find((node) => node.classList?.contains("site-sticker-host") && node.dataset.key === hostKey);
    if (!host) {
      host = document.createElement("div");
      host.className = "site-sticker-host";
      host.dataset.key = hostKey;
      host.dataset.targetKey = key;
      host.dataset.layer = layer;
      host.setAttribute("aria-hidden", "true");
      target.prepend(host);
    }
    host.style.zIndex = layer === "behind" ? "0" : "10";
    if (editorAuthenticated && target.dataset.stickerEditorListener !== "true") {
      target.addEventListener("pointerdown", beginPlace);
      target.addEventListener("click", (event) => {
        if (target.dataset.stickerPlacementClick === "true") {
          delete target.dataset.stickerPlacementClick;
          event.preventDefault();
          event.stopImmediatePropagation();
        }
      }, true);
      target.dataset.stickerEditorListener = "true";
    }
    return host;
  }

  function allTargets() {
    const result = [{ type: "home", personId: null, target: views.home }];
    for (const card of document.querySelectorAll(".person-card.envelope[data-person-id]")) {
      result.push({ type: "envelope", personId: card.dataset.personId, target: card });
    }
    const gatePerson = views.gate.dataset.personId;
    const gateSheet = document.querySelector("#gateContent .gate-sheet");
    if (gatePerson && gateSheet) result.push({ type: "gate", personId: gatePerson, target: gateSheet });
    const letterPerson = views.letter.dataset.personId;
    const paper = document.querySelector("#notebookPaper");
    if (letterPerson && paper) result.push({ type: "letter", personId: letterPerson, target: paper });
    return result;
  }

  // Na página inicial a figurinha fica presa a uma parte da página (abertura, cartas ou rodapé),
  // com x em % da largura da página e y em % da altura dessa parte. Assim ela acompanha o conteúdo
  // quando a tela muda de tamanho. Figurinhas antigas (sem parte) seguem a regra de antes:
  // y até 30 = fração da abertura (multiplicada por 30), acima disso = % da altura da página.
  const HOME_ANCHORS = { hero: "#homeView .hero-grid", roster: "#homeView .roster-section", footer: "#homeView .home-footer" };
  // Âncoras novas: a figurinha fica presa a um elemento (x e y em % da caixa dele, nos dois eixos),
  // então acompanha esse elemento em qualquer tamanho de tela. As três de cima são as antigas (só leitura).
  const ELEMENT_ANCHORS = {
    "hero-copy": "#homeView .hero-copy",
    "hero-art": "#homeView .hero-art",
    heading: "#homeView .section-heading",
    grid: "#homeView #peopleGrid",
    foot: "#homeView .home-footer"
  };
  const anchorElement = (name) => {
    const selector = ELEMENT_ANCHORS[name] || HOME_ANCHORS[name];
    return selector ? document.querySelector(selector) : null;
  };

  /** Qual parte da página está sob esta altura (ou a mais próxima). */
  function anchorAt(clientX, clientY) {
    let best = null;
    for (const name of Object.keys(ELEMENT_ANCHORS)) {
      const rect = anchorElement(name)?.getBoundingClientRect();
      if (!rect || !rect.height || !rect.width) continue;
      const dx = clientX < rect.left ? rect.left - clientX : clientX > rect.right ? clientX - rect.right : 0;
      const dy = clientY < rect.top ? rect.top - clientY : clientY > rect.bottom ? clientY - rect.bottom : 0;
      const distance = Math.hypot(dx, dy);
      if (!best || distance < best.distance) best = { name, rect, distance };
    }
    return best;
  }

  /** Atualiza item.anchor e item.y a partir de uma altura da tela. */
  function setHomeAnchor(item, clientX, clientY) {
    const found = anchorAt(clientX, clientY);
    if (!found) return false;
    item.anchor = found.name;
    item.x = Math.max(0, Math.min(100, (clientX - found.rect.left) / found.rect.width * 100));
    item.y = Math.max(0, Math.min(100, (clientY - found.rect.top) / found.rect.height * 100));
    return true;
  }

  const isHomeHeroPlacement = (item) => item.targetType === "home" && !item.anchor && item.y <= 30;
  const compactScreen = () => window.matchMedia("(max-width: 850px)").matches;

  function applyPlacementGeometry(image, item, host) {
    const hostRect = host.getBoundingClientRect();
    if (item.targetType === "home" && hostRect.width) {
      const name = item.anchor || (isHomeHeroPlacement(item) ? "hero" : null);
      const section = name ? anchorElement(name) : null;
      const sectionRect = section?.getBoundingClientRect();
      if (ELEMENT_ANCHORS[name] && sectionRect && sectionRect.width && sectionRect.height) {
        image.style.left = (sectionRect.left - hostRect.left + sectionRect.width * item.x / 100) + "px";
        image.style.top = (sectionRect.top - hostRect.top + sectionRect.height * item.y / 100) + "px";
        image.style.width = compactScreen()
          ? Math.min(hostRect.width * 0.46, hostRect.width * item.width / 100 * 1.5) + "px"
          : item.width + "%";
        return;
      }
      if (sectionRect && sectionRect.height) {
        const fraction = item.anchor ? item.y / 100 : item.y / 30;
        image.style.left = item.x + "%";
        image.style.top = (sectionRect.top - hostRect.top + sectionRect.height * fraction) + "px";
        if (name === "hero" && compactScreen()) {
          const art = section.querySelector(".hero-art");
          const artWidth = art?.getBoundingClientRect().width || hostRect.width;
          image.style.width = Math.min(hostRect.width * 0.46, artWidth * item.width / 100 * 4) + "px";
        } else if (compactScreen()) {
          // No celular a página é estreita: sem isso uma figurinha de 12% some.
          image.style.width = Math.min(hostRect.width * 0.46, hostRect.width * item.width / 100 * 1.5) + "px";
        } else {
          image.style.width = item.width + "%";
        }
        return;
      }
    }
    image.style.left = item.x + "%";
    image.style.top = item.y + "%";
    image.style.width = item.width + "%";
  }

  function renderDecorations() {
    const targetMap = new Map();
    for (const entry of allTargets()) {
      const key = keyFor(entry.type, entry.personId);
      for (const layer of ["behind", "front"]) {
        const host = ensureHost(entry.target, key, layer);
        host.classList.toggle("is-editing", editorAuthenticated);
        targetMap.set(key + ":" + layer, host);
      }
    }
    const byHost = new Map();
    for (const item of placements) {
      const hostKey = keyFor(item.targetType, item.personId) + ":" + item.layer;
      if (!byHost.has(hostKey)) byHost.set(hostKey, []);
      byHost.get(hostKey).push(item);
    }
    for (const [key, host] of targetMap) {
      const items = byHost.get(key) || [];
      // Se nada mudou nesta camada, só reposiciona (tamanho de tela) em vez de recriar as imagens.
      const signature = items.map((item) => [item.id, item.url, item.x, item.y, item.width, item.rotation, item.zIndex, item.layer, item.anchor || "", item.id === selectedId].join("|")).join(";") + (editorAuthenticated ? "#e" : "");
      if (host.dataset.signature === signature && host.childElementCount === items.length + (items.some((item) => item.id === selectedId) && editorAuthenticated ? 1 : 0)) {
        for (const image of host.querySelectorAll(".site-sticker")) {
          const item = items.find((entry) => entry.id === image.dataset.placementId);
          if (item) applyPlacementGeometry(image, item, host);
        }
        const handle = host.querySelector(".site-sticker-rotate");
        const selected = handle && items.find((entry) => entry.id === selectedId);
        if (selected) positionRotateHandle(handle, selected, host);
        continue;
      }
      host.dataset.signature = signature;
      host.replaceChildren();
      for (const item of items) {
        const image = document.createElement("img");
        image.className = "site-sticker" + (item.id === selectedId ? " is-selected" : "");
        image.decoding = "async";
        image.src = item.url;
        image.alt = "";
        image.draggable = false;
        image.dataset.placementId = item.id;
        applyPlacementGeometry(image, item, host);
        image.style.transform = "translate(-50%,-50%) rotate(" + item.rotation + "deg)";
        image.style.zIndex = String((item.layer === "behind" ? 1 : 10) + item.zIndex);
        image.style.pointerEvents = editorAuthenticated ? "auto" : "none";
        if (editorAuthenticated) {
          image.addEventListener("pointerdown", (event) => beginMove(event, item));
          image.addEventListener("click", (event) => { event.stopPropagation(); selectPlacement(item); });
        }
        host.append(image);
        if (editorAuthenticated && item.id === selectedId) {
          host.append(createRotateHandle(item, image, host));
        }
      }

    }
    if (editorAuthenticated) syncDock();
  }

  function createRotateHandle(item, image, host) {
    const handle = document.createElement("button");
    handle.type = "button";
    handle.className = "site-sticker-rotate";
    handle.innerHTML = '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg>';
    handle.setAttribute("aria-label", "Arraste para girar a figurinha");
    handle.title = "Arraste para girar";
    handle.style.zIndex = String((item.layer === "behind" ? 1 : 10) + item.zIndex + 100);
    positionRotateHandle(handle, item, host);
    handle.addEventListener("pointerdown", (event) => beginRotate(event, item, image, handle, host));
    handle.addEventListener("click", (event) => event.stopPropagation());
    return handle;
  }

  function updatePlacementVisual(item) {
    const image = document.querySelector('.site-sticker[data-placement-id="' + CSS.escape(item.id) + '"]');
    if (!image) return;
    applyPlacementGeometry(image, item, image.parentElement);
    image.style.transform = "translate(-50%,-50%) rotate(" + item.rotation + "deg)";
    const handle = image.parentElement.querySelector(".site-sticker-rotate");
    if (handle) positionRotateHandle(handle, item, image.parentElement);
  }

  const decorationsUrl = () => (editorMode ? "/api/decorations?editor=1" : "/api/decorations");

  async function loadDecorations() {
    try {
      const response = await fetch(decorationsUrl(), { headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error("Não foi possível carregar as figurinhas.");
      const data = await response.json();
      assets = Array.isArray(data.assets) ? data.assets : [];
      placements = Array.isArray(data.placements) ? data.placements : [];
      renderDecorations();
    } catch (error) {
      if (editorAuthenticated) setStatus(error.message);
    }
  }

  function getDock() { return document.querySelector("#siteEditorDock"); }

  function installDock() {
    if (getDock()) return;
    const dock = document.createElement("aside");
    dock.id = "siteEditorDock";
    dock.setAttribute("aria-label", "Editor de figurinhas do site");
    dock.innerHTML = '<div class="editor-head"><strong>Editar figurinhas</strong><button type="button" id="editorExit">Sair</button></div>'
      + '<div class="editor-grid"><label>Página<select id="editorType"><option value="home">Fundo da página inicial</option><option value="envelope">Envelope</option><option value="gate">Portão da carta</option><option value="letter">Carta</option></select></label>'
      + '<label>Pessoa<select id="editorPerson"></select></label>'
      + '<label>Figurinha salva<select id="editorAsset"></select></label>'
      + '<label>Camada<select id="editorLayer"><option value="front">Na frente do conteúdo</option><option value="behind">Atrás do conteúdo</option></select></label>'
      + '<label class="editor-size">Tamanho <span id="editorWidthText">24%</span><input id="editorWidth" type="range" min="2" max="80" value="24"></label>'
      + '<label class="editor-size">Rotação <span id="editorRotationText">0°</span><input id="editorRotation" type="range" min="-180" max="180" step="1" value="0"></label></div>'
      + '<div class="editor-actions"><label class="editor-upload">Adicionar PNG<input id="editorFile" type="file" accept="image/png"></label>'
      + '<button type="button" id="editorPlace">Colar no local</button><button type="button" id="editorDelete" disabled>Remover selecionada</button><button type="button" id="editorAssetDelete">Apagar figurinha guardada</button><span id="editorStatus" role="status"></span></div>'
      + '<details class="editor-songs"><summary>Músicas das cartas</summary>'
      + '<div class="editor-songs-body"><label>Pessoa<select id="songPerson"></select></label>'
      + '<label>Link do YouTube<input id="songUrl" type="url" inputmode="url" placeholder="https://www.youtube.com/watch?v=…" autocomplete="off"></label>'
      + '<button type="button" id="songAdd">Adicionar música</button>'
      + '<label class="editor-upload editor-song-file">Ou enviar arquivo de áudio (MP3, M4A, OGG, WAV)<input id="songFile" type="file" accept="audio/*,.mp3,.m4a,.aac,.ogg,.wav" multiple></label></div>'
      + '<p class="editor-songs-hint">Toca uma música sorteada dessa lista quando a pessoa abre a carta. Se o link tiver o tempo (t=45), a música começa dali.</p>'
      + '<ul id="songList" class="editor-song-list"></ul><span id="songStatus" role="status"></span></details>';
    document.body.append(dock);
    document.querySelector("#editorExit").onclick = logout;
    document.querySelector("#editorType").onchange = () => {
      currentType = document.querySelector("#editorType").value;
      syncDock();
    };
    document.querySelector("#editorPerson").onchange = () => {
      currentPerson = document.querySelector("#editorPerson").value || null;
      syncDock();
    };
    document.querySelector("#editorLayer").onchange = () => {
      currentLayer = document.querySelector("#editorLayer").value;
      const item = placements.find((entry) => entry.id === selectedId);
      if (item) { item.layer = currentLayer; savePlacement(item); }
    };
    document.querySelector("#editorWidth").oninput = () => {
      currentWidth = Number(document.querySelector("#editorWidth").value);
      document.querySelector("#editorWidthText").textContent = currentWidth + "%";
      const item = placements.find((entry) => entry.id === selectedId);
      if (item) { item.width = currentWidth; updatePlacementVisual(item); scheduleSave(item); }
    };
    document.querySelector("#editorRotation").oninput = () => {
      currentRotation = Number(document.querySelector("#editorRotation").value);
      document.querySelector("#editorRotationText").textContent = currentRotation + "°";
      const item = placements.find((entry) => entry.id === selectedId);
      if (item) { item.rotation = currentRotation; updatePlacementVisual(item); scheduleSave(item); }
    };
    document.querySelector("#editorPlace").onclick = placeAsset;
    document.querySelector("#editorDelete").onclick = removePlacement;
    document.querySelector("#editorAssetDelete").onclick = removeAsset;
    document.querySelector("#editorFile").onchange = uploadAsset;
    document.querySelector("#songPerson").onchange = loadSongs;
    document.querySelector("#songAdd").onclick = addSong;
    document.querySelector("#songFile").onchange = uploadSongFiles;
    document.querySelector("#songUrl").addEventListener("keydown", (event) => { if (event.key === "Enter") { event.preventDefault(); addSong(); } });
    document.querySelector(".editor-songs").addEventListener("toggle", (event) => { if (event.currentTarget.open) loadSongs(); });
    fillPeople();
    syncDock();
  }

  function syncDock() {
    const dock = getDock();
    if (!dock) return;
    const personField = document.querySelector("#editorPerson");
    personField.disabled = currentType === "home";
    if (currentPerson && [...personField.options].some((option) => option.value === currentPerson)) personField.value = currentPerson;
    const typeField = document.querySelector("#editorType");
    typeField.value = currentType;
    const layerField = document.querySelector("#editorLayer");
    layerField.value = currentLayer;
    const widthField = document.querySelector("#editorWidth");
    widthField.value = currentWidth;
    document.querySelector("#editorWidthText").textContent = currentWidth + "%";
    const rotationField = document.querySelector("#editorRotation");
    rotationField.value = currentRotation;
    document.querySelector("#editorRotationText").textContent = currentRotation + "°";
    const assetField = document.querySelector("#editorAsset");
    const assetSignature = assets.map((asset) => asset.id + ":" + asset.name).join("|");
    if (assetField.dataset.signature !== assetSignature) {
      const chosen = assetField.value;
      assetField.replaceChildren(...assets.map((asset) => {
        const option = document.createElement("option");
        option.value = asset.id;
        option.textContent = asset.name;
        return option;
      }));
      assetField.dataset.signature = assetSignature;
      if (chosen && assets.some((asset) => asset.id === chosen)) assetField.value = chosen;
    }
    document.querySelector("#editorDelete").disabled = !selectedId;
    const selected = placements.find((item) => item.id === selectedId);
    if (selected) {
      currentLayer = selected.layer;
      currentWidth = selected.width;
      currentRotation = selected.rotation;
      layerField.value = currentLayer;
      widthField.value = currentWidth;
      rotationField.value = currentRotation;
      document.querySelector("#editorWidthText").textContent = currentWidth + "%";
      document.querySelector("#editorRotationText").textContent = currentRotation + "°";
    }
  }

  function setStatus(message) {
    const output = document.querySelector("#editorStatus");
    if (output) output.textContent = message;
  }

  async function fillPeople() {
    try {
      const response = await fetch("/api/cards", { headers: { Accept: "application/json" } });
      const data = await response.json();
      people = Array.isArray(data.people) ? data.people : [];
      const personField = document.querySelector("#editorPerson");
      personField.replaceChildren(...people.map((person) => {
        const option = document.createElement("option");
        option.value = person.id;
        option.textContent = person.name;
        return option;
      }));
      if (!people.some((person) => person.id === currentPerson)) currentPerson = people[0]?.id || null;
      personField.value = currentPerson || "";
      const songField = document.querySelector("#songPerson");
      if (songField) {
        const everyone = document.createElement("option");
        everyone.value = "all";
        everyone.textContent = "Todas as cartas";
        songField.replaceChildren(...people.map((person) => {
          const option = document.createElement("option");
          option.value = person.id;
          option.textContent = person.name;
          return option;
        }), everyone);
      }
      syncDock();
      renderDecorations();
    } catch { setStatus("As pessoas não puderam ser carregadas."); }
  }

  function selectPlacement(item) {
    // Já selecionada e com a alça no lugar: não recria nada (recriar a alça no meio do arrasto cancelava o giro).
    if (selectedId === item.id && document.querySelector(".site-sticker-rotate")) { syncDock(); return; }
    selectedId = item.id;
    currentLayer = item.layer;
    currentWidth = item.width;
    currentRotation = item.rotation;
    document.querySelectorAll(".site-sticker.is-selected").forEach((image) => image.classList.remove("is-selected"));
    document.querySelectorAll(".site-sticker-rotate").forEach((handle) => handle.remove());
    const image = document.querySelector('.site-sticker[data-placement-id="' + CSS.escape(item.id) + '"]');
    image?.classList.add("is-selected");
    if (image) image.parentElement.append(createRotateHandle(item, image, image.parentElement));
    syncDock();
  }

  async function placeAsset() {
    const id = document.querySelector("#editorAsset")?.value;
    if (!id) return setStatus("Adicione ou escolha uma figurinha primeiro.");
    placementArmed = true;
    await prepareTarget();
    setStatus(currentType === "letter"
      ? "Abra a carta escolhida normalmente; depois clique no local da figurinha."
      : "Clique no quadro onde a figurinha deve ficar.");
  }

  function currentTargetKey() { return keyFor(currentType, currentType === "home" ? null : currentPerson); }

  function beginPlace(event) {
    if (!editorAuthenticated || !placementArmed || !event.isPrimary || event.button !== 0) return;
    if (event.target.closest(".site-sticker, input, select, textarea, form")) return;
    const interactive = event.target.closest("a, button");
    if (interactive && interactive !== event.currentTarget) return;
    const assetId = document.querySelector("#editorAsset")?.value;
    if (!assetId) return setStatus("Adicione ou escolha uma figurinha primeiro.");
    const target = event.currentTarget;
    // Use the target actually clicked. For the letter and gate, the open view is
    // the source of truth for the person, since the dock can still show another one.
    let targetType = currentType;
    let personId = currentType === "home" ? null : currentPerson;
    if (target.matches(".person-card.envelope")) {
      targetType = "envelope";
      personId = target.dataset.personId;
    } else if (target.id === "notebookPaper") {
      targetType = "letter";
      personId = views.letter.dataset.personId || null;
    } else if (target.matches(".gate-sheet")) {
      targetType = "gate";
      personId = views.gate.dataset.personId || null;
    }
    const targetKey = keyFor(targetType, personId);
    const host = [...target.children].find((node) => node.classList?.contains("site-sticker-host")
      && node.dataset.targetKey === targetKey && node.dataset.layer === currentLayer);
    if (!host) {
      setStatus("Não encontrei a folha aberta. Selecione “Carta” e tente de novo.");
      return;
    }
    currentType = targetType;
    currentPerson = personId;
    const typeField = document.querySelector("#editorType");
    if (typeField) typeField.value = currentType;
    const personField = document.querySelector("#editorPerson");
    if (personField && currentPerson) personField.value = currentPerson;
    placementArmed = false;
    if (target.matches(".person-card.envelope")) target.dataset.stickerPlacementClick = "true";
    event.preventDefault();
    event.stopPropagation();
    const rect = target.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const item = {
      id: "pending-" + Math.random().toString(36).slice(2),
      assetId,
      name: assets.find((asset) => asset.id === assetId)?.name || "Figurinha",
      url: assets.find((asset) => asset.id === assetId)?.url || "",
      targetType,
      personId,
      layer: currentLayer, x: (event.clientX - rect.left) / rect.width * 100,
      anchor: null,
      y: (event.clientY - rect.top) / rect.height * 100,
      width: currentWidth, rotation: currentRotation, zIndex: nextZIndex(targetType, personId, currentLayer)
    };
    if (currentType === "home") setHomeAnchor(item, event.clientX, event.clientY);
    placements.push(item);
    selectedId = item.id;
    renderDecorations();
    savePlacement(item, true);
  }

  /** Próxima posição de empilhamento no mesmo alvo e camada (a API aceita de -20 a 20). */
  function nextZIndex(type, personId, layer) {
    const same = placements.filter((entry) => entry.targetType === type && entry.personId === personId && entry.layer === layer);
    return Math.min(20, same.reduce((top, entry) => Math.max(top, entry.zIndex + 1), 0));
  }

  function positionRotateHandle(handle, item, host) {
    const hostRect = host.getBoundingClientRect();
    const image = host.querySelector('.site-sticker[data-placement-id="' + CSS.escape(item.id) + '"]');
    if (!hostRect.width || !hostRect.height || !image) return;
    const imageRect = image.getBoundingClientRect();
    const centerX = imageRect.left + imageRect.width / 2 - hostRect.left;
    const centerY = imageRect.top + imageRect.height / 2 - hostRect.top;
    const radius = image.offsetWidth / 2;
    const angle = item.rotation * Math.PI / 180;
    handle.style.left = (centerX + radius * Math.cos(angle)) / hostRect.width * 100 + "%";
    handle.style.top = (centerY + radius * Math.sin(angle)) / hostRect.height * 100 + "%";
  }

  function beginRotate(event, item, image, handle, host) {
    if (!editorAuthenticated || !event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    selectPlacement(item);
    const imageRect = image.getBoundingClientRect();
    const centerX = imageRect.left + imageRect.width / 2;
    const centerY = imageRect.top + imageRect.height / 2;
    const startAngle = Math.atan2(event.clientY - centerY, event.clientX - centerX);
    const startRotation = item.rotation;
    const move = (nextEvent) => {
      let delta = Math.atan2(nextEvent.clientY - centerY, nextEvent.clientX - centerX) - startAngle;
      if (delta > Math.PI) delta -= Math.PI * 2;
      if (delta < -Math.PI) delta += Math.PI * 2;
      item.rotation = Math.max(-180, Math.min(180, startRotation + delta * 180 / Math.PI));
      currentRotation = item.rotation;
      image.style.transform = "translate(-50%,-50%) rotate(" + item.rotation + "deg)";
      positionRotateHandle(handle, item, host);
      const field = document.querySelector("#editorRotation");
      if (field) field.value = String(Math.round(currentRotation));
      const label = document.querySelector("#editorRotationText");
      if (label) label.textContent = Math.round(currentRotation) + "°";
    };
    const finish = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", finish);
      handle.removeEventListener("pointercancel", finish);
      item.rotation = Math.round(item.rotation);
      currentRotation = item.rotation;
      scheduleSave(item);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", finish, { once: true });
    handle.addEventListener("pointercancel", finish, { once: true });
    handle.setPointerCapture(event.pointerId);
  }

  function beginMove(event, item) {
    if (!editorAuthenticated || !event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    selectPlacement(item);
    const image = event.currentTarget;
    const host = image.parentElement;
    const rect = host.getBoundingClientRect();
    let moved = false;
    const move = (nextEvent) => {
      if (!rect.width || !rect.height) return;
      const nextX = Math.max(0, Math.min(100, (nextEvent.clientX - rect.left) / rect.width * 100));
      const before = { x: item.x, y: item.y, anchor: item.anchor };
      item.x = nextX;
      if (item.targetType === "home") {
        if (!setHomeAnchor(item, nextEvent.clientX, nextEvent.clientY)) return;
      } else {
        item.y = Math.max(0, Math.min(100, (nextEvent.clientY - rect.top) / rect.height * 100));
      }
      moved ||= Math.abs(item.x - before.x) > 0.02 || Math.abs(item.y - before.y) > 0.02 || item.anchor !== before.anchor;
      applyPlacementGeometry(image, item, host);
      const handle = host.querySelector(".site-sticker-rotate");
      if (handle) positionRotateHandle(handle, item, host);
    };
    const finish = () => {
      image.removeEventListener("pointermove", move);
      image.removeEventListener("pointerup", finish);
      image.removeEventListener("pointercancel", finish);
      if (moved) scheduleSave(item);
    };
    image.addEventListener("pointermove", move);
    image.addEventListener("pointerup", finish, { once: true });
    image.addEventListener("pointercancel", finish, { once: true });
    image.setPointerCapture(event.pointerId);
  }

  function scheduleSave(item) {
    if (!item) return;
    if (item.id.startsWith("pending-")) { item.dirty = true; return; }
    clearTimeout(saveTimers.get(item.id));
    setStatus("Salvando…");
    saveTimers.set(item.id, setTimeout(() => {
      saveTimers.delete(item.id);
      savePlacement(item);
    }, 350));
  }

  async function savePlacement(item, isNew) {
    try {
      const response = await fetch("/api/decorations", {
        method: isNew ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(isNew ? {
          action: "placement", assetId: item.assetId, targetType: item.targetType,
          personId: item.personId, layer: item.layer, anchor: item.anchor || null, x: item.x, y: item.y,
          width: item.width, rotation: item.rotation, zIndex: item.zIndex
        } : {
          id: item.id, targetType: item.targetType, personId: item.personId,
          layer: item.layer, anchor: item.anchor || null, x: item.x, y: item.y, width: item.width,
          rotation: item.rotation, zIndex: item.zIndex
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Não foi possível salvar.");
      if (isNew) item.id = data.id;
      if (isNew && selectedId && selectedId.startsWith("pending-") && placements.includes(item)) selectedId = item.id;
      setStatus("Salvo");
      renderDecorations();
      if (isNew && item.dirty) { item.dirty = false; scheduleSave(item); }
    } catch (error) {
      if (isNew) placements = placements.filter((entry) => entry !== item);
      setStatus(error.message);
      renderDecorations();
    }
  }

  async function removePlacement() {
    const item = placements.find((entry) => entry.id === selectedId);
    if (!item || item.id.startsWith("pending-")) return;
    clearTimeout(saveTimers.get(item.id));
    saveTimers.delete(item.id);
    try {
      const response = await fetch("/api/decorations", {
        method: "DELETE", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id })
      });
      if (!response.ok) throw new Error("Não foi possível remover.");
      placements = placements.filter((entry) => entry.id !== item.id);
      selectedId = null;
      setStatus("Removida");
      renderDecorations();
    } catch (error) { setStatus(error.message); }
  }

  // ---- Músicas que tocam quando a pessoa abre a carta
  const songStatus = (message) => { const output = document.querySelector("#songStatus"); if (output) output.textContent = message; };

  async function loadSongs() {
    const person = document.querySelector("#songPerson")?.value;
    const list = document.querySelector("#songList");
    if (!person || !list) return;
    if (person === "all") {
      list.replaceChildren();
      return songStatus("A música entra em todas as cartas de uma vez. Para remover, escolha a pessoa na lista.");
    }
    try {
      const response = await fetch("/api/songs?editor=1&person=" + encodeURIComponent(person), { headers: { Accept: "application/json" } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Não foi possível carregar as músicas.");
      list.replaceChildren(...data.songs.map((song) => {
        const item = document.createElement("li");
        const link = document.createElement("a");
        link.href = song.audioUrl || "https://www.youtube.com/watch?v=" + encodeURIComponent(song.youtubeId);
        link.target = "_blank";
        link.rel = "noopener";
        link.textContent = song.title || song.youtubeId || "música";
        if (song.audioUrl) { const note = document.createElement("span"); note.innerHTML = '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>'; note.setAttribute("title", "arquivo de áudio"); link.prepend(note.firstChild, " "); }
        const remove = document.createElement("button");
        remove.type = "button";
        remove.textContent = "Remover";
        remove.onclick = () => removeSong(song.id);
        const vol = document.createElement("input");
        vol.type = "range"; vol.min = "20"; vol.max = "150"; vol.step = "5";
        vol.value = String(song.volume || 100);
        vol.setAttribute("aria-label", "Volume desta música");
        vol.title = "Volume desta música: " + vol.value + "%";
        vol.oninput = () => { vol.title = "Volume desta música: " + vol.value + "%"; songStatus("Volume " + vol.value + "% (solte para salvar)"); };
        vol.onchange = () => setSongVolume(song.id, vol.value);
        item.append(link, vol, remove);
        return item;
      }));
      songStatus(data.songs.length ? "" : "Nenhuma música ainda: essa carta fica sem trilha.");
    } catch (error) { songStatus(error.message); }
  }

  async function addSong() {
    const person = document.querySelector("#songPerson")?.value;
    const input = document.querySelector("#songUrl");
    if (!person || !input?.value.trim()) return songStatus("Cole o link de um vídeo do YouTube.");
    songStatus("Conferindo o vídeo…");
    try {
      const response = await fetch("/api/songs", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ personId: person, url: input.value.trim() })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Não foi possível adicionar.");
      input.value = "";
      if (person === "all") {
        const notes = [data.already ? data.already + " já tinham" : "", data.full ? data.full + " estavam cheias" : ""].filter(Boolean).join(", ");
        songStatus("Adicionada em " + data.added + (data.added === 1 ? " carta" : " cartas") + ": " + (data.title || "música") + (notes ? " (" + notes + ")" : ""));
        return;
      }
      songStatus("Adicionada: " + (data.song.title || "música"));
      loadSongs();
    } catch (error) { songStatus(error.message); }
  }

  const AUDIO_EXTENSION_TYPES = { mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", ogg: "audio/ogg", wav: "audio/wav" };

  async function uploadSongFiles(event) {
    const input = event.currentTarget;
    const files = [...(input.files || [])];
    input.value = "";
    const person = document.querySelector("#songPerson")?.value;
    if (!person) return songStatus("Escolha a pessoa.");
    if (!files.length) return;
    let done = 0;
    for (const file of files) {
      const extension = (file.name.split(".").pop() || "").toLowerCase();
      const type = AUDIO_EXTENSION_TYPES[extension];
      const title = file.name.replace(/\.[^.]+$/, "").slice(0, 160);
      if (!type) { songStatus(file.name + ": use MP3, M4A, AAC, OGG ou WAV."); continue; }
      if (file.size > 30 * 1024 * 1024) { songStatus(file.name + ": passa de 30 MB."); continue; }
      songStatus("Enviando " + file.name + " (" + (done + 1) + "/" + files.length + ")…");
      try {
        const signedResponse = await fetch("/api/editor-upload", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ kind: "audio", name: title || "Música", type })
        });
        const signed = await signedResponse.json();
        if (!signedResponse.ok) throw new Error(signed.error || "Não foi possível preparar o envio.");
        const uploaded = await fetch(signed.uploadUrl, { method: "PUT", headers: { "Content-Type": type }, body: file });
        if (!uploaded.ok) throw new Error("O envio de " + file.name + " falhou.");
        const saved = await fetch("/api/songs", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ personId: person, audioPath: signed.path, title })
        });
        const data = await saved.json().catch(() => ({}));
        if (!saved.ok) throw new Error(data.error || "Não foi possível adicionar " + file.name + ".");
        done += 1;
        songStatus(person === "all" ? "Enviada para " + data.added + " cartas: " + title : "Adicionada: " + title);
      } catch (error) { songStatus(error.message); break; }
    }
    if (person !== "all") loadSongs();
  }

  async function setSongVolume(id, volume) {
    try {
      const response = await fetch("/api/songs", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, volume: Number(volume) }) });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || "Não foi possível salvar o volume.");
      songStatus("Volume salvo: " + volume + "% (vale para esta música em todas as cartas).");
    } catch (error) { songStatus(error.message); }
  }

  async function removeSong(id) {
    try {
      const response = await fetch("/api/songs", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
      if (!response.ok) throw new Error("Não foi possível remover.");
      loadSongs();
    } catch (error) { songStatus(error.message); }
  }

  async function removeAsset() {
    const id = document.querySelector("#editorAsset")?.value;
    const asset = assets.find((entry) => entry.id === id);
    if (!asset) return setStatus("Escolha uma figurinha guardada.");
    const uses = placements.filter((entry) => entry.assetId === id).length;
    const warning = uses
      ? "Apagar \"" + asset.name + "\"? Ela some também dos " + uses + " lugares do site onde está colada."
      : "Apagar \"" + asset.name + "\"?";
    if (!window.confirm(warning)) return;
    try {
      const response = await fetch("/api/decorations", {
        method: "DELETE", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assetId: id })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok && response.status !== 404) throw new Error(data.error || "Não foi possível apagar.");
      assets = assets.filter((entry) => entry.id !== id);
      placements = placements.filter((entry) => entry.assetId !== id);
      if (selectedId && !placements.some((entry) => entry.id === selectedId)) selectedId = null;
      setStatus("Figurinha apagada");
      renderDecorations();
    } catch (error) { setStatus(error.message); }
  }

  async function uploadAsset(event) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    if (file.type !== "image/png" || file.size > 8 * 1024 * 1024) {
      setStatus("Use uma imagem PNG de até 8 MB.");
      return;
    }
    const signature = new Uint8Array(await file.slice(0, 8).arrayBuffer());
    if ([137,80,78,71,13,10,26,10].some((value, index) => signature[index] !== value)) {
      setStatus("Esse arquivo não parece ser um PNG.");
      return;
    }
    setStatus("Enviando figurinha…");
    try {
      const signedResponse = await fetch("/api/editor-upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: file.name.replace(/\.png$/i, "").slice(0, 80) || "Figurinha", type: file.type })
      });
      const signed = await signedResponse.json();
      if (!signedResponse.ok) throw new Error(signed.error || "Não foi possível preparar o envio.");
      const uploaded = await fetch(signed.uploadUrl, {
        method: "PUT", headers: { "Content-Type": "image/png" }, body: file
      });
      if (!uploaded.ok) throw new Error("O envio da figurinha falhou.");
      const assetResponse = await fetch("/api/decorations", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "asset", name: file.name.replace(/\.png$/i, "").slice(0, 80) || "Figurinha", path: signed.path })
      });
      const result = await assetResponse.json();
      if (!assetResponse.ok) throw new Error(result.error || "Não foi possível registrar a figurinha.");
      assets.unshift(result.asset);
      currentType = document.querySelector("#editorType").value;
      currentPerson = currentType === "home" ? null : document.querySelector("#editorPerson").value;
      syncDock();
      document.querySelector("#editorAsset").value = result.asset.id;
      placementArmed = true;
      setStatus("Figurinha pronta. Clique no quadro para posicionar.");
      await prepareTarget();
    } catch (error) { setStatus(error.message); }
  }

  async function prepareTarget() {
    if (currentType === "home") {
      if (views.home.hidden) document.querySelector("[data-go-home]")?.click();
      return;
    }
    if (currentType === "envelope" || currentType === "gate") {
      if (!views.home.hidden) {
        const card = document.querySelector('.person-card.envelope[data-person-id="' + CSS.escape(currentPerson || "") + '"]');
        card?.scrollIntoView({ behavior: "smooth", block: "center" });
        if (currentType === "gate") card?.click();
      } else {
        document.querySelector("[data-go-home]")?.click();
        setTimeout(prepareTarget, 450);
      }
      return;
    }
    setStatus("Abra a carta escolhida normalmente; o editor continuará ativo.");
  }

  async function logout() {
    await fetch("/api/editor-session", { method: "DELETE" });
    location.assign("/editor");
  }

  function activateEditor() {
    editorAuthenticated = true;
    document.body.classList.add("is-site-editor");
    installDock();
    renderDecorations();
  }

  async function init() {
    const decorationResponse = await fetch(decorationsUrl(), { headers: { Accept: "application/json" } });
    if (decorationResponse.ok) {
      const data = await decorationResponse.json();
      assets = data.assets || [];
      placements = data.placements || [];
    }
    if (editorMode) {
      const response = await fetch("/api/editor-session", { headers: { Accept: "application/json" } });
      const session = await response.json();
      if (!session.authenticated) { location.replace("/editor"); return; }
      activateEditor();
    }
    renderDecorations();
  }

  // Só interessa o que muda onde as figurinhas ficam: as vistas, os cartões, o portão e a carta.
  // (Mensagens do chat, cursores e avisos não devem refazer as imagens.)
  let renderQueued = false;
  const queueRender = () => {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => { renderQueued = false; renderDecorations(); });
  };
  const watched = ["#peopleGrid", "#gateContent", "#notebookPaper"].map((selector) => document.querySelector(selector)).filter(Boolean);
  const observer = new MutationObserver((records) => {
    if (records.some((record) => !record.target.closest?.(".site-sticker-host, #siteEditorDock"))) queueRender();
  });
  for (const view of Object.values(views)) observer.observe(view, { attributes: true, attributeFilter: ["hidden", "data-person-id"] });
  for (const node of watched) observer.observe(node, { childList: true });

  window.addEventListener("resize", queueRender, { passive: true });

  init().catch(() => {
    if (editorMode) location.replace("/editor");
  });
})();