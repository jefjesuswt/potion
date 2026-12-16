// xterm.js 6 no se desplaza con el dedo: aquí el arrastre mueve el historial
// línea a línea y, en pantalla alternativa (vim, less, htop), manda una rueda por
// línea, que xterm convierte en flechas o en ratón según lo que pida el programa.
// (Fuera de ella una rueda sintética no vale: xterm lee `wheelDeltaY`, que en
// Chromium llega con el signo contrario al de una rueda real.)
import type { Terminal } from "@xterm/xterm";

export function touchScroll(host: HTMLElement, term: Terminal): () => void {
  let y: number | null = null;
  const start = (e: TouchEvent) => void (y = e.touches.length === 1 ? e.touches[0]!.clientY : null);
  const move = (e: TouchEvent) => {
    const t = e.touches[0];
    const screen = host.querySelector(".xterm-screen");
    if (y === null || !t || !screen) return;
    const cell = screen.clientHeight / term.rows || 1;
    const lines = Math.trunc((y - t.clientY) / cell);
    if (lines === 0) return;
    // Lo que no llega a una línea se queda para el siguiente movimiento.
    y -= lines * cell;
    if (term.buffer.active.type === "normal") return term.scrollLines(lines);
    const wheel = { deltaY: Math.sign(lines), deltaMode: WheelEvent.DOM_DELTA_LINE, clientX: t.clientX, clientY: t.clientY, bubbles: true, cancelable: true };
    for (let i = 0; i < Math.abs(lines); i++) screen.dispatchEvent(new WheelEvent("wheel", wheel));
  };
  host.addEventListener("touchstart", start, { passive: true });
  host.addEventListener("touchmove", move, { passive: true });
  return () => {
    host.removeEventListener("touchstart", start);
    host.removeEventListener("touchmove", move);
  };
}
