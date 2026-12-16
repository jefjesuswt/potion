// Hilos de agentes lanzados desde un chat (panel-agente.md estado W5): una fila
// por agente con su hilo más reciente, la más reciente primero; los demás hilos
// se cuentan para «N more».
import type { SessionState } from "../sessions/types.ts";

export interface ThreadRef {
  id: string;
  personaId: string;
  title: string;
  state: SessionState;
  updatedAt: number;
}

export function threadsByAgent<T extends ThreadRef>(threads: T[]): { shown: T[]; more: number } {
  const latest = new Map<string, T>();
  for (const t of [...threads].sort((a, b) => b.updatedAt - a.updatedAt)) {
    if (!latest.has(t.personaId)) latest.set(t.personaId, t);
  }
  return { shown: [...latest.values()], more: threads.length - latest.size };
}
