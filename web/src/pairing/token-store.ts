// Token de emparejar (emparejar.md): persistencia y validación en un solo
// sitio. El token SOLO se guarda si el hub lo acepta: primero `validateToken`
// (hello contra el hub sin tocar lo guardado) y luego `saveToken`. El
// fallback a localStorage vive aquí, no copiado en App/main.
import { bridge } from "../bridge/stub.ts";

const KEY = "potion_token";

export async function loadToken(): Promise<string | null> {
  try {
    const t = await bridge().get_token();
    if (t) return t;
  } catch {
    /* puente roto: tira de localStorage */
  }
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export async function saveToken(token: string): Promise<void> {
  try {
    await bridge().set_token(token);
  } catch {
    window.localStorage.setItem(KEY, token);
  }
}

export async function clearToken(): Promise<void> {
  const b = bridge();
  if (b.clear_token) {
    try {
      await b.clear_token();
      return;
    } catch {
      /* cae al removeItem */
    }
  }
  window.localStorage.removeItem(KEY);
}

/** Error del ?token= de arranque para la primera pantalla (main lo deja, App lo toma). */
let bootError: string | null = null;
export function setBootPairError(e: string | null): void {
  bootError = e;
}
export function takeBootPairError(): string | null {
  const e = bootError;
  bootError = null;
  return e;
}

export interface ValidateSocket {
  send(data: string): void;
  close(): void;
  onopen: ((e?: unknown) => void) | null;
  onmessage: ((e: { data: string }) => void) | null;
  onclose: ((e?: unknown) => void) | null;
  onerror: ((e?: unknown) => void) | null;
}

/** Valida el token con un hello efímero: no toca el token guardado ni el cliente real. */
export function validateToken(
  url: string,
  token: string,
  opts: { timeoutMs?: number; createSocket?: (url: string) => ValidateSocket } = {},
): Promise<void> {
  const { timeoutMs = 10_000, createSocket = (u) => new WebSocket(u) as unknown as ValidateSocket } = opts;
  return new Promise<void>((ok, fail) => {
    let ws: ValidateSocket;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let done = false;
    const finish = (fn: () => void): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      fn();
    };
    const failWith = (e: unknown): void =>
      finish(() => fail(e instanceof Error ? e : new Error(String(e))));
    try {
      ws = createSocket(url);
    } catch (e) {
      failWith(e);
      return;
    }
    timer = setTimeout(() => {
      try {
        ws.close();
      } catch {
        /* ya está cerrado */
      }
      failWith(new Error("Can't reach the hub: hello timeout"));
    }, timeoutMs);
    const shut = (): void => {
      try {
        ws.close();
      } catch {
        /* da igual */
      }
    };
    ws.onopen = () => {
      ws.send(JSON.stringify({ type: "hello", id: `pair-${Date.now().toString(36)}`, payload: { token } }));
    };
    ws.onmessage = (e) => {
      let m: any;
      try {
        m = JSON.parse(e.data);
      } catch {
        return;
      }
      if (m.type === "welcome") finish(() => (shut(), ok()));
      else if (m.type === "error") {
        const msg =
          m.payload?.code === "unauthorized"
            ? "Token rejected (unauthorized)"
            : String(m.payload?.message ?? m.payload?.code ?? "rejected");
        finish(() => (shut(), fail(new Error(msg))));
      }
    };
    ws.onerror = () => {
      /* el onclose que sigue trae el motivo */
    };
    ws.onclose = () => finish(() => fail(new Error("Can't reach the hub: connection closed")));
  });
}
