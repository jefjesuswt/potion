// Stub web (navegador dev): sin capacidades nativas. El token vive en
// localStorage; el resto devuelve su aviso (bridge/types.ts UNAVAILABLE).
import type { PotionBridge } from "./types.ts";
import { UNAVAILABLE } from "./types.ts";

const KEY = "potion_token";

export const webStub: PotionBridge = {
  caps: [],
  async dictate(): Promise<{ text: string; source: "voice" }> {
    throw new Error(UNAVAILABLE.dictate);
  },
  async notify(): Promise<void> {
    throw new Error(UNAVAILABLE.notify);
  },
  async pick_files(): Promise<{ ids: string[] }> {
    throw new Error(UNAVAILABLE.pick_files);
  },
  async set_presence(): Promise<void> {
    /* sin foco que reportar en dev */
  },
  async set_theme(): Promise<void> {
    /* las barras del sistema no son cosa del navegador */
  },
  async open_link(url: string): Promise<void> {
    window.location.hash = `#${url.replace(/^potion:\/\//, "")}`;
  },
  async get_token(): Promise<string | null> {
    return window.localStorage.getItem(KEY);
  },
  async set_token(token: string): Promise<void> {
    window.localStorage.setItem(KEY, token);
  },
  async clear_token(): Promise<void> {
    window.localStorage.removeItem(KEY);
  },
};

export function bridge(): PotionBridge {
  // En SSR/pruebas sin DOM no hay `window`: el stub es la respuesta honesta.
  if (typeof window === "undefined") return webStub;
  return window.potionBridge ?? webStub;
}
