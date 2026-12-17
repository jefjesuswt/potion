// Foco de un modal: al abrir entra en el panel, con Tab da la vuelta por dentro
// y al cerrar vuelve a donde estaba, sin mover el scroll. El panel pone un
// FocusGuard (Sheet.tsx) al principio y otro al final: así el navegador
// recorre por su cuenta lo de dentro, incluidos los controles de un <video>.
import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE =
  "a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), video[controls], [tabindex]:not([tabindex='-1']):not([data-focus-guard])";

export interface FocusTrap {
  panel: RefObject<HTMLDivElement | null>;
  toFirst: () => void;
  toLast: () => void;
}

export function useFocusTrap(active: boolean): FocusTrap {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!active) return;
    const before = document.activeElement;
    panel.current?.focus({ preventScroll: true });
    return () => {
      if (before instanceof HTMLElement) before.focus({ preventScroll: true });
    };
  }, [active]);
  const focusAt = (i: number) => {
    const all = panel.current?.querySelectorAll<HTMLElement>(FOCUSABLE);
    (all?.[i < 0 ? all.length + i : i] ?? panel.current)?.focus();
  };
  return { panel, toFirst: () => focusAt(0), toLast: () => focusAt(-1) };
}
