// El teclado del móvil tapa la parte de abajo de la página sin cambiar su alto
// (Chrome e iOS): se deja en `--potion-keyboard` para que el panel (hoja o columna) quede encima.
import { useEffect } from "react";

export function useKeyboardInset(): void {
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const root = document.documentElement.style;
    const update = () => {
      // Con zoom la vista también encoge, pero no por el teclado.
      const hidden = view.scale > 1.01 ? 0 : Math.max(0, Math.round(window.innerHeight - view.height - view.offsetTop));
      root.setProperty("--potion-keyboard", `${hidden}px`);
    };
    update();
    view.addEventListener("resize", update);
    view.addEventListener("scroll", update);
    return () => {
      view.removeEventListener("resize", update);
      view.removeEventListener("scroll", update);
      root.removeProperty("--potion-keyboard");
    };
  }, []);
}
