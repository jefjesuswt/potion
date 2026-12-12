// Franja de hilos de agentes sobre el compositor (chats-de-agentes.md): los
// hilos lanzados desde este chat que el feed aún no enseña como fila
// «X replied →», los más recientes primero y con tope; el resto, «N more».
import type { FeedItem } from "./transcript.ts";

export interface ThreadRef {
  id: string;
  personaId: string;
  title: string;
  updatedAt: number;
}

export const THREAD_STRIP_MAX = 3;

export function threadStrip(
  threads: ThreadRef[],
  items: FeedItem[],
  inFeed: boolean,
  max = THREAD_STRIP_MAX,
): { shown: ThreadRef[]; more: number } {
  // Solo se omiten si el feed los pinta como fila (tu chat, sin el opt-in).
  const seen = new Set(inFeed ? items.filter((i) => i.from?.kind === "agent" && i.from.sessionId).map((i) => i.from!.sessionId!) : []);
  const left = threads.filter((t) => !seen.has(t.id)).sort((a, b) => b.updatedAt - a.updatedAt);
  return { shown: left.slice(0, max), more: Math.max(0, left.length - max) };
}
