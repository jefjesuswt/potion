import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { App } from "./shell/App.tsx";
import { HubClient } from "./client/hub.ts";
import { HubContext } from "./client/context.tsx";
import "./style.css";
import { useBoard } from "./state/board.ts";
import { useConnection } from "./state/connection.ts";
import { setHubRequest } from "./client/hub-request.ts";
import { extractQueryToken, withoutTokenParam } from "./pairing/query-token.ts";
import { loadToken, saveToken, setBootPairError, validateToken } from "./pairing/token-store.ts";
import { applyTheme, resolveTheme } from "./theme/tokens.ts";
import { bridge } from "./bridge/stub.ts";

function wsDefault(): string {
  const proto = window.location.protocol === "https:" ? "wss" : "ws";
  // Sirviendo la web desde el hub: mismo origen, /ws (plan §1.2).
  if (window.location.protocol.startsWith("http")) return `${proto}://${window.location.host}/ws`;
  return "ws://127.0.0.1:7317/ws";
}

async function boot(): Promise<void> {
  const q = new URLSearchParams(window.location.search);
  const url = q.get("ws") ?? window.localStorage.getItem("potion_ws") ?? wsDefault();
  // ?token=: solo se guarda si el hub lo acepta; siempre se limpia de la URL
  // para que no quede en el historial ni en las capturas. `explicit=1` es del
  // shell Tauri: ese token es de sesión (no se guarda) y sí puede pisar la sesión
  // para enseñar `unauthorized`; un ?token= malo de un navegador no pisa lo guardado.
  const queryToken = extractQueryToken(window.location.search);
  const explicit = q.get("explicit") === "1";
  // El bootstrap de Tauri manda persist=0: su token de arranque (home/explicit/guardado)
  // no se vuelve a guardar; solo se persiste lo que empareja el usuario.
  const persist = q.get("persist") !== "0";
  let queryOk = false;
  if (queryToken) {
    try {
      await validateToken(url, queryToken);
      queryOk = true;
      if (!explicit && persist) await saveToken(queryToken);
    } catch (e) {
      setBootPairError(e instanceof Error ? e.message : "Token rejected");
    }
    const clean = `${window.location.pathname}${withoutTokenParam(window.location.search)}${window.location.hash}`;
    window.history.replaceState(null, "", clean);
  }
  const token =
    (explicit || queryOk) && queryToken ? queryToken : await loadToken();
  // ?theme=light|dark fuerza el tema (capturas de la pasada visual).
  const forced = q.get("theme");
  const { tokens } = resolveTheme(
    forced === "light" || forced === "dark" ? forced : window.localStorage.getItem("potion_theme"),
    window.matchMedia("(prefers-color-scheme: dark)").matches,
  );
  applyTheme(document.documentElement, tokens);

  const client = new HubClient({
    url,
    token,
    client: "desktop",
    onStatus: (s) => {
      useConnection.getState().set(s);
      // Al conectar, el hub necesita saber si la ventana está delante (0052 §9).
      if (s.kind === "connected") reportPresence(document.hasFocus());
    },
    onEvent: (type, payload) => useBoard.getState().applyEvent(type, payload),
  });
  // Foco de la ventana → presence (plan §1.3). El puente nativo lo recibe también:
  // Tauri refleja el foco de su ventana aunque el webview no reciba un evento DOM.
  const reportPresence = (foreground: boolean): void => {
    client.presence(foreground);
    void bridge().set_presence(foreground).catch(() => undefined);
  };
  client.connect();
  setHubRequest(<T = unknown>(type: string, payload: unknown = {}) =>
    client.request<T>(type as never, payload),
  );
  // `?caps=` fija las capabilities a mano (tests del stub de voz/adjuntos).
  if (q.get("caps") !== null) client.setCapabilities(q.get("caps") ? q.get("caps")!.split(",") : []);
  window.addEventListener("focus", () => reportPresence(true));
  window.addEventListener("blur", () => reportPresence(false));

  createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      <HubContext.Provider value={client}>
        <BrowserRouter>
          <App onRetry={() => client.retryNow()} />
        </BrowserRouter>
      </HubContext.Provider>
    </React.StrictMode>,
  );
}

void boot();
