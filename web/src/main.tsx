import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { App } from "./shell/App.tsx";
import { HubClient } from "./client/hub.ts";
import { HubContext } from "./client/context.tsx";
import "./style.css";
import { useBoard } from "./state/board.ts";
import { useConnection } from "./state/connection.ts";
import { bridge } from "./bridge/stub.ts";
import { setHubRequest } from "./client/hub-request.ts";
import { extractQueryToken, withoutTokenParam } from "./pairing/query-token.ts";
import { applyTheme, resolveTheme } from "./theme/tokens.ts";

function wsDefault(): string {
  const proto = window.location.protocol === "https:" ? "wss" : "ws";
  // Sirviendo la web desde el hub: mismo origen, /ws (plan §1.2).
  if (window.location.protocol.startsWith("http")) return `${proto}://${window.location.host}/ws`;
  return "ws://127.0.0.1:7317/ws";
}

async function boot(): Promise<void> {
  const q = new URLSearchParams(window.location.search);
  const b = bridge();
  // ?token=: se guarda y se limpia de la URL (emparejar.md estado 5) para
  // que no quede en el historial ni en las capturas.
  const queryToken = extractQueryToken(window.location.search);
  if (queryToken) {
    await b.set_token(queryToken).catch(() => window.localStorage.setItem("potion_token", queryToken));
    const clean = `${window.location.pathname}${withoutTokenParam(window.location.search)}${window.location.hash}`;
    window.history.replaceState(null, "", clean);
  }
  const token =
    queryToken ?? (await b.get_token().catch(() => null)) ?? window.localStorage.getItem("potion_token");
  const url = q.get("ws") ?? window.localStorage.getItem("potion_ws") ?? wsDefault();
  const { tokens } = resolveTheme(
    window.localStorage.getItem("potion_theme"),
    window.matchMedia("(prefers-color-scheme: dark)").matches,
  );
  applyTheme(document.documentElement, tokens);

  const client = new HubClient({
    url,
    token,
    client: "desktop",
    onStatus: (s) => useConnection.getState().set(s),
    onEvent: (type, payload) => useBoard.getState().applyEvent(type, payload),
  });
  client.connect();
  setHubRequest(<T = unknown>(type: string, payload: unknown = {}) =>
    client.request<T>(type as never, payload),
  );
  // Foco de la ventana → presence (plan §1.3; en dev el stub lo ignora).
  window.addEventListener("focus", () => client.presence(true));
  window.addEventListener("blur", () => client.presence(false));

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
