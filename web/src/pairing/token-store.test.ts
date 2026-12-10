// token-store (emparejar.md): persistencia única y validar-antes-de-guardar.
// Sin DOM en bun:test: se finge window.localStorage y el socket de validación.
import { afterEach, describe, expect, test } from "bun:test";
import {
  clearToken,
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
  test("guardar, cargar y borrar con el respaldo único", async () => {
    fakeWindow();
    expect(await loadToken()).toBe(null);
    await saveToken("abc");
    expect(await loadToken()).toBe("abc");
    await clearToken();
    expect(await loadToken()).toBe(null);
  });

  test("un token malo no pisa el bueno: validar antes de guardar", async () => {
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
});
