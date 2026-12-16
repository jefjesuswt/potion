// Columna derecha o hoja inferior: con la barra lateral (300) y el panel (400)
// al chat le tienen que quedar al menos 400 px.
import { useSyncExternalStore } from "react";

const QUERY = "(min-width: 1100px)";

function subscribe(onChange: () => void): () => void {
  const m = window.matchMedia(QUERY);
  m.addEventListener("change", onChange);
  return () => m.removeEventListener("change", onChange);
}

export function useWide(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => false);
}
