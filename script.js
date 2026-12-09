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

function renderPeople() {
  if (!PEOPLE.length) {
    peopleGrid.textContent = "Ainda não há cartas.";
    return;
  }

  peopleGrid.innerHTML = PEOPLE.map((person, index) => `
    <button class="person-card theme-${person.theme}" type="button" data-person-id="${escapeHtml(person.id)}" aria-label="Abrir a carta de ${escapeHtml(person.name)}">
      <span class="card-topline">
        <span class="card-number">CARTA Nº 0${index + 1}</span>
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

function openGate(person) {
  activePerson = person;
  gateView.dataset.theme = person.theme;
  gateView.dataset.personId = person.id;
  ensureMaduSceneArt(gateView);
  ensureLuisSceneArt(gateView);
  document.querySelector("#gateIndex").textContent = `CARTA 0${PEOPLE.indexOf(person) + 1} / 0${PEOPLE.length}`;
  document.querySelector("#gateSymbol").textContent = person.symbol;
  document.querySelector("#gateEyebrow").textContent = person.themeLabel;
  document.querySelector("#gateIntro").textContent = person.id === "cosmos" ? "Entre rabiscos, personagens e uma lembrança que virou piada nossa." : person.subtitle;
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
  ensureMaduSceneArt(letterView);
  ensureLuisSceneArt(letterView);
  document.querySelector("#letterIndex").textContent = `UMA CARTA SÓ SUA · ${person.name.toUpperCase()}`;
  document.querySelector("#letterTag").innerHTML = `<span>✳</span> ${escapeHtml(person.themeLabel).toUpperCase()}`;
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

// Brilho sutil que acompanha o cursor em telas com mouse; não interfere em toque.
const cursorGlow = document.querySelector(".cursor-glow");
if (window.matchMedia("(pointer: fine)").matches && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
  window.addEventListener("pointermove", (event) => {
    cursorGlow.style.left = `${event.clientX}px`;
    cursorGlow.style.top = `${event.clientY}px`;
  }, { passive: true });
} else {
  cursorGlow.remove();
}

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
