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
    palette: { vb: "0 0 64 56", w: 76, body: `<path d="M32 4C16 4 3 15 3 30c0 14 11 22 22 22 5 0 6-4 4-8-2-5 1-9 7-9h11c8 0 15-4 15-12C62 13 49 4 32 4Z" fill="#fffdf8" ${stroke} stroke-width="2.5"/><circle cx="17" cy="30" r="4.5" fill="#e5826a" ${stroke} stroke-width="1.8"/><circle cx="26" cy="18" r="4.5" fill="#f5c08f" ${stroke} stroke-width="1.8"/><circle cx="40" cy="16" r="4.5" fill="#9cc79a" ${stroke} stroke-width="1.8"/><circle cx="50" cy="26" r="4.5" fill="#8fb6e8" ${stroke} stroke-width="1.8"/>` },
    pencil: { vb: "0 0 64 64", w: 62, body: `<path d="M10 54 14 40 44 10l10 10L24 50Z" fill="#f5c08f" ${stroke} stroke-width="2.5"/><path d="m40 14 10 10" ${stroke} stroke-width="2.5"/><path d="M10 54 14 40l10 10Z" fill="#fffdf8" ${stroke} stroke-width="2.2"/><path d="m44 10 4-4a4 4 0 0 1 6 0l4 4a4 4 0 0 1 0 6l-4 4Z" fill="#e5826a" ${stroke} stroke-width="2.4"/>` },
    cloud: { vb: "0 0 64 40", w: 78, body: `<path d="M16 36A12 12 0 0 1 14 12a14 14 0 0 1 27-3 12 12 0 0 1 11 20 8 8 0 0 1-4 7Z" fill="#fff" ${stroke} stroke-width="2.5"/>` },
    drop: { vb: "0 0 40 52", w: 30, body: `<path d="M20 3C28 16 36 24 36 33a16 16 0 0 1-32 0c0-9 8-17 16-30Z" fill="#8fb6e8" ${stroke} stroke-width="2.4"/>` },
    car: { vb: "0 0 80 44", w: 92, body: `<path d="M4 32v-8c0-3 2-5 5-6l12-2 10-12h22l12 12 9 2c3 1 5 3 5 6v8Z" fill="#e5826a" ${stroke} stroke-width="2.5"/><path d="m27 17 8-9h14l9 9Z" fill="#bfe3f2" ${stroke} stroke-width="2"/><circle cx="20" cy="34" r="7" fill="${INK}"/><circle cx="62" cy="34" r="7" fill="${INK}"/><circle cx="20" cy="34" r="2.6" fill="#fff"/><circle cx="62" cy="34" r="2.6" fill="#fff"/>` },
    flag: { vb: "0 0 64 64", w: 54, body: `<path d="M12 6v54" ${stroke} stroke-width="3.5" fill="none"/><path d="M14 8h38v28H14Z" fill="#fff" ${stroke} stroke-width="2.5"/><g fill="${INK}"><rect x="14" y="8" width="9.5" height="9.3"/><rect x="33" y="8" width="9.5" height="9.3"/><rect x="23.5" y="17.3" width="9.5" height="9.3"/><rect x="42.5" y="17.3" width="9.5" height="9.3"/><rect x="14" y="26.6" width="9.5" height="9.4"/><rect x="33" y="26.6" width="9.5" height="9.4"/></g>` },
    tv: { vb: "0 0 64 56", w: 76, body: `<path d="M20 4 32 14 44 4" fill="none" ${stroke} stroke-width="2.5"/><rect x="4" y="14" width="56" height="38" rx="6" fill="#fffdf8" ${stroke} stroke-width="2.5"/><rect x="10" y="20" width="36" height="26" rx="3" fill="#bfe3f2" ${stroke} stroke-width="2"/><circle cx="53" cy="27" r="2.6" fill="${INK}"/><circle cx="53" cy="37" r="2.6" fill="${INK}"/><path d="m22 27 12 6-12 6Z" fill="${INK}"/>` },
    term: { vb: "0 0 72 52", w: 84, body: `<rect x="3" y="3" width="66" height="46" rx="5" fill="${INK}" ${stroke} stroke-width="2.5"/><path d="M3 14h66" stroke="#fff" stroke-opacity=".35" stroke-width="1.5"/><circle cx="10" cy="8.5" r="1.8" fill="#e5826a"/><circle cx="16" cy="8.5" r="1.8" fill="#f5c08f"/><circle cx="22" cy="8.5" r="1.8" fill="#a7d9ae"/><path d="m13 24 8 6-8 6" fill="none" stroke="#a7d9ae" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="M27 38h14" stroke="#fff" stroke-width="3" stroke-linecap="round"/>` },
    braces: { vb: "0 0 64 48", w: 66, body: `<text x="32" y="38" text-anchor="middle" font-family="'Bricolage Grotesque','Arial Black',sans-serif" font-weight="800" font-size="44" fill="#fffdf8" stroke="${INK}" stroke-width="2.4" paint-order="stroke">{ }</text>` },
    bug: { vb: "0 0 64 64", w: 52, body: `<path d="M22 20c0-8 4-14 10-14s10 6 10 14" fill="none" ${stroke} stroke-width="2.5"/><ellipse cx="32" cy="40" rx="15" ry="19" fill="#a7d9ae" ${stroke} stroke-width="2.5"/><path d="M32 22v37M17 34h-12M47 34h12M18 46l-10 7M46 46l10 7M19 25 9 18M45 25l10-7" fill="none" ${stroke} stroke-width="2.4"/>` },
    bandage: { vb: "0 0 64 40", w: 70, body: `<rect x="4" y="6" width="56" height="28" rx="14" transform="rotate(-18 32 20)" fill="#f5c08f" ${stroke} stroke-width="2.5"/><rect x="22" y="6" width="20" height="28" transform="rotate(-18 32 20)" fill="#fde9cf" ${stroke} stroke-width="2"/>` },
    photo: { vb: "0 0 64 56", w: 72, body: `<rect x="3" y="4" width="58" height="46" rx="4" fill="#fffdf8" ${stroke} stroke-width="2.5"/><circle cx="46" cy="18" r="5.5" fill="#f5c08f" ${stroke} stroke-width="2"/><path d="M3 42 20 24l12 14 8-8 21 20Z" fill="#7fb08a" ${stroke} stroke-width="2.2"/>` },
    star: { vb: "0 0 64 64", w: 44, body: `<path d="m32 4 8 19 20 2-15 14 5 20-18-11-18 11 5-20L4 25l20-2Z" fill="#ffd36e" ${stroke} stroke-width="2.5"/>` },
    coin: { vb: "0 0 64 64", w: 48, body: `<circle cx="32" cy="32" r="27" fill="#ffd36e" ${stroke} stroke-width="2.5"/><circle cx="32" cy="32" r="18" fill="none" ${stroke} stroke-width="2"/><path d="M32 20v24M26 26c0-4 12-4 12 0s-12 4-12 8 12 4 12 0" fill="none" ${stroke} stroke-width="2.4"/>` },
    mushroom: { vb: "0 0 64 64", w: 56, body: `<path d="M6 36C6 18 18 6 32 6s26 12 26 30Z" fill="#e5483a" ${stroke} stroke-width="2.5"/><circle cx="20" cy="22" r="6" fill="#fff" ${stroke} stroke-width="1.8"/><circle cx="44" cy="22" r="6" fill="#fff" ${stroke} stroke-width="1.8"/><path d="M18 36h28v12a8 8 0 0 1-8 8H26a8 8 0 0 1-8-8Z" fill="#fde9cf" ${stroke} stroke-width="2.5"/><circle cx="27" cy="44" r="2" fill="${INK}"/><circle cx="37" cy="44" r="2" fill="${INK}"/>` },
    sword: { vb: "0 0 64 64", w: 62, body: `<path d="M52 6 56 8 58 12 26 44 20 38Z" fill="#dfe6f0" ${stroke} stroke-width="2.4"/><path d="m14 34 16 16" ${stroke} stroke-width="4" fill="none"/><path d="m22 42-14 14" ${stroke} stroke-width="5" fill="none"/>` },
    book: { vb: "0 0 64 52", w: 74, body: `<path d="M32 10C24 4 12 4 4 8v38c8-4 20-4 28 2 8-6 20-6 28-2V8c-8-4-20-4-28 2Z" fill="#fffdf8" ${stroke} stroke-width="2.5"/><path d="M32 10v38" ${stroke} stroke-width="2.2" fill="none"/><path d="M11 16c6-1 12 0 17 3M11 24c6-1 12 0 17 3M36 19c5-3 11-4 17-3M36 27c5-3 11-4 17-3" fill="none" ${stroke} stroke-width="1.6"/>` },
    cross: { vb: "0 0 48 64", w: 40, body: `<path d="M18 4h12v14h14v12H30v30H18V30H4V18h14Z" fill="#fff4cf" ${stroke} stroke-width="2.5"/>` },
    moon: { vb: "0 0 56 64", w: 46, body: `<path d="M38 4A28 28 0 1 0 52 48 24 24 0 0 1 38 4Z" fill="#fff4cf" ${stroke} stroke-width="2.5"/>` },
    ninja: { vb: "0 0 64 64", w: 58, body: `<path d="m32 4 6 18 18-6-12 14 12 14-18-6-6 18-6-18-18 6 12-14L8 16l18 6Z" fill="#dfe6f0" ${stroke} stroke-width="2.4"/><circle cx="32" cy="30" r="5" fill="${INK}"/>` },
    tvhead: { vb: "0 0 64 56", w: 70, body: `<rect x="4" y="10" width="56" height="42" rx="6" fill="#fffdf8" ${stroke} stroke-width="2.5"/><g><rect x="10" y="16" width="8" height="30" fill="#e5483a"/><rect x="18" y="16" width="8" height="30" fill="#ffd36e"/><rect x="26" y="16" width="8" height="30" fill="#9cc79a"/><rect x="34" y="16" width="8" height="30" fill="#8fb6e8"/></g><rect x="10" y="16" width="32" height="30" fill="none" ${stroke} stroke-width="2"/><circle cx="51" cy="24" r="2.6" fill="${INK}"/><circle cx="51" cy="34" r="2.6" fill="${INK}"/><path d="M22 10 14 2M42 10l8-8" ${stroke} stroke-width="2.5" fill="none"/>` },
    play: { vb: "0 0 72 52", w: 80, body: `<rect x="3" y="4" width="66" height="44" rx="14" fill="#e5483a" ${stroke} stroke-width="2.5"/><path d="m29 16 18 10-18 10Z" fill="#fff" ${stroke} stroke-width="2"/>` },
    camera: { vb: "0 0 64 52", w: 74, body: `<path d="M22 8h20l3 6h11a6 6 0 0 1 6 6v22a6 6 0 0 1-6 6H8a6 6 0 0 1-6-6V20a6 6 0 0 1 6-6h11Z" fill="#fffdf8" ${stroke} stroke-width="2.5"/><circle cx="32" cy="30" r="10.5" fill="#bfe3f2" ${stroke} stroke-width="2.5"/><circle cx="29" cy="27" r="2.6" fill="#fff"/><rect x="48" y="19" width="6" height="4" rx="1.5" fill="#f5c08f" ${stroke} stroke-width="1.5"/>` }
  };

  // x/y em % do espaço onde a peça fica; r = giro; s = tamanho; d = atraso da animação; c = classes
  // (dc-hide-sm some no celular; dc-spin gira; dc-blink pisca; dc-bounce quica; dc-up sobe e some).
  const SETS = {
    // Madu: desenho, tinta e céu
    cosmos: {
      env: [
        { t: "palette", x: "78%", y: "-8%", r: 10, s: 1, c: "dc-sway" },
        { t: "cloud", x: "-3%", y: "6%", r: 0, s: .85, c: "dc-float" },
        { t: "pencil", x: "5%", y: "76%", r: -35, s: .8, c: "dc-sway", d: .6 },
        { t: "sparkle", x: "88%", y: "56%", r: 0, s: .7, c: "dc-twinkle" }
      ],
      page: [
        { t: "cloud", x: "3%", y: "6%", r: 0, s: 1.2, c: "dc-float" },
        { t: "palette", x: "88%", y: "9%", r: 8, s: 1, c: "dc-sway" },
        { t: "pencil", x: "5%", y: "34%", r: -30, s: 1.1, c: "dc-sway dc-hide-sm", d: 1 },
        { t: "drop", x: "93%", y: "36%", r: 0, s: 1, c: "dc-float dc-hide-sm", d: 2 },
        { t: "sparkle", x: "92%", y: "60%", r: 0, s: 1.1, c: "dc-twinkle" },
        { t: "cloud", x: "86%", y: "78%", r: 0, s: .9, c: "dc-float dc-hide-sm", d: 1.5 },
        { t: "drop", x: "6%", y: "62%", r: 0, s: .8, c: "dc-float dc-hide-sm" },
        { t: "pencil", x: "9%", y: "88%", r: 20, s: .9, c: "dc-sway dc-hide-sm" }
      ]
    },
    // Luis Miguel: jogos, carros e séries
    arcade: {
      env: [
        { t: "car", x: "-6%", y: "70%", r: -3, s: .9, c: "dc-bounce" },
        { t: "flag", x: "88%", y: "-6%", r: 8, s: .8, c: "dc-sway" },
        { t: "pstar", x: "4%", y: "6%", r: 0, s: .8, c: "dc-twinkle" },
        { t: "tv", x: "72%", y: "58%", r: 6, s: .7, c: "dc-sway" }
      ],
      page: [
        { t: "car", x: "3%", y: "10%", r: -4, s: 1.2, c: "dc-bounce" },
        { t: "flag", x: "92%", y: "9%", r: 8, s: 1.1, c: "dc-sway" },
        { t: "pad", x: "5%", y: "40%", r: -8, s: 1, c: "dc-float dc-hide-sm", d: 1 },
        { t: "pstar", x: "93%", y: "34%", r: 5, s: 1, c: "dc-twinkle dc-hide-sm" },
        { t: "tv", x: "88%", y: "60%", r: 6, s: 1, c: "dc-sway" },
        { t: "coin", x: "6%", y: "70%", r: 0, s: 1, c: "dc-float dc-hide-sm", d: 2 },
        { t: "bolt", x: "90%", y: "86%", r: 10, s: .9, c: "dc-float dc-hide-sm" },
        { t: "car", x: "8%", y: "90%", r: 3, s: .8, c: "dc-bounce dc-hide-sm", d: 1 }
      ]
    },
    // Gustavo: programação
    "pessoa-03": {
      env: [
        { t: "term", x: "76%", y: "-8%", r: 6, s: 1, c: "dc-sway" },
        { t: "braces", x: "2%", y: "6%", r: -6, s: .8, c: "dc-pulse" },
        { t: "bug", x: "4%", y: "74%", r: -20, s: .75, c: "dc-bounce" },
        { t: "sparkle", x: "90%", y: "58%", r: 0, s: .6, c: "dc-twinkle" }
      ],
      page: [
        { t: "term", x: "4%", y: "8%", r: -5, s: 1.2, c: "dc-sway" },
        { t: "braces", x: "88%", y: "8%", r: 6, s: 1.2, c: "dc-pulse" },
        { t: "bug", x: "6%", y: "44%", r: -15, s: 1.1, c: "dc-bounce dc-hide-sm" },
        { t: "bolt", x: "93%", y: "38%", r: 8, s: 1, c: "dc-float dc-hide-sm", d: 1 },
        { t: "pstar", x: "5%", y: "68%", r: 0, s: 1, c: "dc-twinkle dc-hide-sm" },
        { t: "sparkle", x: "91%", y: "60%", r: 0, s: 1.1, c: "dc-twinkle" },
        { t: "braces", x: "6%", y: "88%", r: 4, s: .9, c: "dc-pulse dc-hide-sm", d: 1 },
        { t: "term", x: "84%", y: "84%", r: -4, s: .9, c: "dc-sway dc-hide-sm", d: .5 }
      ]
    },
    // Isaque: arte, imagens e curativos (ícones do envelope)
    "pessoa-04": {
      env: [
        { t: "photo", x: "78%", y: "-8%", r: 8, s: 1, c: "dc-sway" },
        { t: "bandage", x: "-3%", y: "72%", r: -14, s: .85, c: "dc-sway" },
        { t: "star", x: "4%", y: "6%", r: -10, s: .7, c: "dc-twinkle" },
        { t: "sparkle", x: "88%", y: "56%", r: 0, s: .7, c: "dc-twinkle", d: .5 }
      ],
      page: [
        { t: "photo", x: "3%", y: "8%", r: -6, s: 1.2, c: "dc-sway" },
        { t: "bandage", x: "88%", y: "10%", r: 14, s: 1.1, c: "dc-float" },
        { t: "star", x: "6%", y: "40%", r: -10, s: 1, c: "dc-twinkle dc-hide-sm" },
        { t: "sparkle", x: "93%", y: "38%", r: 0, s: 1.1, c: "dc-twinkle dc-hide-sm", d: .6 },
        { t: "palette", x: "4%", y: "66%", r: 8, s: 1, c: "dc-sway dc-hide-sm", d: 1 },
        { t: "star", x: "91%", y: "62%", r: 12, s: .9, c: "dc-twinkle" },
        { t: "photo", x: "87%", y: "82%", r: 8, s: 1, c: "dc-sway dc-hide-sm", d: 2 },
        { t: "bandage", x: "7%", y: "90%", r: -10, s: .9, c: "dc-float dc-hide-sm" }
      ]
    },
    // Ronaldo: TV, jogos e moedas
    "pessoa-05": {
      env: [
        { t: "tvhead", x: "78%", y: "-8%", r: 6, s: 1, c: "dc-sway" },
        { t: "coin", x: "3%", y: "6%", r: 0, s: .8, c: "dc-bounce" },
        { t: "mushroom", x: "-1%", y: "72%", r: -6, s: .75, c: "dc-bounce", d: .5 },
        { t: "sparkle", x: "90%", y: "56%", r: 0, s: .6, c: "dc-twinkle" }
      ],
      page: [
        { t: "tvhead", x: "3%", y: "8%", r: -5, s: 1.2, c: "dc-sway" },
        { t: "coin", x: "92%", y: "8%", r: 0, s: 1.2, c: "dc-bounce" },
        { t: "mushroom", x: "5%", y: "42%", r: -6, s: 1.1, c: "dc-bounce dc-hide-sm", d: .5 },
        { t: "pad", x: "88%", y: "36%", r: 10, s: 1, c: "dc-float dc-hide-sm", d: 1 },
        { t: "coin", x: "6%", y: "68%", r: 0, s: .9, c: "dc-bounce dc-hide-sm", d: 1 },
        { t: "pstar", x: "92%", y: "60%", r: 0, s: 1, c: "dc-twinkle" },
        { t: "tvhead", x: "86%", y: "82%", r: 6, s: .9, c: "dc-sway dc-hide-sm", d: 1.5 },
        { t: "hearts", x: "5%", y: "90%", r: -3, s: 1, c: "dc-blink dc-hide-sm" }
      ]
    },
    // Samuel: animes, jogos e religião
    "pessoa-07": {
      env: [
        { t: "ninja", x: "80%", y: "-8%", r: 10, s: 1, c: "dc-pulse" },
        { t: "book", x: "-4%", y: "70%", r: -8, s: .85, c: "dc-sway" },
        { t: "star", x: "5%", y: "6%", r: -6, s: .75, c: "dc-twinkle" },
        { t: "sparkle", x: "90%", y: "56%", r: 0, s: .6, c: "dc-twinkle" }
      ],
      page: [
        { t: "ninja", x: "4%", y: "8%", r: -10, s: 1.2, c: "dc-spin" },
        { t: "star", x: "92%", y: "8%", r: 4, s: 1.2, c: "dc-twinkle" },
        { t: "sword", x: "5%", y: "40%", r: -10, s: 1.1, c: "dc-sway dc-hide-sm", d: 1 },
        { t: "moon", x: "93%", y: "36%", r: 12, s: 1, c: "dc-float dc-hide-sm" },
        { t: "book", x: "3%", y: "66%", r: -6, s: 1.1, c: "dc-sway dc-hide-sm", d: .5 },
        { t: "pad", x: "88%", y: "62%", r: 8, s: 1, c: "dc-float", d: 1 },
        { t: "burst", x: "6%", y: "88%", r: 10, s: .9, c: "dc-pulse dc-hide-sm" },
        { t: "star", x: "90%", y: "88%", r: 8, s: .9, c: "dc-twinkle dc-hide-sm" }
      ]
    },
    // Davi: jogos, animes, YouTube e vídeos
    "pessoa-09": {
      env: [
        { t: "play", x: "76%", y: "-8%", r: 6, s: 1, c: "dc-pulse" },
        { t: "ninja", x: "2%", y: "6%", r: -10, s: .8, c: "dc-pulse" },
        { t: "pad", x: "-3%", y: "72%", r: -8, s: .75, c: "dc-bounce" },
        { t: "sparkle", x: "90%", y: "56%", r: 0, s: .6, c: "dc-twinkle" }
      ],
      page: [
        { t: "play", x: "3%", y: "8%", r: -6, s: 1.2, c: "dc-pulse" },
        { t: "pad", x: "88%", y: "10%", r: 10, s: 1.1, c: "dc-float" },
        { t: "ninja", x: "5%", y: "40%", r: -10, s: 1.1, c: "dc-spin dc-hide-sm" },
        { t: "pstar", x: "93%", y: "38%", r: 6, s: 1, c: "dc-twinkle dc-hide-sm" },
        { t: "burst", x: "88%", y: "64%", r: 12, s: 1.1, c: "dc-pulse" },
        { t: "tv", x: "4%", y: "68%", r: -6, s: 1, c: "dc-sway dc-hide-sm" },
        { t: "sparkle", x: "10%", y: "90%", r: 0, s: 1, c: "dc-twinkle dc-hide-sm" },
        { t: "play", x: "84%", y: "88%", r: 8, s: .9, c: "dc-float dc-hide-sm", d: 1 }
      ]
    },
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
