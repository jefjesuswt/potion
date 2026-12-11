// Contrato del puente nativo (docs/web-migration.md §1.4). La web detecta
// window.potionBridge?.caps; sin puente (navegador dev) las acciones nativas
// muestran su aviso en vez de ejecutarse.
export type BridgeCap = "dictate" | "notify" | "pick_files" | "presence" | "links" | "store";

export interface PotionBridge {
  caps: BridgeCap[];
  dictate(params: { lang?: string }): Promise<{ text: string; source: "voice" }>;
  notify(payload: unknown): Promise<void>;
  pick_files(params: { sessionId?: string; draftId?: string }): Promise<{ ids: string[] }>;
  set_presence(foreground: boolean): Promise<void>;
  open_link(url: `potion://${string}`): Promise<void>;
  get_token(): Promise<string | null>;
  set_token(token: string): Promise<void>;
  /** Opcional: los puentes viejos no lo tienen (el stub sí). Con fallback a localStorage. */
  clear_token?(): Promise<void>;
}

declare global {
  interface Window {
    potionBridge?: PotionBridge;
  }
}

export const UNAVAILABLE: Record<string, string> = {
  dictate: "voice_unavailable",
  pick_files: "attach_unsupported",
  notify: "Desktop notifications are not available yet",
};
