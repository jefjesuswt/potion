// xterm.js con los ajustes de Potion. Se carga aparte (import() en useXterm):
// pesa ~350 KB y solo hace falta al abrir una terminal.
import { FitAddon } from "@xterm/addon-fit";
import { Terminal, type ITheme } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { touchScroll } from "./touchScroll.ts";

/** Oscura también con el tema claro, como en Compose: los programas dan por hecho un fondo oscuro. */
const THEME: ITheme = {
  background: "#1e1e1e",
  foreground: "#edeef1",
  cursor: "#edeef1",
  cursorAccent: "#1e1e1e",
  selectionBackground: "#4b5563",
  black: "#3b3d41",
  red: "#f1635b",
  green: "#4ec26b",
  yellow: "#e5c04b",
  blue: "#5a9cf8",
  magenta: "#d07be0",
  cyan: "#3fc1cf",
  white: "#d8dbde",
  brightBlack: "#8b9097",
  brightRed: "#ff8880",
  brightGreen: "#6fd087",
  brightYellow: "#f7c15f",
  brightBlue: "#7fb7ff",
  brightMagenta: "#e6a0f2",
  brightCyan: "#79dbe6",
  brightWhite: "#ffffff",
};

const FONT = '"JetBrains Mono"';

export async function mountXterm(host: HTMLElement, readOnly: boolean): Promise<Terminal> {
  // La celda se mide al abrir: con la fuente aún sin cargar saldría con otro ancho.
  await document.fonts.load(`13px ${FONT}`).catch(() => undefined);
  const term = new Terminal({
    theme: THEME,
    fontFamily: `${FONT}, ui-monospace, monospace`,
    fontSize: readOnly ? 12 : 13,
    scrollback: 5_000,
    disableStdin: readOnly,
    cursorInactiveStyle: readOnly ? "none" : "outline",
    // La salida de un comando no lleva \r antes de cada \n; la de una shell, sí.
    convertEol: readOnly,
  });
  const fit = new FitAddon();
  term.loadAddon(fit);
  // De solo lectura no se queda ninguna tecla: Escape cierra la hoja y Tab sigue.
  if (readOnly) term.attachCustomKeyEventHandler(() => false);
  term.open(host);
  fit.fit();
  let timer: ReturnType<typeof setTimeout> | undefined;
  // El teclado del móvil cambia el alto a pasos: se ajusta cuando para.
  const sizes = new ResizeObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(() => host.clientHeight > 0 && fit.fit(), 60);
  });
  sizes.observe(host);
  const offTouch = touchScroll(host, term);
  term.loadAddon({
    activate: () => undefined,
    dispose: () => {
      clearTimeout(timer);
      sizes.disconnect();
      offTouch();
    },
  });
  return term;
}
