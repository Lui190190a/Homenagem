let PEOPLE = [];

const homeView = document.querySelector("#homeView");
const gateView = document.querySelector("#gateView");
const letterView = document.querySelector("#letterView");
const peopleGrid = document.querySelector("#peopleGrid");
const memoryForm = document.querySelector("#memoryForm");
const memoryAnswer = document.querySelector("#memoryAnswer");
const answerFeedback = document.querySelector("#answerFeedback");
const toast = document.querySelector("#toast");
let activePerson = null;
let toastTimer = null;
let navigationSequence = 0;

const CARD_THEME_ICONS = {
  cosmos: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="12" r="3.2"/><ellipse cx="12" cy="12" rx="9.5" ry="3.6" transform="rotate(-32 12 12)"/><circle cx="19.8" cy="5.6" r="1" fill="currentColor"/></svg>`,
  arcade: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M7 8.5h10a4 4 0 0 1 3.8 2.8l1.1 3.8a2 2 0 0 1-3.1 2.2l-3.1-2H8.3l-3.1 2a2 2 0 0 1-3.1-2.2l1.1-3.8A4 4 0 0 1 7 8.5Z"/><path d="M8 10.5v4m-2-2h4"/><circle cx="16" cy="11.5" r=".7" fill="currentColor"/><circle cx="18" cy="14.5" r=".7" fill="currentColor"/></svg>`,
  atelier: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M12 3.2a8.8 8.8 0 1 0 0 17.6h1.1a2.1 2.1 0 0 0 1.4-3.7 1.7 1.7 0 0 1 1.1-3h2.1A3.1 3.1 0 0 0 20.8 11 8.9 8.9 0 0 0 12 3.2Z"/><circle cx="7.5" cy="11" r=".8" fill="currentColor"/><circle cx="10" cy="7.5" r=".8" fill="currentColor"/><circle cx="14" cy="7.5" r=".8" fill="currentColor"/><circle cx="17" cy="10" r=".8" fill="currentColor"/></svg>`
};
function renderPeople() {
  if (!PEOPLE.length) {
    peopleGrid.textContent = "Ainda não há cartas.";
    return;
  }

  peopleGrid.innerHTML = PEOPLE.map((person) => `
    <button class="person-card theme-${person.theme}" type="button" data-person-id="${escapeHtml(person.id)}" aria-label="Abrir a carta de ${escapeHtml(person.name)}">
      <span class="card-envelope" aria-hidden="true">
  <span class="envelope-flap"></span>
  <span class="envelope-icon">${Object.prototype.hasOwnProperty.call(CARD_THEME_ICONS, person.theme) ? CARD_THEME_ICONS[person.theme] : ""}</span>
  <svg class="envelope-folds" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M1 1 50 51 99 1M1 99 39 61M99 99 61 61"/></svg>
</span>
      <span class="card-topline">
        <span class="card-flag">${escapeHtml(person.themeLabel)}</span>
      </span>
      <span class="card-main">
        <h3>${escapeHtml(person.name)}</h3>
        <p>${escapeHtml(person.subtitle)}</p>
      </span>
      <span class="card-bottomline">
        <span>${escapeHtml(person.cardNote)}</span>
        <span class="card-open" aria-hidden="true">↗</span>
      </span>
      <span class="card-glint" aria-hidden="true"></span>
      ${person.id === "arcade" ? `<span class="luis-card-art" aria-hidden="true"><svg viewBox="0 0 190 145" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M23 101h74l12-29-11-23H39L23 76v25Z" fill="#B9E9DC" fill-opacity=".13" stroke="#C9F5E9" stroke-width="3"/><path d="M39 80h51l-7-20H48L39 80Z" fill="#9DD9D1" fill-opacity=".3" stroke="#D7FFF1" stroke-width="2"/><path d="M43 101a10 10 0 1 0 0 .1m45-.1a10 10 0 1 0 0 .1" stroke="#F2B28E" stroke-width="5"/><path d="M56 131h89m-67 0 18-20 16 20m34 0h11l9-13-12-18h-24l-13 18h-15" stroke="#F3B58F" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="101" cy="131" r="7" stroke="#F3B58F" stroke-width="3"/><circle cx="148" cy="131" r="7" stroke="#F3B58F" stroke-width="3"/><path d="M132 30h35v28h-35zM143 36v16m-8-8h16m29 21-5 7m-16-39 7-7" stroke="#FFDB9B" stroke-width="3" stroke-linecap="round"/></svg></span>` : ""}
      ${person.id === "pessoa-03" ? `<span class="gustavo-card-art" aria-hidden="true"><svg viewBox="0 0 190 145" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M19 104V78h17V62h18V48h18v16h18v16h16v24H19Z" fill="#355644" stroke="#BDE6A5" stroke-width="2"/><path d="M40 104V84h18v20m19 0V78h18v26" fill="#7FA76F"/><path d="M110 112 148 43l8 5-37 69-10 7 1-12Z" fill="#D4C47A" stroke="#F5E8B2" stroke-width="2"/><path d="m145 45 9-19 10 6-8 17" stroke="#F5E8B2" stroke-width="3" stroke-linejoin="round"/><path d="M122 90h52v32h-52z" fill="#203A32" stroke="#A9D8B3" stroke-width="2"/><path d="M133 101h7m7 0h7m7 0h-7m-21 10h7m7 0h7" stroke="#A9D8B3" stroke-width="3" stroke-linecap="round"/><path d="M28 32h16m-8-8v16m119 85h2m10 0h2" stroke="#F4D889" stroke-width="3" stroke-linecap="round"/></svg></span>` : ""}
      ${person.id === "pessoa-04" ? `<span class="isaque-card-art" aria-hidden="true"><svg viewBox="0 0 190 145" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M33 111 67 31l23 36-30 48-27 9Z" fill="#F1D9C8" stroke="#FFF1E5" stroke-width="3" stroke-linejoin="round"/><path d="m67 31 13-12 23 36-13 12-23-36Z" fill="#DBA67F" stroke="#FFF1E5" stroke-width="3" stroke-linejoin="round"/><path d="m61 115 89-84M71 127l89-84M29 70l-17-8m24-8-11-16m87 89 20 9m-3-31 18 2" stroke="#F0B28F" stroke-width="3" stroke-linecap="round"/><path d="M120 37h37v28h-37z" fill="#241D31" stroke="#E8C7B1" stroke-width="2"/><path d="m128 55 7-9 6 7 7-10" stroke="#F0B28F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="m43 28 2-8m-6 4 8 2m101 91 2-8m-6 4 8 2" stroke="#FFF1E5" stroke-width="2" stroke-linecap="round"/></svg></span>` : ""}
      ${person.id === "pessoa-05" ? `<span class="ronaldo-card-art" aria-hidden="true"><svg viewBox="0 0 190 145" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M20 29 79 18l13 61-59 10-13-60Z" fill="#241E35" stroke="#F5D7BB" stroke-width="3"/><path d="m31 39 44-8 8 39-43 8-9-39Z" fill="#5A3C6A" fill-opacity=".62" stroke="#BFA5DC" stroke-width="2"/><path d="m39 67 10-13 9 7 12-18" stroke="#F5A27D" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="M107 69c-8-6-5-17 4-20l17-4 18 4c9 3 12 14 4 20l-11 14-11-6-11 6-10-14Z" fill="#D9E5CE" fill-opacity=".92" stroke="#FFF1D9" stroke-width="3" stroke-linejoin="round"/><path d="m120 53 4 8m21-8-4 8m-19 1 4 4m18-4-4 4" stroke="#4A3C5D" stroke-width="3" stroke-linecap="round"/><circle cx="136" cy="61" r="3" fill="#F08E6B"/><path d="m111 97 22-13 22 13-22 13-22-13Z" fill="#F0C76D" fill-opacity=".32" stroke="#F5D58D" stroke-width="2"/><path d="M28 111h27v8H28zm8-8h11v8H36zm85 26h9v-9h9v9h9v9h-9v9h-9v-9h-9z" fill="#BFE36A"/><path d="m96 31 6-10m5 15 11-3m51 30 10-4m-7 15 12 2" stroke="#F5A27D" stroke-width="3" stroke-linecap="round"/></svg></span>` : ""}
      ${person.id === "cosmos" ? `<span class="madu-card-art" aria-hidden="true"><span class="madu-art-pencil">✎</span><span class="madu-art-cloud"><i aria-label="acento agudo">´</i></span><span class="madu-art-spark">✦</span></span>` : ""}
      <span class="card-orbit-mark" aria-hidden="true">${escapeHtml(person.symbol)}</span>
    </button>
  `).join("");
}

async function loadPeople() {
  const response = await fetch("/api/cards", { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`Card API returned ${response.status}`);
  const payload = await response.json();
  if (!Array.isArray(payload.people)) throw new Error("Card API returned an invalid response");
  PEOPLE = payload.people;
  renderPeople();
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

async function showView(view) {
  const sequence = ++navigationSequence;
  const views = [homeView, gateView, letterView];
  const current = views.find((section) => !section.hidden && section !== view);
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (current && !reduceMotion) {
    current.classList.add("is-leaving");
    await new Promise((resolve) => window.setTimeout(resolve, 260));
  }
  if (sequence !== navigationSequence) return false;

  views.forEach((section) => {
    if (section !== view) {
      section.hidden = true;
      section.classList.remove("is-active", "is-leaving");
    }
  });
  view.hidden = false;
  view.classList.remove("is-leaving", "is-active");
  void view.offsetWidth;
  view.classList.add("is-active");
  window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
  return true;
}


function ensureGustavoSceneArt(view) {
  if (view.dataset.personId !== "pessoa-03" || view.querySelector(".gustavo-scene-art")) return;
  view.insertAdjacentHTML("beforeend", `<div class="gustavo-scene-art" aria-hidden="true"><svg viewBox="0 0 420 320" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M37 65h146v105H37z" fill="#172A23" fill-opacity=".68" stroke="#B9DDA2" stroke-opacity=".78" stroke-width="3"/><path d="M52 80h116v75H52z" stroke="#85B89A" stroke-opacity=".65" stroke-width="2"/><path d="m68 101 13 11-13 11m26 0h18m-44 17 13 11-13 11m26 0h34" stroke="#DFCB7A" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M80 171h60l-8 17H89l-9-17Z" fill="#90BFA0" fill-opacity=".28" stroke="#B9DDA2" stroke-width="3"/><path d="M207 183h178v25H207z" fill="#45674C" stroke="#B9DDA2" stroke-width="3"/><path d="M220 183v-41h34v41m10 0v-66h39v66m9 0v-32h43v32m14 0v-54h31v54" fill="#31553E" stroke="#B9DDA2" stroke-width="3"/><path d="M269 117V81h12V63h18v24h17v30m-10-53h-9m-6-9v-8" stroke="#DFCB7A" stroke-width="3"/><path d="M207 208h178v22H207z" fill="#9FCB8D" fill-opacity=".16" stroke="#B9DDA2" stroke-width="2"/><path d="M220 231v14m16-14v14m16-14v14m16-14v14m16-14v14m16-14v14m16-14v14m16-14v14m16-14v14m16-14v14m16-14v14" stroke="#B9DDA2" stroke-opacity=".6" stroke-width="2"/><path d="m72 250 30-50m-30 50 54 2m-25-43 37 17m104 45h88" stroke="#E5C97A" stroke-width="4" stroke-linecap="round"/><path d="m97 197 9-10m-9 10-14-5m248 76-9-8m9 8 10-8" stroke="#F1D996" stroke-width="3" stroke-linecap="round"/><path d="M47 42v-14m-7 7h14m294 14V35m-7 7h14" stroke="#D7ECA8" stroke-width="3" stroke-linecap="round"/></svg></div>`);
}

function ensureLuisSceneArt(view) {
  if (view.dataset.personId !== "arcade" || view.querySelector(".luis-scene-art")) return;
  view.insertAdjacentHTML("beforeend", `<div class="luis-scene-art" aria-hidden="true"><svg viewBox="0 0 420 310" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M37 46h126v91H37z" fill="#B7E9D9" fill-opacity=".08" stroke="#B7E9D9" stroke-opacity=".76" stroke-width="3"/><path d="M52 60h96v63H52z" stroke="#B7E9D9" stroke-opacity=".65" stroke-width="2"/><path d="M59 111V72l17 20 14-13 18 22 13-14 20 24" stroke="#F3B18C" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="M71 127h57m-43 0 8 13h29l8-13" stroke="#B7E9D9" stroke-width="3" stroke-linejoin="round"/><path d="M210 142h140l20-35-17-39h-105l-30 43-8 31Z" fill="#A8D8D0" fill-opacity=".12" stroke="#E6F7E9" stroke-width="4" stroke-linejoin="round"/><path d="M235 106h102l-12-25h-72l-18 25Z" fill="#A8D8D0" fill-opacity=".2" stroke="#E6F7E9" stroke-width="3"/><circle cx="250" cy="143" r="15" fill="#27343A" stroke="#F3B18C" stroke-width="5"/><circle cx="338" cy="143" r="15" fill="#27343A" stroke="#F3B18C" stroke-width="5"/><path d="m96 226 19-34h19l27 40h-59l-9 10h-20m46-50 10-17m-2 17h20m45 41h73l12-29-11-22h-47l-19 20-8 31Z" stroke="#F3B18C" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="127" cy="232" r="11" stroke="#F3B18C" stroke-width="4"/><circle cx="155" cy="232" r="11" stroke="#F3B18C" stroke-width="4"/><path d="M54 177v-19m-9 9h18m306-67V81m-8 8h16m-119 150v-16m-8 8h16" stroke="#FFDB9B" stroke-width="3" stroke-linecap="round"/></svg></div>`);
}

function ensureMaduSceneArt(view) {
  if (view.dataset.personId !== "cosmos" || view.querySelector(".madu-scene-art")) return;
  view.insertAdjacentHTML("beforeend", `<div class="madu-scene-art" aria-hidden="true">
    <svg viewBox="0 0 360 300" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M66 82 153 44l91 38-90 43-88-43Z" fill="#EBC8B8" fill-opacity=".22" stroke="#FFE7D5" stroke-opacity=".8" stroke-width="3"/>
      <path d="M66 82v111l88 46V125M244 82v111l-90 46" fill="#A8CFCA" fill-opacity=".12" stroke="#FFE7D5" stroke-opacity=".75" stroke-width="3"/>
      <path d="m82 97 59 30v80l-59-31V97Zm143 0-62 30v80l62-31V97Z" fill="#F2D9BD" fill-opacity=".16"/>
      <path d="m96 167 23-23 17 15 18-23 21 17 18-27 28 24" stroke="#F7BDA8" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="m98 179 48 25m52-24-32 17" stroke="#B8DAD5" stroke-width="3" stroke-linecap="round"/>
      <path d="m272 54 44 108-16 9-52-101 24-16Z" fill="#E9B39E" stroke="#FFE6D0" stroke-width="3" stroke-linejoin="round"/>
      <path d="m248 70-7-14 24-16 10 14m25 108 14 10-14 21-16-13" fill="#D7C5EC" stroke="#FFE6D0" stroke-width="3" stroke-linejoin="round"/>
      <path d="M299 35v-17m-9 9h18M51 48V32m-8 8h16M301 221v-14m-7 7h14" stroke="#F4D2A6" stroke-width="3" stroke-linecap="round"/>
      <path d="M40 244c8-13 28-12 35 1 13-5 27 3 26 17H38c-4-6-3-13 2-18Z" stroke="#DCEDE4" stroke-width="3" stroke-linejoin="round"/>
      <path d="m76 233 7-12" stroke="#F2B89E" stroke-width="4" stroke-linecap="round"/>
    </svg>
  </div>`);
}

function ensureIsaqueSceneArt(view) {
  if (view.dataset.personId !== "pessoa-04" || view.querySelector(".isaque-scene-art, .ronaldo-scene-art")) return;
  view.insertAdjacentHTML("beforeend", `<div class="isaque-scene-art" aria-hidden="true"><svg viewBox="0 0 420 320" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="m41 89 74-33 64 32-74 35-64-34Z" fill="#F3D8C5" fill-opacity=".12" stroke="#F5D8C4" stroke-opacity=".82" stroke-width="3"/><path d="m51 91 51 27m59-27-53 31" stroke="#F1AA84" stroke-width="3"/><path d="m242 190 101-137m-85 149L360 65" stroke="#F0B18C" stroke-opacity=".7" stroke-width="3" stroke-linecap="round"/><path d="m260 181 72-97 24 17-72 97-25 8 1-25Z" fill="#D99E77" fill-opacity=".34" stroke="#FFE8D6" stroke-width="3" stroke-linejoin="round"/><path d="m332 84 21-35 24 18-21 34" fill="#E9D5C4" fill-opacity=".3" stroke="#FFE8D6" stroke-width="3" stroke-linejoin="round"/><path d="M56 195h68v44H56z" fill="#201D2A" fill-opacity=".55" stroke="#D5B8C4" stroke-width="2"/><path d="m68 224 14-17 12 11 17-20" stroke="#F0B18C" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="m43 56-15-8m24-7-4-17m202 36-11-14m29-1 2-18m81 179 18-4m-14-14 11-13" stroke="#F3D6C3" stroke-width="3" stroke-linecap="round"/></svg></div>`);
}

function ensureRonaldoSceneArt(view) {
  if (view.dataset.personId !== "pessoa-05" || view.querySelector(".ronaldo-scene-art")) return;
  view.insertAdjacentHTML("beforeend", `<div class="ronaldo-scene-art" aria-hidden="true"><svg viewBox="0 0 420 320" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="m39 48 124-22 27 119-126 22L39 48Z" fill="#211B31" fill-opacity=".56" stroke="#EBD2C8" stroke-width="3"/><path d="m58 61 91-16 18 87-92 16-17-87Z" fill="#6A466D" fill-opacity=".4" stroke="#B9A0D1" stroke-width="2"/><path d="m68 118 20-27 21 17 23-37 23 27" stroke="#F3A07D" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="m236 118 22-28 42 3 38 26 17 33-18 20-30-6-26 7-37-23-8-32Z" fill="#D9E4CD" fill-opacity=".88" stroke="#FFF1D9" stroke-width="4" stroke-linejoin="round"/><path d="m268 115 15 4m46-4-15 4m-29 11 12 9m25-9-11 9" stroke="#4B3B5B" stroke-width="4" stroke-linecap="round"/><circle cx="296" cy="129" r="5" fill="#EF8D6C"/><path d="M218 202h91v45h-91z" fill="#201A30" fill-opacity=".72" stroke="#E8CB9B" stroke-width="3"/><path d="m231 230 13-17 13 12 17-21 17 16" stroke="#BFE36A" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M70 207h105v46H70z" fill="#3A2949" fill-opacity=".56" stroke="#D9C1D0" stroke-width="3"/><path d="m83 238 13-15 15 12 18-23 15 17 17-10" stroke="#F0A17E" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="m45 202 12-5 13 5-3 13H49l-4-13Zm321-106 14-24 14 24-14 24-14-24Z" fill="#F1CA73" fill-opacity=".45" stroke="#F1D789" stroke-width="3"/><path d="m59 55-13-13m157 4 12-14m166 148 18-5m-3 21 16 2m-254 77 14 8m28-2 11-10" stroke="#F5A27D" stroke-width="4" stroke-linecap="round"/><path d="M288 54h82l-8 39h-49l-16 13 4-13h-13V54Z" fill="#241D34" stroke="#EBD2C8" stroke-width="2"/><path d="M303 76h53" stroke="#BFE36A" stroke-width="3" stroke-linecap="round"/></svg></div>`);
}

function clearSceneArt(view) {
  view.querySelectorAll(".madu-scene-art, .luis-scene-art, .gustavo-scene-art, .isaque-scene-art, .ronaldo-scene-art")
    .forEach((art) => art.remove());
}

function openGate(person) {
  activePerson = person;
  gateView.dataset.theme = person.theme;
  gateView.dataset.personId = person.id;
  clearSceneArt(gateView);
  ensureMaduSceneArt(gateView);
  ensureLuisSceneArt(gateView);
  ensureGustavoSceneArt(gateView);
  ensureIsaqueSceneArt(gateView);
  ensureRonaldoSceneArt(gateView);
  document.querySelector("#gateIndex").textContent = `Carta de ${person.name}`;
  document.querySelector("#gateSymbol").textContent = person.symbol;
  document.querySelector("#gateEyebrow").textContent = person.themeLabel;
  document.querySelector("#questionLabel").textContent = person.question;
  document.querySelector("#gateContent h2").innerHTML = `Antes de abrir,<br><em>uma lembrança.</em>`;
  memoryAnswer.value = "";
  answerFeedback.textContent = "";
  answerFeedback.className = "answer-feedback";
  memoryForm.classList.remove("is-shaking");
  showView(gateView).then((shown) => {
    if (shown && activePerson === person) window.setTimeout(() => memoryAnswer.focus({ preventScroll: true }), 220);
  });
}

function openLetter(person, letter) {
  activePerson = person;
  letterView.dataset.theme = person.theme;
  letterView.dataset.personId = person.id;
  clearSceneArt(letterView);
  ensureMaduSceneArt(letterView);
  ensureLuisSceneArt(letterView);
  ensureGustavoSceneArt(letterView);
  ensureIsaqueSceneArt(letterView);
  ensureRonaldoSceneArt(letterView);
  document.querySelector("#letterIndex").textContent = `Uma carta só sua, ${person.name}`;
  document.querySelector("#letterTag").innerHTML = `<span>✳</span> ${escapeHtml(person.themeLabel)}`;
  document.querySelector("#letterDate").textContent = letter.date;
  document.querySelector("#letterHeading").textContent = letter.heading;
  document.querySelector("#letterBody").innerHTML = letter.paragraphs.map((paragraph, index) => `<p style="--paragraph-order:${index}">${escapeHtml(paragraph)}</p>`).join("");
  document.querySelector("#letterSignoff").textContent = letter.signoff;
  document.querySelector("#letterSignature").textContent = letter.signature;
  document.querySelector("#paperPageNumber").textContent = String(PEOPLE.indexOf(person) + 1).padStart(2, "0");
  showView(letterView);
  createConfetti(person.theme);
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("show"), 2700);
}

