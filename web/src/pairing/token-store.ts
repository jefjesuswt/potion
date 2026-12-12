// Token de emparejar (emparejar.md): persistencia y validación en un solo
// sitio. El token SOLO se guarda si el hub lo acepta: primero `validateToken`
// (hello contra el hub sin tocar lo guardado) y luego `saveToken`. El
// fallback a localStorage vive aquí, no copiado en App/main.
import { bridge } from "../bridge/stub.ts";
import type { PotionBridge } from "../bridge/types.ts";

const KEY = "potion_token";

/** Tauri/WebView shells have IPC and must never fall back to localStorage: the
 *  per-hub token lives in the native store, and a stale localStorage value would
 *  make switching `--potion-home` reuse another hub's token. Browsers keep using it. */
function nativeShell(): boolean {
  return typeof window !== "undefined" && "__TAURI__" in window;
}

/** Local hub: native store. Remote hub: no IPC capability, so the page's
 *  localStorage is the only persistence available (and caps omits `store`). */
function nativeStore(): boolean {
  return !!window.potionBridge?.caps.includes("store");
}

const BRIDGE_WAIT_MS = 4_000;

/** The init script may not survive a navigation; the shell re-injects on page load.
 *  Wait a moment for it instead of dropping to pair on the first reload. */
function waitForBridge(): Promise<PotionBridge | undefined> {
  if (window.potionBridge) return Promise.resolve(window.potionBridge);
  if (!nativeShell()) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    const deadline = Date.now() + BRIDGE_WAIT_MS;
    const tick = (): void => {
      if (window.potionBridge) return resolve(window.potionBridge);
      if (Date.now() >= deadline) return resolve(undefined);
      setTimeout(tick, 25);
    };
    tick();
  });
}

function tauriInvoke<T>(cmd: string, args?: unknown): Promise<T> | null {
  const core = (window as any).__TAURI__?.core;
  return core?.invoke ? core.invoke(cmd, args) : null;
}

type DirectInvoke = (cmd: string, args?: unknown) => Promise<unknown>;

function directInvoke(): DirectInvoke | undefined {
  return (window as unknown as { __TAURI__?: { core?: { invoke?: DirectInvoke } } }).__TAURI__?.core?.invoke;
}

function browserToken(): string | null {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export async function loadToken(): Promise<string | null> {
  const native = await waitForBridge();
  if (native) {
    try {
      const t = await native.get_token();
      if (t) return t;
    } catch {
      /* cae al fallback del contenedor */
    }
    if (nativeShell() && nativeStore()) {
      // El init script puede no sobrevivir a la navegación: pregunta directamente.
      const direct = tauriInvoke<{ token?: string } | string | null>("get_token");
      if (direct) {
        try {
          const t = await direct;
          return typeof t === "string" ? t : (t?.token ?? null);
        } catch {
          return null;
        }
      }
      return null;
    }
  } else if (nativeShell()) {
    const direct = tauriInvoke<string | null>("get_token");
    if (direct) {
      try {
        return await direct;
      } catch {
        return null;
      }
    }
    return null;
  }
  return browserToken();
}

export async function saveToken(token: string): Promise<void> {
  if (nativeShell()) {
    if (!window.potionBridge) {
      const direct = tauriInvoke<null>("set_token", { token });
      if (direct) {
        try {
          await direct;
        } catch {
          /* el store nativo es el único destino de un hub local */
        }
      }
      return;
    }
    if (nativeStore()) {
      try {
        await window.potionBridge.set_token(token);
      } catch {
        /* el store nativo es el único destino de un hub local */
      }
    } else {
      window.localStorage.setItem(KEY, token); // remoto sin IPC
    }
    return;
  }
  try {
    await bridge().set_token(token);
  } catch {
    window.localStorage.setItem(KEY, token);
  }
}

export async function clearToken(): Promise<void> {
  if (nativeShell()) {
    if (nativeStore()) {
      if (window.potionBridge?.clear_token) {
        try {
          await window.potionBridge.clear_token();
        } catch {
          /* store nativo */
        }
      } else {
        const direct = tauriInvoke<null>("clear_token");
        if (direct) {
          try {
            await direct;
          } catch {
            /* store nativo */
          }
        }
      }
    } else {
      window.localStorage.removeItem(KEY);
    }
    return;
  }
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

/** Un PIN son 6 dígitos (se ignoran espacios, como el servidor). */
export function isPinLike(secret: string): boolean {
  const digits = secret.replace(/\s+/g, "");
  return digits.length === 6 && /^\d{6}$/.test(digits);
}

/**
 * Cambia un PIN de 6 dígitos por el token del hub (POST /pair al mismo origen,
 * hub/src/pairing/pairing-pin.ts). El token resultante pasa por el mismo flujo
 * de validar-antes-de-guardar; los errores del hub se muestran tal cual.
 */
export async function exchangePin(
  pin: string,
  opts: { fetchFn?: typeof fetch; base?: string } = {},
): Promise<{ token: string }> {
  const run = opts.fetchFn ?? fetch;
  let res: Response;
  try {
    res = await run(`${opts.base ?? ""}/pair`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ pin: pin.trim() }),
    });
  } catch {
    throw new Error("Can't reach the hub: connection refused");
  }
  let body: { token?: unknown; error?: unknown } = {};
  try {
    body = (await res.json()) as typeof body;
  } catch {
    /* cuerpo no JSON: cae al error genérico */
  }
  if (res.ok && typeof body?.token === "string" && body.token) return { token: body.token };
  if (typeof body?.error === "string" && body.error) throw new Error(body.error);
  throw new Error(`Pairing failed (HTTP ${res.status})`);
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
            ? "Token rejected"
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
