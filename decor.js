/*
  Decoração de cada pessoa: elementos desenhados em SVG (nada de imagem de fora) que aparecem
  no envelope, no portão e na carta. Imagens e personagens de verdade entram depois pelas
  figurinhas do editor. Para decorar mais alguém, acrescente um conjunto em SETS.
*/
(() => {
  "use strict";
  const INK = "#251f33";
  const stroke = `stroke="${INK}" stroke-linejoin="round" stroke-linecap="round"`;

  /** Desenho em pixels: cada "1" vira um quadradinho, com sombra em grafite. */
  const px = (rows, fill) => {
    let top = "";
    let shadow = "";
    rows.forEach((row, y) => [...row].forEach((cell, x) => {
      if (cell !== "1") return;
      shadow += `<rect x="${x + 0.32}" y="${y + 0.32}" width="1" height="1"/>`;
      top += `<rect x="${x}" y="${y}" width="1" height="1"/>`;
    }));
    return `<g fill="${INK}">${shadow}</g><g fill="${fill}">${top}</g>`;
  };

  const spikes = (cx, cy, n, outer, inner) => Array.from({ length: n * 2 }, (_, i) => {
    const angle = (Math.PI * i) / n - Math.PI / 2;
    const radius = i % 2 ? inner * (0.88 + 0.16 * ((i * 5) % 3) / 2) : outer;
    return `${(cx + radius * Math.cos(angle)).toFixed(1)},${(cy + radius * Math.sin(angle)).toFixed(1)}`;
  }).join(" ");

  const HEART = ["0110110", "1111111", "1111111", "0111110", "0011100", "0001000"];
  const PIXEL_STAR = ["0001000", "0001000", "1111111", "0111110", "0011100", "0110110", "1100011"];

  // Cada peça: viewBox, largura padrão (px) e o desenho.
  const PIECES = {
    ball: { vb: "0 0 64 64", w: 58, body: `<circle cx="32" cy="32" r="28" fill="#fff" ${stroke} stroke-width="2.5"/><path d="M32 20 43 28 39 41H25L21 28Z" fill="${INK}" ${stroke} stroke-width="1.5"/><path d="M32 20V5M43 28 57 23M39 41 47 54M25 41 17 54M21 28 7 23" fill="none" ${stroke} stroke-width="2.2"/>` },
    pad: { vb: "0 0 64 64", w: 84, body: `<path d="M13 20c-6 0-9 6-10 14l-1 11c-1 7 4 11 10 10 5-1 8-5 11-9h18c3 4 6 8 11 9 6 1 11-3 10-10l-1-11c-1-8-4-14-10-14Z" fill="#fff" ${stroke} stroke-width="2.5"/><path d="M19 29v10M14 34h10" ${stroke} stroke-width="3.2" fill="none"/><circle cx="46" cy="31" r="2.6" fill="${INK}"/><circle cx="52" cy="37" r="2.6" fill="${INK}"/>` },
    bolt: { vb: "0 0 64 64", w: 50, body: `<path d="M37 3 13 37h15l-6 24 29-37H36Z" fill="#ffd36e" ${stroke} stroke-width="2.5"/>` },
    sparkle: { vb: "0 0 64 64", w: 36, body: `<path d="M32 3C34 22 42 30 61 32 42 34 34 42 32 61 30 42 22 34 3 32 22 30 30 22 32 3Z" fill="#fff" ${stroke} stroke-width="2.4"/>` },
    hearts: { vb: "0 0 25 7", w: 96, body: [0, 9, 18].map((dx) => `<g transform="translate(${dx} 0)">${px(HEART, "#e5483a")}</g>`).join("") },
    pstar: { vb: "0 0 7.4 7.4", w: 44, body: px(PIXEL_STAR, "#ffd36e") },
    burst: { vb: "0 0 64 64", w: 74, body: `<polygon points="${spikes(32, 32, 10, 31, 20)}" fill="#fff" ${stroke} stroke-width="2.5"/><text x="32" y="39.5" text-anchor="middle" font-family="'Bricolage Grotesque','Arial Black',sans-serif" font-weight="800" font-size="22" fill="${INK}">GG</text>` },

    vinyl: { vb: "0 0 64 64", w: 84, body: `<circle cx="32" cy="32" r="30" fill="${INK}"/><g fill="none" stroke="#fff" stroke-opacity=".16" stroke-width="1"><circle cx="32" cy="32" r="26"/><circle cx="32" cy="32" r="22"/><circle cx="32" cy="32" r="18"/></g><path d="M12 22A22 22 0 0 1 28 10" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width="2.4" stroke-linecap="round"/><circle cx="32" cy="32" r="10" fill="#a7d9ae" stroke="#fff" stroke-opacity=".5"/><circle cx="32" cy="32" r="2.4" fill="#f3f1f6"/>` },
    note: { vb: "0 0 40 56", w: 34, body: `<ellipse cx="13" cy="45" rx="10" ry="8" transform="rotate(-18 13 45)" fill="${INK}"/><path d="M22 42V6l16 8v10l-16-8" fill="${INK}" ${stroke} stroke-width="2"/>` },
    notes: { vb: "0 0 64 56", w: 50, body: `<ellipse cx="14" cy="45" rx="10" ry="8" transform="rotate(-18 14 45)" fill="${INK}"/><ellipse cx="46" cy="39" rx="10" ry="8" transform="rotate(-18 46 39)" fill="${INK}"/><path d="M22 42V10M54 36V4" ${stroke} stroke-width="3" fill="none"/><path d="M22 10 54 4v11L22 21Z" fill="${INK}" ${stroke} stroke-width="2"/>` },
    polaroid: { vb: "0 -8 72 96", w: 74, body: `<rect x="2" y="2" width="68" height="82" fill="#fffdf8" ${stroke} stroke-width="2.5"/><rect x="8" y="8" width="56" height="56" fill="#bfe3f2" ${stroke} stroke-width="2"/><circle cx="48" cy="24" r="7" fill="#f5c08f" ${stroke} stroke-width="1.6"/><path d="M8 64 24 36l12 16 10-12 18 24Z" fill="#7fb08a" ${stroke} stroke-width="2"/><path d="M14 75q6-6 12 0t12 0 12 0" fill="none" ${stroke} stroke-width="2"/><rect x="22" y="-6" width="28" height="12" fill="#f5c08f" fill-opacity=".9" transform="rotate(-4 36 0)" ${stroke} stroke-width="1.2"/>` },
    leaf: { vb: "0 0 64 64", w: 62, body: `<path d="M6 58C20 46 32 30 54 6" fill="none" ${stroke} stroke-width="2.5"/><path d="M20 46C10 44 6 34 10 26 20 28 25 37 20 46Z" fill="#7fb08a" ${stroke} stroke-width="2"/><path d="M30 34C32 24 41 20 48 22 48 32 40 38 30 34Z" fill="#9cc79a" ${stroke} stroke-width="2"/><path d="M38 24C32 18 33 9 39 4 46 8 47 17 38 24Z" fill="#7fb08a" ${stroke} stroke-width="2"/>` },
    sun: { vb: "0 0 64 64", w: 62, body: `<g ${stroke} stroke-width="2.6" fill="none"><path d="M32 4v8M32 52v8M4 32h8M52 32h8M12 12l6 6M46 46l6 6M52 12l-6 6M18 46l-6 6"/></g><circle cx="32" cy="32" r="12" fill="#f5c08f" ${stroke} stroke-width="2.6"/>` },
    phones: { vb: "0 0 64 56", w: 70, body: `<path d="M9 34A23 23 0 0 1 55 34" fill="none" ${stroke} stroke-width="4"/><rect x="3" y="31" width="13" height="21" rx="5" fill="#f5c08f" ${stroke} stroke-width="2.5"/><rect x="48" y="31" width="13" height="21" rx="5" fill="#f5c08f" ${stroke} stroke-width="2.5"/>` },
    camera: { vb: "0 0 64 52", w: 74, body: `<path d="M22 8h20l3 6h11a6 6 0 0 1 6 6v22a6 6 0 0 1-6 6H8a6 6 0 0 1-6-6V20a6 6 0 0 1 6-6h11Z" fill="#fffdf8" ${stroke} stroke-width="2.5"/><circle cx="32" cy="30" r="10.5" fill="#bfe3f2" ${stroke} stroke-width="2.5"/><circle cx="29" cy="27" r="2.6" fill="#fff"/><rect x="48" y="19" width="6" height="4" rx="1.5" fill="#f5c08f" ${stroke} stroke-width="1.5"/>` }
  };

  // x/y em % do espaço onde a peça fica; r = giro; s = tamanho; d = atraso da animação; c = classes
  // (dc-hide-sm some no celular; dc-spin gira; dc-blink pisca; dc-bounce quica; dc-up sobe e some).
  const SETS = {
    // Paulo: animes, jogos e esportes
    "pessoa-06": {
      env: [
        { t: "burst", x: "2%", y: "5%", r: -12, s: 1, c: "dc-pulse" },
        { t: "ball", x: "86%", y: "-5%", r: 14, s: 1, c: "dc-bounce" },
        { t: "hearts", x: "15%", y: "87%", r: -3, s: .9, c: "dc-blink" },
        { t: "sparkle", x: "6%", y: "44%", r: 0, s: .8, c: "dc-twinkle" },
        { t: "sparkle", x: "91%", y: "58%", r: 0, s: .6, c: "dc-twinkle", d: .6 }
      ],
      page: [
        { t: "ball", x: "4%", y: "7%", r: -14, s: 1.15, c: "dc-float" },
        { t: "pad", x: "89%", y: "10%", r: 10, s: 1, c: "dc-float", d: 1 },
        { t: "bolt", x: "7%", y: "34%", r: -10, s: .9, c: "dc-float dc-hide-sm", d: 2 },
        { t: "pstar", x: "93%", y: "40%", r: 6, s: 1, c: "dc-float dc-hide-sm", d: .5 },
        { t: "hearts", x: "3%", y: "62%", r: -4, s: 1, c: "dc-blink dc-hide-sm" },
        { t: "burst", x: "87%", y: "68%", r: 12, s: 1.15, c: "dc-pulse" },
        { t: "sparkle", x: "12%", y: "88%", r: 0, s: 1, c: "dc-twinkle dc-hide-sm" },
        { t: "ball", x: "85%", y: "92%", r: 20, s: .75, c: "dc-float dc-hide-sm", d: 1.5 }
      ],
      paper: [{ t: "burst", x: "82%", y: "91%", r: 10, s: .8, c: "dc-pulse" }]
    },
    // Lucas: música, fotos e natureza
    "pessoa-08": {
      env: [
        { t: "polaroid", x: "80%", y: "-9%", r: 8, s: 1, c: "dc-sway" },
        { t: "vinyl", x: "-4%", y: "78%", r: 0, s: .95, c: "dc-record" },
        { t: "leaf", x: "3%", y: "5%", r: -14, s: .8, c: "dc-sway" },
        { t: "note", x: "70%", y: "52%", r: 10, s: .8, c: "dc-up" },
        { t: "notes", x: "22%", y: "60%", r: -8, s: .7, c: "dc-up", d: .9 }
      ],
      page: [
        { t: "vinyl", x: "3%", y: "8%", r: 0, s: 1.2, c: "dc-spin" },
        { t: "notes", x: "91%", y: "8%", r: 12, s: 1, c: "dc-float", d: 1 },
        { t: "polaroid", x: "89%", y: "27%", r: 8, s: 1.1, c: "dc-sway" },
        { t: "leaf", x: "5%", y: "40%", r: -20, s: 1, c: "dc-sway dc-hide-sm", d: 1 },
        { t: "sun", x: "93%", y: "56%", r: 0, s: 1, c: "dc-spin-slow dc-hide-sm" },
        { t: "phones", x: "4%", y: "64%", r: -10, s: 1, c: "dc-float dc-hide-sm", d: 2 },
        { t: "camera", x: "88%", y: "76%", r: 8, s: 1, c: "dc-float", d: .5 },
        { t: "note", x: "10%", y: "88%", r: -10, s: 1, c: "dc-float dc-hide-sm", d: 1.5 },
        { t: "leaf", x: "86%", y: "92%", r: 160, s: .9, c: "dc-sway dc-hide-sm" }
      ],
      paper: [{ t: "note", x: "86%", y: "92%", r: 10, s: .9, c: "dc-float" }]
    }
  };

  const piece = (item) => {
    const spec = PIECES[item.t];
    if (!spec) return "";
    return `<span class="dc dc-${item.t} ${item.c || ""}" style="--x:${item.x};--y:${item.y};--r:${item.r || 0}deg;--s:${item.s || 1};--d:${item.d || 0}s;--w:${spec.w}px"><svg viewBox="${spec.vb}" aria-hidden="true" focusable="false">${spec.body}</svg></span>`;
  };
  const list = (person, key) => ((SETS[person.id] || {})[key] || []).map(piece).join("");

  window.CardDecor = {
    has: (person) => Boolean(SETS[person.id]),
    envelope: (person) => (SETS[person.id] ? `<span class="env-decor" aria-hidden="true">${list(person, "env")}</span>` : ""),
    page: (person) => list(person, "page"),
    paper: (person) => list(person, "paper")
  };
})();
