const form = document.querySelector("#loginForm");
const password = document.querySelector("#editorPassword");
const status = document.querySelector("#loginStatus");

async function checkSession() {
  try {
    const response = await fetch("/api/editor-session", { headers: { Accept: "application/json" } });
    const result = await response.json();
    if (!result.configured) {
      status.textContent = "A área privada ainda precisa ser configurada.";
      return;
    }
    if (result.authenticated) location.replace("/?editor=1");
  } catch {
    status.textContent = "Não foi possível conferir o acesso agora.";
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  status.textContent = "Conferindo…";
  try {
    const response = await fetch("/api/editor-session", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ password: password.value })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Não foi possível entrar.");
    location.assign("/?editor=1");
  } catch (error) {
    status.textContent = error.message;
    password.select();
  }
});

checkSession();