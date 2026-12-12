// Contrato del puente nativo (docs/web-migration.md §1.4). La web detecta
// window.potionBridge?.caps; sin puente (navegador dev) las acciones nativas
// muestran su aviso en vez de ejecutarse.
export type BridgeCap = "dictate" | "notify" | "pick_files" | "presence" | "links" | "store";

export type NotificationRow = "blocked" | "unpaired" | "outdated" | "off" | "hub_down" | "battery" | "on" | "desktop";

export interface NotificationStatus {
  row: NotificationRow;
}

export interface PotionBridge {
  caps: BridgeCap[];
  /** Legacy de un tiro (Tauri); Android usa dictate_start/dictate_stop. */
  dictate?(params: { lang?: string }): Promise<{ text: string; source: "voice" }>;
  dictate_start?(params: { lang?: string }): Promise<void>;
  dictate_stop?(): Promise<{ text: string; source: "voice" }>;
  notify(payload: unknown): Promise<void>;
  pick_files(params: {
    sessionId?: string;
    draftId?: string;
    existingCount?: number;
    existingBytes?: number;
  }): Promise<{
    ids: string[];
    files?: Array<{ id: string; name: string; size: number; mime: string; kind: string }>;
  }>;
  set_presence(foreground: boolean): Promise<void>;
  open_link(url: `potion://${string}`): Promise<void>;
  /** Abre los ajustes de la app (permiso de micrófono, etc.); opcional en navegador. */
  open_app_settings?(): Promise<void>;
  get_token(): Promise<string | null>;
  set_token(token: string): Promise<void>;
  /** Opcional: los puentes viejos no lo tienen (el stub sí). Con fallback a localStorage. */
  clear_token?(): Promise<void>;
  /** Ajustes de notificaciones del contenedor (0052 A1–A7); ausente en navegador/Tauri. */
  notifications_status?(): Promise<NotificationStatus>;
  notifications_enable?(): Promise<void>;
  notifications_disable?(): Promise<void>;
  notifications_test?(): Promise<void>;
  notifications_retry?(): Promise<void>;
  notifications_open_settings?(): Promise<void>;
  notifications_allow_background?(): Promise<void>;
}

declare global {
  interface Window {
    potionBridge?: PotionBridge;
    /** La llama el contenedor nativo al volver a primer plano (Web 1.5). */
    __potionReconnect?: () => void;
  }
}

export const UNAVAILABLE: Record<string, string> = {
  dictate: "voice_unavailable",
  pick_files: "attach_unsupported",
  notify: "Desktop notifications are not available yet",
};
