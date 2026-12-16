// Arriendo de los fotogramas de un navegador del hub: `browser.watch` al empezar,
// al cambiar de tamaño y cada 20 s (el hub lo corta a los 60); `browser.unwatch`
// al dejar de mirar.
import { hubRequest, type HubRequest } from "../client/hub-request.ts";
import { latestOnly } from "./latestOnly.ts";

export const WATCH_RENEW_MS = 20_000;

export interface ViewSize {
  width: number;
  height: number;
}
/** `restart`: corta antes el arriendo, para que el hub mande un fotograma aunque la página esté quieta. */
type Wanted = { size: ViewSize; restart: boolean } | null;

/** Tamaño de la vista dentro de los límites del protocolo. */
export function viewSize(width: number, height: number): ViewSize {
  const clamp = (v: number, min: number) => Math.min(4096, Math.max(min, Math.floor(v)));
  return { width: clamp(width, 200), height: clamp(height, 150) };
}

/** De uno en uno y en orden: un `unwatch` que adelantara a un `watch` a medias dejaría los fotogramas saliendo. */
export function createWatch(projectDir: string, request: HubRequest): (wanted: Wanted) => void {
  return latestOnly<Wanted>(
    async (w) => {
      if (!w || w.restart) await request("browser.unwatch", { projectDir });
      if (w) await request("browser.watch", { projectDir, ...w.size });
    },
    (pending, next) => next && { ...next, restart: next.restart || !pending || pending.restart },
  );
}

// Una cola por proyecto: la pantalla que se cierra y la que se abre no se pisan.
const watches = new Map<string, (wanted: Wanted) => void>();

/** Mira mientras `el` se ve; devuelve cómo dejar de mirar. */
export function watchScreen(projectDir: string, el: HTMLElement): () => void {
  const watch = watches.get(projectDir) ?? createWatch(projectDir, hubRequest);
  watches.set(projectDir, watch);
  let size: ViewSize | null = null;
  const observer = new ResizeObserver(() => {
    const first = size === null;
    size = viewSize(el.clientWidth, el.clientHeight);
    watch({ size, restart: first });
  });
  observer.observe(el);
  const renew = setInterval(() => size && watch({ size, restart: false }), WATCH_RENEW_MS);
  return () => {
    observer.disconnect();
    clearInterval(renew);
    watch(null);
  };
}
