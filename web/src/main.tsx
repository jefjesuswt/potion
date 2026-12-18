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
import { applyReduceMotion, reduceMotion } from "./settings/appearance.ts";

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
  void bridge().set_theme?.(tokens.isDark).catch(() => undefined);
  applyReduceMotion(reduceMotion());

  const client = new HubClient({
    url,
    token,
    // Android se declara como tal para el origen del turno (0051 §2); el
    // WebView expone el puente y el UA lo distingue de Tauri/navegador.
    client: window.potionBridge && /Android/i.test(navigator.userAgent) ? "android" : "desktop",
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
  // Foco de la ventana → presence (plan §1.3). El puente nativo lo recibe también.
  // En la WebView el `blur` puede no llegar al mandar la app a segundo plano:
  // `visibilitychange` cubre ese caso y evita que el hub calle los push.
  // Al volver, la conexión que ve el usuario (la de la web) corta el backoff.
  const resume = (): void => {
    if (client.current.kind === "disconnected" || client.current.kind === "connecting") client.retryNow();
    reportPresence(true);
  };
  window.__potionReconnect = resume;
  window.addEventListener("focus", resume);
  window.addEventListener("blur", () => reportPresence(false));
  document.addEventListener("visibilitychange", () => (document.hidden ? reportPresence(false) : resume()));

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