function createConfetti(theme) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const colors = theme === "arcade"
    ? ["#9fe2ca", "#e9d08c", "#f0eee1", "#78bcb1"]
    : theme === "atelier"
      ? ["#f3b49b", "#f0d48d", "#d4b8ec", "#a9d8d1"]
      : ["#d5c4ec", "#c5b48c", "#f0eee1", "#a99ac7"];
  for (let i = 0; i < 28; i++) {
    const piece = document.createElement("span");
    piece.className = "confetti";
    piece.style.background = colors[i % colors.length];
    piece.style.setProperty("--dx", `${(Math.random() - .5) * 520}px`);
    piece.style.setProperty("--dy", `${(Math.random() - .6) * 520}px`);
    piece.style.setProperty("--rot", `${Math.random() * 760 - 380}deg`);
    piece.style.animationDelay = `${Math.random() * .18}s`;
    document.body.appendChild(piece);
    window.setTimeout(() => piece.remove(), 1700);
  }
}

peopleGrid.addEventListener("click", (event) => {
  const card = event.target.closest("[data-person-id]");
  if (!card) return;
  const person = PEOPLE.find((entry) => entry.id === card.dataset.personId);
  if (person) openGate(person);
});

memoryForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!activePerson) return;
  const person = activePerson;
  const answer = memoryAnswer.value.trim();
  const submitButton = memoryForm.querySelector("button[type='submit']");

  if (!answer) {
    answerFeedback.textContent = "Digite sua resposta.";
    memoryForm.classList.remove("is-shaking", "is-unlocked");
    void memoryForm.offsetWidth;
    memoryForm.classList.add("is-shaking");
    memoryAnswer.focus();
    return;
  }

  memoryAnswer.disabled = true;
  submitButton.disabled = true;
  answerFeedback.textContent = "Verificando…";
  answerFeedback.className = "answer-feedback";

  try {
    const response = await fetch("/api/unlock", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ personId: person.id, answer })
    });
    const payload = await response.json().catch(() => ({}));
    if (activePerson !== person) return;

    if (response.status === 401 || response.status === 429) {
      answerFeedback.textContent = payload.error || "Resposta incorreta. Tente de novo.";
      memoryForm.classList.remove("is-shaking", "is-unlocked");
      void memoryForm.offsetWidth;
      memoryForm.classList.add("is-shaking");
      memoryAnswer.disabled = false;
      submitButton.disabled = false;
      memoryAnswer.focus();
      return;
    }
    if (!response.ok || !payload.letter) {
      throw new Error(`Unlock API returned ${response.status}`);
    }

    answerFeedback.textContent = "Resposta certa. Abrindo a carta…";
    answerFeedback.classList.add("success");
    memoryForm.classList.add("is-unlocked");
    window.setTimeout(() => {
      memoryAnswer.disabled = false;
      submitButton.disabled = false;
      if (activePerson === person) openLetter(person, payload.letter);
    }, 420);
  } catch (error) {
    console.error("Could not verify the memory answer:", error);
    if (activePerson !== person) return;
    answerFeedback.textContent = "Não foi possível verificar. Tente novamente.";
    memoryForm.classList.remove("is-unlocked");
    memoryAnswer.disabled = false;
    submitButton.disabled = false;
  }
});

