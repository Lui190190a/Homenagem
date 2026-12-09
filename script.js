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
      ${person.id === "cosmos" ? `<span class="madu-card-art" aria-hidden="true"><span class="madu-art-pencil">✎</span><span class="madu-art-cloud">nuvem<span>´</span></span><span class="madu-art-spark">✦</span></span>` : ""}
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

function openGate(person) {
  activePerson = person;
  gateView.dataset.theme = person.theme;
  gateView.dataset.personId = person.id;
  document.querySelector("#gateIndex").textContent = `CARTA 0${PEOPLE.indexOf(person) + 1} / 0${PEOPLE.length}`;
  document.querySelector("#gateSymbol").textContent = person.symbol;
  document.querySelector("#gateEyebrow").textContent = person.themeLabel;
  document.querySelector("#gateIntro").textContent = person.subtitle;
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
