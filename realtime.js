/*
  Conexão única com o Supabase Realtime, compartilhada pela página inteira
  (chat, mural e cursores do site). Assim há um só WebSocket por aba.
*/
(function (root) {
  "use strict";
  const SUPABASE_URL = "https://pvhvqqaaoohgotvasjcy.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_Oimre__QlzQQA8WMg2yR4Q_ZealTRzH";
  const FALLBACK_LIBRARY = "https://unpkg.com/@supabase/supabase-js@2";

  let client = null;
  let pending = null;
  let libraryFailed = false;

  function loadFallbackLibrary() {
    return new Promise((resolve) => {
      const script = document.createElement("script");
      const timer = setTimeout(() => resolve(false), 8000);
      script.src = FALLBACK_LIBRARY;
      script.onload = () => { clearTimeout(timer); resolve(Boolean(root.supabase && root.supabase.createClient)); };
      script.onerror = () => { clearTimeout(timer); resolve(false); };
      document.head.appendChild(script);
    });
  }

  /** Devolve o cliente (criado uma única vez) ou null se a biblioteca não carregou. */
  function get() {
    if (client) return Promise.resolve(client);
    if (pending) return pending;
    pending = (async () => {
      if (!(root.supabase && typeof root.supabase.createClient === "function")) {
        if (libraryFailed || !await loadFallbackLibrary()) { libraryFailed = true; return null; }
      }
      client = root.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { realtime: { params: { eventsPerSecond: 40 } } });
      return client;
    })().finally(() => { pending = null; });
    return pending;
  }

  root.CartasRealtime = { get };
})(window);
