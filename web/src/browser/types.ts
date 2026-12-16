// Navegador compartido (hub/src/protocol/browser.ts).
export interface BrowserTab {
  targetId: string;
  url: string;
  title: string;
}

export interface BrowserState {
  projectDir: string;
  running: boolean;
  tabs: BrowserTab[];
  activeTargetId: string | null;
  error: string | null;
}

/** Un fotograma JPEG en base64; `width`/`height` en px CSS de la página. */
export interface BrowserFrame {
  projectDir: string;
  targetId: string;
  data: string;
  width: number;
  height: number;
}

export const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));
