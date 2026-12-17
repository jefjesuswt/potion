// Ratón y teclado de la pantalla en vivo → `browser.mouse` / `browser.key`
// (browser_input.rs de GPUI): puntos en px CSS de la página y teclas por nombre DOM.
import type { HubRequest } from "../client/hub-request.ts";

export interface Point {
  x: number;
  y: number;
}
export interface MouseInput extends Point {
  type: "mousePressed" | "mouseReleased" | "mouseMoved" | "mouseWheel";
  button?: "none" | "left" | "middle" | "right";
  clickCount?: number;
  deltaX?: number;
  deltaY?: number;
  modifiers?: number;
}
type Size = { width: number; height: number };
type Keys = Pick<KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey"> & { getModifierState?: (k: "AltGraph") => boolean };

export const BUTTONS = ["left", "middle", "right"] as const;

/** Cuánto mide en pantalla un px de la página: el fotograma cabe entero, pegado arriba a la izquierda. */
export const frameScale = (view: Size, page: Size): number => Math.min(view.width / page.width, view.height / page.height) || 1;

export function pagePoint(x: number, y: number, view: Size, page: Size): Point {
  const scale = frameScale(view, page);
  const at = (v: number, max: number) => Math.round(Math.min(max, Math.max(0, v / scale)));
  return { x: at(x, page.width), y: at(y, page.height) };
}

/** Bits de CDP: Alt=1, Ctrl=2, Mayús=8. ⌘ va como Ctrl: el Chromium del hub corre en Linux. */
export function cdpModifiers(e: Omit<Keys, "key">): number {
  // AltGr escribe un carácter (@, €…), aunque Windows lo mande como Ctrl+Alt.
  if (e.getModifierState?.("AltGraph")) return 0;
  return (e.altKey ? 1 : 0) | (e.ctrlKey || e.metaKey ? 2 : 0) | (e.shiftKey ? 8 : 0);
}

const NAMED = new Set(["Enter", "Backspace", "Tab", "Escape", "Delete", "ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown", "Home", "End", "PageUp", "PageDown"]);
/** Atajos de edición que sí son de la página; los demás (recargar, pestaña nueva…) se quedan en tu navegador. */
const SHORTCUTS = new Set(["a", "c", "x", "z", "y"]);

export interface KeyInput {
  key: string;
  text?: string;
  modifiers: number;
}

/** La tecla para la página, o null si no es suya. Mayús+Tab sale de la pantalla. */
export function keyInput(e: Keys): KeyInput | null {
  const modifiers = cdpModifiers(e);
  if (e.key === "Tab" && e.shiftKey) return null;
  if (NAMED.has(e.key)) return { key: e.key, modifiers };
  if ([...e.key].length !== 1) return null;
  if (modifiers & 3) return SHORTCUTS.has(e.key.toLowerCase()) ? { key: e.key, modifiers } : null;
  return { key: e.key, text: e.key, modifiers };
}

const merges = (m: MouseInput): boolean => m.type === "mouseMoved" || m.type === "mouseWheel";

/**
 * Manda la entrada en orden. Pulsaciones y teclas salen al momento; los movimientos y la rueda, de uno en
 * uno: lo que llega mientras tanto se funde (último punto, suma de la rueda).
 */
export class PageInput {
  private moving = false;
  private pending: MouseInput | null = null;

  constructor(
    private readonly projectDir: string,
    private readonly request: HubRequest,
  ) {}

  mouse(m: MouseInput): void {
    if (!merges(m)) {
      this.flush();
      void this.send(m);
      return;
    }
    const p = this.pending;
    if (p && p.type !== m.type) this.flush();
    this.pending = p && p.type === m.type ? { ...m, deltaX: (p.deltaX ?? 0) + (m.deltaX ?? 0), deltaY: (p.deltaY ?? 0) + (m.deltaY ?? 0) } : m;
    if (!this.moving) void this.drain();
  }

  click(at: Point): void {
    for (const type of ["mousePressed", "mouseReleased"] as const) this.mouse({ type, ...at, button: "left", clickCount: 1 });
  }

  key(k: KeyInput): Promise<unknown> {
    this.flush();
    return this.request("browser.key", { projectDir: this.projectDir, ...k });
  }

  /** Escribe un texto carácter a carácter; falla si alguno no llegó. */
  type(text: string, enter = false): Promise<unknown> {
    const keys = [...text.replace(/\r\n?/g, "\n")].map((c) => (c === "\n" ? { key: "Enter", modifiers: 0 } : { key: c, text: c, modifiers: 0 }));
    if (enter) keys.push({ key: "Enter", modifiers: 0 });
    return Promise.all(keys.map((k) => this.key(k)));
  }

  private send(m: MouseInput): Promise<unknown> {
    return this.request("browser.mouse", { projectDir: this.projectDir, ...m }).catch(() => undefined);
  }

  private flush(): void {
    const p = this.pending;
    this.pending = null;
    if (p) void this.send(p);
  }

  private async drain(): Promise<void> {
    this.moving = true;
    while (this.pending) {
      const p = this.pending;
      this.pending = null;
      await this.send(p);
    }
    this.moving = false;
  }
}