function returnHome() {
  activePerson = null;
  memoryAnswer.disabled = false;
  memoryForm.querySelector("button[type='submit']").disabled = false;
  memoryForm.classList.remove("is-unlocked", "is-shaking");
  showView(homeView);
}

document.querySelectorAll("[data-go-home]").forEach((button) => button.addEventListener("click", returnHome));
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !homeView.hidden) return;
  if (event.key === "Escape" && (!gateView.hidden || !letterView.hidden)) returnHome();
});

loadPeople().catch((error) => {
  console.error("Could not load the cards:", error);
  peopleGrid.textContent = "Não foi possível carregar as cartas. Tente novamente.";
});

// Inclinação delicada dos cartões em dispositivos com mouse; sem efeitos extras no toque.
if (window.matchMedia("(hover: hover) and (pointer: fine)").matches && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
  peopleGrid.addEventListener("pointermove", (event) => {
    const card = event.target.closest(".person-card");
    if (!card) return;
    const bounds = card.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width;
    const y = (event.clientY - bounds.top) / bounds.height;
    card.style.setProperty("--tilt-x", `${(x - .5) * 5}deg`);
    card.style.setProperty("--tilt-y", `${(.5 - y) * 5}deg`);
    card.style.setProperty("--pointer-x", `${x * 100}%`);
    card.style.setProperty("--pointer-y", `${y * 100}%`);
  });
  peopleGrid.addEventListener("pointerleave", () => {
    peopleGrid.querySelectorAll(".person-card").forEach((card) => {
      card.style.setProperty("--tilt-x", "0deg");
      card.style.setProperty("--tilt-y", "0deg");
      card.style.setProperty("--pointer-x", "50%");
      card.style.setProperty("--pointer-y", "50%");
    });
  });
}

