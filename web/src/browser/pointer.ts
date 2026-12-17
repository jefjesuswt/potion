// Gestos sobre la pantalla en vivo (LiveScreen.kt): con el dedo, tocar es un clic
// y arrastrar, scroll; con ratón se manda todo tal cual.
import { BUTTONS, cdpModifiers, frameScale, pagePoint, type PageInput, type Point } from "./pageInput.ts";

type Size = { width: number; height: number };
/** Lo que tiembla un dedo sin querer arrastrar. */
const TOUCH_SLOP = 8;
const MULTI_CLICK_MS = 400;
const LINE_PX = 16;

/** `page`: tamaño de la página del último fotograma; null mientras no haya o no se pueda tocar. */
export function attachPointer(el: HTMLElement, input: PageInput, page: () => Size | null): () => void {
  let finger: { id: number; start: Point; last: Point; dragging: boolean } | null = null;
  let click = { at: 0, x: 0, y: 0, count: 0 };

  const local = (e: MouseEvent): Point => {
    const box = el.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };
  const toPage = (p: Point, size: Size): Point => pagePoint(p.x, p.y, { width: el.clientWidth, height: el.clientHeight }, size);

  const down = (e: PointerEvent) => {
    const size = page();
    if (!size) return;
    const at = local(e);
    if (e.pointerType === "touch") {
      if (!finger) finger = { id: e.pointerId, start: at, last: at, dragging: false };
      return;
    }
    const button = BUTTONS[e.button];
    if (!button) return;
    el.setPointerCapture(e.pointerId);
    const again = e.timeStamp - click.at < MULTI_CLICK_MS && Math.hypot(at.x - click.x, at.y - click.y) < 5;
    click = { at: e.timeStamp, ...at, count: again ? (click.count % 3) + 1 : 1 };
    input.mouse({ type: "mousePressed", ...toPage(at, size), button, clickCount: click.count, modifiers: cdpModifiers(e) });
  };
  const move = (e: PointerEvent) => {
    const size = page();
    if (!size) return;
    const at = local(e);
    if (e.pointerType !== "touch") {
      const button = e.buttons & 1 ? "left" : e.buttons & 4 ? "middle" : e.buttons & 2 ? "right" : "none";
      return input.mouse({ type: "mouseMoved", ...toPage(at, size), button, modifiers: cdpModifiers(e) });
    }
    if (finger?.id !== e.pointerId) return;
    finger.dragging ||= Math.hypot(at.x - finger.start.x, at.y - finger.start.y) > TOUCH_SLOP;
    if (!finger.dragging) return;
    const scale = frameScale({ width: el.clientWidth, height: el.clientHeight }, size);
    input.mouse({ type: "mouseWheel", ...toPage(at, size), deltaX: (finger.last.x - at.x) / scale, deltaY: (finger.last.y - at.y) / scale });
    finger.last = at;
  };
  const up = (e: PointerEvent) => {
    const size = page();
    if (e.pointerType === "touch") {
      if (finger?.id !== e.pointerId) return;
      if (size && !finger.dragging) input.click(toPage(finger.start, size));
      finger = null;
      return;
    }
    const button = BUTTONS[e.button];
    if (size && button) input.mouse({ type: "mouseReleased", ...toPage(local(e), size), button, clickCount: click.count, modifiers: cdpModifiers(e) });
  };
  const cancel = () => void (finger = null);
  const wheel = (e: WheelEvent) => {
    const size = page();
    if (e.ctrlKey || !size) return; // Ctrl+rueda es el zoom de tu navegador.
    e.preventDefault();
    const unit = e.deltaMode === WheelEvent.DOM_DELTA_PAGE ? size.height : e.deltaMode === WheelEvent.DOM_DELTA_LINE ? LINE_PX : 1;
    input.mouse({ type: "mouseWheel", ...toPage(local(e), size), deltaX: e.deltaX * unit, deltaY: e.deltaY * unit, modifiers: cdpModifiers(e) });
  };
  const menu = (e: Event) => e.preventDefault(); // El menú sería el de la imagen, no el de la página.

  el.addEventListener("pointerdown", down);
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", cancel);
  el.addEventListener("wheel", wheel, { passive: false });
  el.addEventListener("contextmenu", menu);
  return () => {
    el.removeEventListener("pointerdown", down);
    el.removeEventListener("pointermove", move);
    el.removeEventListener("pointerup", up);
    el.removeEventListener("pointercancel", cancel);
    el.removeEventListener("wheel", wheel);
    el.removeEventListener("contextmenu", menu);
  };
}
