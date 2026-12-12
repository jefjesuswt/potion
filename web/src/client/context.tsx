// HubClient compartido por las pantallas (lo crea main.tsx en el arranque).
import { createContext, useContext } from "react";
import type { HubClient } from "./hub.ts";

export const HubContext = createContext<HubClient | null>(null);

export function useHub(): HubClient {
  const c = useContext(HubContext);
  if (!c) throw new Error("missing HubClient: screen mounted outside the App");
  return c;
}