const cardEnvelopeStyles = document.createElement("style");
cardEnvelopeStyles.textContent = `
.person-card { position: relative; isolation: isolate; overflow: hidden; background: transparent !important; border-color: var(--envelope-accent) !important; color: #302936 !important; }
.person-card.theme-cosmos { --envelope-accent: #9272b7; --envelope-wash: rgba(146, 114, 183, .24); --envelope-ink: rgba(101, 78, 126, .48); }
.person-card.theme-arcade { --envelope-accent: #4c9a89; --envelope-wash: rgba(76, 154, 137, .22); --envelope-ink: rgba(48, 113, 100, .48); }
.person-card.theme-atelier { --envelope-accent: #bf805f; --envelope-wash: rgba(191, 128, 95, .22); --envelope-ink: rgba(146, 89, 61, .48); }
.person-card .card-envelope { position: absolute; inset: 9px; z-index: 0; overflow: hidden; border: 1px solid rgba(92, 75, 82, .2); border-radius: 4px; background: linear-gradient(145deg, #fffefa 0%, #f4eee3 100%); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .72), 0 3px 12px rgba(62, 46, 56, .12); pointer-events: none; }
.person-card .card-envelope::before { content: ""; position: absolute; inset: 0; z-index: 1; background: repeating-linear-gradient(0deg, transparent 0 4px, rgba(91, 73, 78, .025) 5px); }
.person-card .envelope-flap { position: absolute; inset: 0 0 auto; z-index: 2; height: 56%; background: linear-gradient(145deg, var(--envelope-wash), rgba(255, 255, 255, .2)); clip-path: polygon(0 0, 100% 0, 50% 100%); transform-origin: 50% 0; backface-visibility: hidden; transition: transform .62s cubic-bezier(.2, .75, .25, 1); }
.person-card .envelope-folds { position: absolute; inset: 0; z-index: 3; width: 100%; height: 100%; fill: none; stroke: var(--envelope-ink); stroke-width: 1; }
.person-card .envelope-icon { position: absolute; top: 10%; right: 7%; z-index: 4; display: grid; width: 42px; height: 42px; place-items: center; border: 1px solid var(--envelope-accent); border-radius: 50%; background: rgba(255, 255, 255, .9); color: var(--envelope-accent); box-shadow: 0 2px 6px rgba(55, 42, 48, .16); transition: opacity .2s ease, transform .2s ease; }
.person-card .envelope-icon svg { width: 23px; height: 23px; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
.person-card .card-topline, .person-card .card-main, .person-card .card-bottomline { position: relative; z-index: 5; }
.person-card .card-main { max-width: 70%; }
.person-card .card-main h3 { color: #302936 !important; }
.person-card .card-main p, .person-card .card-flag, .person-card .card-bottomline { color: #625966 !important; }
.person-card .card-glint { z-index: 6; }
.person-card.is-opening .envelope-flap { transform: rotateX(180deg); }
.person-card.is-opening .envelope-icon { opacity: 0; transform: scale(.8); }
@media (prefers-reduced-motion: reduce) { .person-card .envelope-flap, .person-card .envelope-icon { transition: none !important; } }
`;
document.head.append(cardEnvelopeStyles);

let cardOpeningInProgress = false;
peopleGrid.addEventListener("click", (event) => {
  if (!(event.target instanceof Element)) return;
  const card = event.target.closest(".person-card");
  if (!card) return;
  const person = PEOPLE.find((entry) => entry.id === card.dataset.personId);
  if (!person) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (cardOpeningInProgress) return;
  cardOpeningInProgress = true;
  card.disabled = true;
  card.classList.add("is-opening");
  const delay = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 650;
  window.setTimeout(() => openGate(person), delay);
}, true);
