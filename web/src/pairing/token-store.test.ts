// token-store (emparejar.md): persistencia única y validar-antes-de-guardar.
// Sin DOM en bun:test: se finge window.localStorage y el socket de validación.
import { afterEach, describe, expect, test } from "bun:test";
import {
  clearToken,
  exchangePin,
  isPinLike,
  loadToken,
  saveToken,
  setBootPairError,
  takeBootPairError,
  validateToken,
  type ValidateSocket,
} from "./token-store.ts";

function fakeWindow(): void {
  const store = new Map<string, string>();
  (globalThis as any).window = {
    localStorage: {
      getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
      setItem: (k: string, v: string) => void store.set(k, String(v)),
      removeItem: (k: string) => void store.delete(k),
    },
    potionBridge: undefined,
  };
}

afterEach(() => {
  delete (globalThis as any).window;
});

/** Socket falso que responde según el guion al primer send (y abre solo). */
function scripted(next: Array<"welcome" | "unauthorized" | "close">): (url: string) => ValidateSocket {
  return () => {
    const s: ValidateSocket = {
      send(_data: string): void {
        const r = next.shift();
        queueMicrotask(() => {
          if (r === "welcome") s.onmessage?.({ data: JSON.stringify({ type: "welcome", payload: {} }) });
          else if (r === "unauthorized")
            s.onmessage?.({
              data: JSON.stringify({ type: "error", payload: { code: "unauthorized", message: "Invalid token." } }),
            });
          else s.onclose?.({});
        });
      },
      close(): void {},
      onopen: null,
      onmessage: null,
      onclose: null,
      onerror: null,
    };
    queueMicrotask(() => s.onopen?.());
    return s;
  };
}

describe("token-store", () => {
  test("save, load and delete with the single backup", async () => {
    fakeWindow();
    expect(await loadToken()).toBe(null);
    await saveToken("abc");
    expect(await loadToken()).toBe("abc");
    await clearToken();
    expect(await loadToken()).toBe(null);
  });

  test("a bad token does not overwrite the good one: validate before saving", async () => {
    fakeWindow();
    // Flujo de App.pair: validar (hello efímero) y solo luego guardar.
    const pairFlow = (t: string, factory: (url: string) => ValidateSocket) =>
      validateToken("ws://x/ws", t, { createSocket: factory }).then(() => saveToken(t));
    await pairFlow("bueno", scripted(["welcome"]));
    await expect(pairFlow("malo", scripted(["unauthorized"]))).rejects.toThrow("Token rejected (unauthorized)");
    expect(await loadToken()).toBe("bueno");
  });

  test("validar: welcome pasa, cierre y error de red fallan", async () => {
    await validateToken("ws://x/ws", "t", { createSocket: scripted(["welcome"]) });
    await expect(validateToken("ws://x/ws", "t", { createSocket: scripted(["close"]) })).rejects.toThrow(
      "connection closed",
    );
    await expect(
      validateToken("ws://x/ws", "t", {
        createSocket: () => {
          throw new Error("sin red");
        },
      }),
    ).rejects.toThrow("sin red");
  });

  test("el error de arranque se consume una vez", () => {
    setBootPairError("Token rejected (unauthorized)");
    expect(takeBootPairError()).toBe("Token rejected (unauthorized)");
    expect(takeBootPairError()).toBe(null);
  });

  test("isPinLike: 6 digits with or without spaces", () => {
    expect(isPinLike("482915")).toBe(true);
    expect(isPinLike(" 482 915 ")).toBe(true);
    expect(isPinLike("token-malo-e2e")).toBe(false);
    expect(isPinLike("12345")).toBe(false);
    expect(isPinLike("1234567")).toBe(false);
    expect(isPinLike("12345a")).toBe(false);
    expect(isPinLike("")).toBe(false);
  });

  test("exchangePin: cambia el PIN por el token (POST /pair)", async () => {
    const calls: Array<{ url: string; body: unknown }> = [];
    const fetchFn = (async (url: string, init: { body: string }) => {
      calls.push({ url, body: JSON.parse(init.body) });
      return new Response(JSON.stringify({ token: "tok-largo" }), { status: 200 });
    }) as unknown as typeof fetch;
    const r = await exchangePin("482915", { fetchFn });
    expect(r.token).toBe("tok-largo");
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("/pair");
    expect(calls[0]!.body).toEqual({ pin: "482915" });
  });

  test("exchangePin: errores del hub tal cual (401, 429) y sin red", async () => {
    const bad = (async () =>
      new Response(JSON.stringify({ error: "Invalid or expired PIN." }), { status: 401 })) as unknown as typeof fetch;
    await expect(exchangePin("000000", { fetchFn: bad })).rejects.toThrow("Invalid or expired PIN.");
    const locked = (async () =>
      new Response(JSON.stringify({ error: "Too many attempts. Generate a new PIN." }), {
        status: 429,
      })) as unknown as typeof fetch;
    await expect(exchangePin("000000", { fetchFn: locked })).rejects.toThrow("Too many attempts");
    const down = ((_url: string, _init: unknown) => {
      throw new Error("fetch failed");
    }) as unknown as typeof fetch;
    await expect(exchangePin("482915", { fetchFn: down })).rejects.toThrow("Can't reach the hub");
  });
});
