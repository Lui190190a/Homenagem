/*
  Som das cartas.
  - Efeitos curtos, gerados em código (Web Audio): papel, selo de cada pessoa, acerto e erro.
  - Música: ao abrir a carta toca uma música sorteada da lista da pessoa (vídeos do YouTube
    escolhidos no editor). Só começa depois de um clique, tem botão para pausar e trocar,
    e o som pode ser desligado de vez (fica guardado neste aparelho).
*/
(() => {
  "use strict";

  const KEY = "cartas-sound"; // "off" quando a pessoa desliga
  // Celular tem alto-falante fraco: lá a música vai no máximo do player; no computador fica um pouco abaixo.
  const MUSIC_VOLUME = window.matchMedia && window.matchMedia("(pointer: coarse)").matches ? 100 : 80;
  const FADE_MS = 1600;

  const readOff = () => { try { return localStorage.getItem(KEY) === "off"; } catch (error) { return false; } };
  const writeOff = (off) => { try { if (off) localStorage.setItem(KEY, "off"); else localStorage.removeItem(KEY); } catch (error) { /* sem armazenamento */ } };
  let enabled = !readOff();

  // ------------------------------------------------------------------ Efeitos
  let context = null;
  let noiseBuffer = null;

  function audio() {
    if (!enabled) return null;
    if (!context) {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return null;
      try { context = new Context(); } catch (error) { return null; }
    }
    if (context.state === "suspended") context.resume().catch(() => {});
    return context;
  }

  function tone(ctx, frequency, at, duration, { type = "sine", gain = 0.08, slideTo = 0, attack = 0.005 } = {}) {
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    const start = ctx.currentTime + at;
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + duration);
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.exponentialRampToValueAtTime(gain, start + attack);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(amp).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  function noise(ctx, at, duration, { frequency = 1800, q = 0.8, gain = 0.09 } = {}) {
    if (!noiseBuffer) {
      noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    }
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const amp = ctx.createGain();
    const start = ctx.currentTime + at;
    source.buffer = noiseBuffer;
    filter.type = "bandpass";
    filter.frequency.value = frequency;
    filter.Q.value = q;
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.exponentialRampToValueAtTime(gain, start + 0.02);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter).connect(amp).connect(ctx.destination);
    source.start(start);
    source.stop(start + duration + 0.05);
  }

  const FX = {
    paper(ctx) { noise(ctx, 0, 0.18, { frequency: 2200, gain: 0.08 }); noise(ctx, 0.12, 0.22, { frequency: 1500, gain: 0.07 }); },
    blip(ctx) { tone(ctx, 660, 0, 0.08, { type: "square", gain: 0.035 }); tone(ctx, 990, 0.08, 0.14, { type: "square", gain: 0.035 }); },
    coin(ctx) { tone(ctx, 988, 0, 0.07, { type: "square", gain: 0.035 }); tone(ctx, 1319, 0.07, 0.3, { type: "square", gain: 0.035 }); },
    powerup(ctx) { [392, 523, 659, 784, 1047].forEach((note, i) => tone(ctx, note, i * 0.055, 0.1, { type: "square", gain: 0.03 })); },
    chime(ctx) { tone(ctx, 880, 0, 0.9, { gain: 0.07 }); tone(ctx, 1320, 0.02, 0.7, { gain: 0.035 }); tone(ctx, 1760, 0.04, 0.5, { gain: 0.02 }); },
    pluck(ctx) { [523, 659, 784].forEach((note, i) => tone(ctx, note, i * 0.07, 0.3, { type: "triangle", gain: 0.08 })); },
    brush(ctx) { noise(ctx, 0, 0.35, { frequency: 3200, gain: 0.05 }); [659, 784, 988].forEach((note, i) => tone(ctx, note, 0.1 + i * 0.09, 0.4, { gain: 0.05 })); },
    engine(ctx) { tone(ctx, 70, 0, 0.5, { type: "sawtooth", gain: 0.04, slideTo: 210 }); tone(ctx, 140, 0.35, 0.18, { type: "square", gain: 0.02 }); },
    typing(ctx) { [0, 0.07, 0.13, 0.21, 0.27].forEach((at) => noise(ctx, at, 0.04, { frequency: 4200, gain: 0.07 })); tone(ctx, 1175, 0.36, 0.14, { type: "square", gain: 0.025 }); },
    pop(ctx) { tone(ctx, 300, 0, 0.12, { gain: 0.08, slideTo: 900 }); tone(ctx, 1200, 0.12, 0.2, { type: "triangle", gain: 0.04 }); },
    sparkle(ctx) { [1568, 2093, 2637, 3136].forEach((note, i) => tone(ctx, note, i * 0.06, 0.35, { gain: 0.03 })); },
    error(ctx) { tone(ctx, 150, 0, 0.22, { type: "sawtooth", gain: 0.035, slideTo: 85 }); }
  };

  // O selo sonoro de cada pessoa; quem não está aqui usa o do tema.
  const SIGNATURE = { "pessoa-05": "coin", "pessoa-06": "powerup", "pessoa-07": "chime", "pessoa-08": "pluck", cosmos: "brush", arcade: "engine", "pessoa-03": "typing", "pessoa-04": "pop" };
  const THEME_SIGNATURE = { arcade: "blip", cosmos: "chime", atelier: "pluck" };

  function play(names) {
    const ctx = audio();
    if (!ctx) return;
    for (const name of names) if (FX[name]) FX[name](ctx);
  }
  const signatureOf = (person) => SIGNATURE[person.id] || THEME_SIGNATURE[person.theme] || "chime";

  // ------------------------------------------------------------------ Música (YouTube)
  let songs = [];
  let player = null;
  let playerReady = false;
  let apiPromise = null;
  let wantPlay = false;      // a pessoa já passou pelo clique e a música deve tocar
  let revealed = false;      // a carta já abriu: pode tirar o mudo
  let lastSong = -1;
  let fadeTimer = 0;
  let currentPerson = null;
  let loadToken = 0;

  function loadApi() {
    if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
    if (apiPromise) return apiPromise;
    apiPromise = new Promise((resolve, reject) => {
      const previous = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { if (typeof previous === "function") previous(); resolve(window.YT); };
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => { apiPromise = null; reject(new Error("YouTube indisponível")); };
      document.head.appendChild(script);
      setTimeout(() => { if (!(window.YT && window.YT.Player)) { apiPromise = null; reject(new Error("YouTube demorou")); } }, 12000);
    });
    return apiPromise;
  }

  function pickSong() {
    if (!songs.length) return null;
    let index = Math.floor(Math.random() * songs.length);
    if (songs.length > 1 && index === lastSong) index = (index + 1) % songs.length;
    lastSong = index;
    return songs[index];
  }

  function holder() {
    let node = document.querySelector("#cartasMusic");
    if (!node) {
      node = document.createElement("div");
      node.id = "cartasMusic";
      node.setAttribute("aria-hidden", "true");
      node.innerHTML = '<div id="cartasMusicFrame"></div>';
      document.body.appendChild(node);
    }
    return node;
  }

  let readyPromise = null;
  let lastError = 0;

  function ensurePlayer(song) {
    if (!readyPromise) readyPromise = buildPlayer(song).catch((error) => { readyPromise = null; player = null; playerReady = false; throw error; });
    return readyPromise;
  }

  async function buildPlayer(song) {
    const YT = await loadApi();
    holder();
    return new Promise((resolve) => {
      player = new YT.Player("cartasMusicFrame", {
        width: 200, height: 200,
        host: "https://www.youtube-nocookie.com",
        videoId: song.youtubeId,
        playerVars: { autoplay: 0, controls: 0, disablekb: 1, fs: 0, rel: 0, playsinline: 1, modestbranding: 1, start: song.start || 0, origin: location.origin },
        events: {
          onReady: () => { playerReady = true; resolve(player); if (wantPlay) { startPlayback(); if (revealed) fadeIn(); } },
          onStateChange: (event) => {
            if (event.data === 0) nextSong();
            // Tocou mesmo, mas ainda no mudo depois da carta abrir: tira o mudo.
            if (event.data === 1) { lastError = 0; if (revealed && enabled) { try { if (player.isMuted()) fadeIn(); } catch (error) { /* ignora */ } } }
            updateButtons();
          },
          onError: (event) => { lastError = event && event.data ? event.data : -1; nextSong(true); updateButtons(); }
        }
      });
    });
  }

  // ---- Música em arquivo (MP3 etc.): toca por um amplificador, então pode passar do volume do arquivo.
  const COARSE = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
  const FILE_GAIN = COARSE ? 2.4 : 1.8;
  const songVol = () => Math.max(0.1, Math.min(1.5, ((chosen && Number(chosen.volume)) || 100) / 100)); // ajuste de volume por música (editor)
  const ytMax = () => Math.max(5, Math.min(100, Math.round(MUSIC_VOLUME * songVol())));
  let activeKind = "yt";     // qual tocador está em uso: "yt" ou "file"
  let chosen = null;         // a música da vez
  let fileEl = null;
  let fileGain = null;
  let fileLevel = 0;         // 0 a 1
  let fileSrc = "";
  let fileFallback = false;  // sem CORS: toca direto, sem amplificador

  const isFile = (song) => Boolean(song && song.audioUrl);

  function buildFile(withGraph) {
    fileEl = new Audio();
    if (withGraph) fileEl.crossOrigin = "anonymous";
    fileEl.preload = "auto";
    fileEl.setAttribute("playsinline", "");
    fileEl.addEventListener("ended", () => nextSong());
    fileEl.addEventListener("playing", () => { lastError = 0; updateButtons(); });
    fileEl.addEventListener("pause", () => updateButtons());
    fileEl.addEventListener("error", () => {
      if (withGraph && !fileFallback) { // talvez o armazenamento não mande CORS: tenta tocar sem amplificador
        fileFallback = true;
        const src = fileSrc;
        fileEl = null; fileGain = null; fileSrc = "";
        buildFile(false);
        fileLoad({ audioUrl: src }, true);
        setFileLevel(fileLevel);
        filePlay();
        return;
      }
      lastError = -2;
      nextSong(true);
      updateButtons();
    });
    fileGain = null;
    const ctx = withGraph ? audio() : null;
    if (ctx) {
      try {
        const source = ctx.createMediaElementSource(fileEl);
        fileGain = ctx.createGain();
        const limiter = ctx.createDynamicsCompressor(); // segura os picos para o som não estourar
        limiter.threshold.value = -8; limiter.knee.value = 6; limiter.ratio.value = 12; limiter.attack.value = 0.003; limiter.release.value = 0.2;
        source.connect(fileGain).connect(limiter).connect(ctx.destination);
      } catch (error) { fileGain = null; }
    }
    return fileEl;
  }

  function ensureFile() { return fileEl || buildFile(!fileFallback); }

  function fileLoad(song, force) {
    ensureFile();
    if (fileSrc !== song.audioUrl) { fileSrc = song.audioUrl; fileEl.src = fileSrc; fileEl.load(); }
    else if (force) { try { fileEl.currentTime = 0; } catch (error) { /* ignora */ } }
  }

  function setFileLevel(level) {
    fileLevel = level;
    if (fileGain) fileGain.gain.value = level * FILE_GAIN * songVol();
    else if (fileEl) fileEl.volume = Math.max(0, Math.min(1, level * Math.min(1, songVol())));
  }

  function filePlay() {
    if (!fileEl) return;
    audio(); // acorda o contexto de áudio (precisa estar dentro do clique)
    const attempt = fileEl.play();
    if (attempt && attempt.catch) attempt.catch(() => updateButtons());
  }

  const pauseFile = () => { if (fileEl) { try { fileEl.pause(); } catch (error) { /* ignora */ } } };
  const pauseYt = () => { if (player && playerReady) { try { player.pauseVideo(); } catch (error) { /* ignora */ } } };

  function startPlayback() {
    if (!enabled) return;
    if (activeKind === "file") { ensureFile(); setFileLevel(revealed ? 1 : 0); filePlay(); return; }
    if (!player || !playerReady) return;
    try {
      if (!revealed) player.mute();
      player.setVolume(revealed ? ytMax() : 0);
      player.playVideo();
    } catch (error) { /* o player pode ainda não estar pronto */ }
  }

  function nextSong(failed) {
    const song = pickSong();
    if (!song) return;
    if (failed && songs.length === 1) return; // a única música não toca: fica em silêncio
    playSong(song);
  }

  function playSong(song) {
    chosen = song;
    if (isFile(song)) {
      pauseYt();
      activeKind = "file";
      fileLoad(song, true);
      setFileLevel(revealed ? 1 : 0);
      filePlay();
      return;
    }
    pauseFile();
    const wasFile = activeKind === "file";
    activeKind = "yt";
    const start = () => {
      if (activeKind !== "yt" || chosen !== song) return;
      try { player.loadVideoById({ videoId: song.youtubeId, startSeconds: song.start || 0 }); } catch (error) { /* ignora */ }
      if (revealed && wasFile) fadeIn();
    };
    if (player && playerReady) start();
    else ensurePlayer(song).then(start).catch(() => {});
  }

  /** Começa a música escolhida (sem som se a carta ainda não abriu). */
  function beginSong() {
    const song = chosen || pickSong();
    chosen = song;
    if (isFile(song)) {
      activeKind = "file";
      fileLoad(song);
      setFileLevel(revealed ? fileLevel : 0);
      filePlay();
      return Promise.resolve();
    }
    activeKind = "yt";
    return ensurePlayer(song).then(() => startPlayback());
  }

  let fading = false;
  // Garante o volume máximo configurado: o YouTube às vezes volta o volume para outro valor ao trocar de vídeo ou tirar o mudo.
  setInterval(() => {
    if (activeKind !== "yt" || !player || !playerReady || !revealed || !enabled || fading) return;
    try { if (player.getPlayerState() === 1 && !player.isMuted() && player.getVolume() < ytMax()) player.setVolume(ytMax()); } catch (error) { /* ignora */ }
  }, 2500);

  function fadeIn() {
    if (activeKind === "file") {
      if (!fileEl) return;
      clearInterval(fadeTimer);
      fading = true;
      let level = 0;
      setFileLevel(0);
      const stepFile = 1 / (FADE_MS / 80);
      fadeTimer = setInterval(() => {
        level = Math.min(1, level + stepFile);
        setFileLevel(level);
        if (level >= 1) { clearInterval(fadeTimer); fading = false; }
      }, 80);
      return;
    }
    if (!player || !playerReady) return;
    clearInterval(fadeTimer);
    fading = true;
    let volume = 0;
    try { player.unMute(); player.setVolume(0); } catch (error) { fading = false; return; }
    const top = ytMax();
    const step = top / (FADE_MS / 80);
    fadeTimer = setInterval(() => {
      volume = Math.min(top, volume + step);
      try { player.setVolume(Math.round(volume)); } catch (error) { clearInterval(fadeTimer); fading = false; }
      if (volume >= top) { clearInterval(fadeTimer); fading = false; }
    }, 80);
  }

  function stopMusic() {
    wantPlay = false;
    revealed = false;
    clearInterval(fadeTimer);
    fading = false;
    pauseFile();
    if (player && playerReady) { try { player.pauseVideo(); player.mute(); } catch (error) { /* ignora */ } }
    updateButtons();
  }

  async function loadSongs(person) {
    const token = ++loadToken;
    songs = [];
    chosen = null;
    try {
      const response = await fetch("/api/songs?person=" + encodeURIComponent(person.id), { headers: { Accept: "application/json" } });
      if (!response.ok) return;
      const data = await response.json();
      if (token !== loadToken) return;
      songs = Array.isArray(data.songs) ? data.songs.filter((song) => (song.audioUrl ? /^https?:\/\//.test(song.audioUrl) : /^[A-Za-z0-9_-]{11}$/.test(song.youtubeId))) : [];
    } catch (error) { songs = []; }
    updateButtons();
    if (songs.length && enabled) {
      // Já deixa o player pronto, para o clique do "Abrir carta" só precisar dar o play.
      const first = pickSong();
      chosen = first;
      if (isFile(first)) { activeKind = "file"; try { fileLoad(first); setFileLevel(0); } catch (error) { /* ignora */ } return; }
      activeKind = "yt";
      ensurePlayer(first).then(() => { if (player && playerReady && !wantPlay) { try { player.cueVideoById({ videoId: first.youtubeId, startSeconds: first.start || 0 }); } catch (error) { /* ignora */ } } }).catch(() => {});
    }
  }

  // ------------------------------------------------------------------ Botões
  let dock = null;
  let toggle = null;
  let skip = null;

  function buildDock() {
    dock = document.createElement("div");
    dock.className = "sound-dock";
    dock.hidden = true;
    dock.innerHTML =
      '<button class="sound-button" id="soundToggle" type="button"><span class="sound-icon" aria-hidden="true"></span><span class="sound-label"></span></button>' +
      '<button class="sound-button sound-skip" id="soundSkip" type="button" aria-label="Trocar de música" title="Trocar de música" hidden><span aria-hidden="true"><svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><polygon points="5 4 15 12 5 20 5 4"/><line x1="19" x2="19" y1="5" y2="19"/></svg></span></button>';
    document.body.appendChild(dock);
    toggle = dock.querySelector("#soundToggle");
    skip = dock.querySelector("#soundSkip");
    toggle.addEventListener("click", onToggle);
    skip.addEventListener("click", () => { revealed = true; wantPlay = true; nextSong(); fadeIn(); });
  }

  function playing() {
    if (activeKind === "file") return Boolean(fileEl && !fileEl.paused && !fileEl.ended && fileLevel > 0);
    try { return Boolean(player && playerReady && player.getPlayerState && player.getPlayerState() === 1 && !player.isMuted()); } catch (error) { return false; }
  }

  function updateButtons() {
    if (!toggle) return;
    const on = enabled;
    const hasMusic = songs.length > 0;
    const isPlaying = on && hasMusic && playing();
    dock.dataset.state = !on ? "off" : isPlaying ? "playing" : hasMusic && revealed ? "tap" : "idle";
    toggle.querySelector(".sound-label").textContent = !on ? "Som desligado" : isPlaying ? "Tocando" : lastError && hasMusic && revealed ? (lastError === -2 ? "Arquivo com erro" : "Vídeo bloqueado") : hasMusic && revealed ? "Tocar música" : "Som ligado";
    toggle.setAttribute("aria-pressed", String(on));
    toggle.setAttribute("aria-label", !on ? "Ligar o som" : hasMusic && revealed && !isPlaying ? "Tocar a música" : "Desligar o som");
    skip.hidden = !(on && songs.length > 1 && revealed);
  }

  function resumeMusic() {
    wantPlay = true;
    beginSong().then(() => { startPlayback(); fadeIn(); setTimeout(updateButtons, 900); setTimeout(updateButtons, 2200); }).catch(() => {});
  }

  function onToggle() {
    if (!enabled) { // ligar de novo
      enabled = true;
      writeOff(false);
      audio();
      if (revealed && songs.length) resumeMusic();
      updateButtons();
      return;
    }
    if (songs.length && revealed && !playing()) { resumeMusic(); return; } // o navegador barrou o autoplay: o toque libera
    // desligar o som de vez (efeitos e música)
    enabled = false;
    writeOff(true);
    wantPlay = false;
    clearInterval(fadeTimer);
    fading = false;
    pauseFile();
    if (player && playerReady) { try { player.pauseVideo(); } catch (error) { /* ignora */ } }
    updateButtons();
  }

  // ------------------------------------------------------------------ Ganchos usados pelo script.js
  const api = {
    /** Clique no envelope: papel + o selo sonoro da pessoa. */
    envelopeOpen(person) { play(["paper", signatureOf(person)]); },
    /** Abriu o portão: busca as músicas e mostra o botão de som. */
    gateOpened(person) {
      currentPerson = person;
      revealed = false;
      wantPlay = false;
      if (!dock) buildDock();
      dock.hidden = false;
      updateButtons();
      loadSongs(person);
    },
    /** Clique em "Abrir carta" (ainda dentro do gesto da pessoa): deixa a música tocando, sem som. */
    beforeUnlock() {
      audio();
      if (!enabled || !songs.length) return;
      wantPlay = true;
      beginSong().catch(() => {});
    },
    wrongAnswer() { play(["error"]); stopMusic(); },
    /** A carta abriu: acerto e música subindo aos poucos. */
    letterOpened() {
      play(["paper", "sparkle"]);
      revealed = true;
      if (enabled && songs.length) {
        wantPlay = true;
        beginSong().then(() => { startPlayback(); fadeIn(); setTimeout(updateButtons, 900); setTimeout(updateButtons, 2200); }).catch(() => {});
      }
      updateButtons();
    },
    leave() {
      stopMusic();
      songs = [];
      currentPerson = null;
      if (dock) dock.hidden = true;
    },
    get enabled() { return enabled; }
  };
  window.CardSound = api;
  window.addEventListener("pagehide", () => { pauseFile(); try { if (player && playerReady) player.pauseVideo(); } catch (error) { /* ignora */ } });
})();
