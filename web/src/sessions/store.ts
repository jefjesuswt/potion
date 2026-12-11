// Estado de sesiones 1.3 (un store por dominio): sesiones, sueltas, nodos y
// tarjetas (solo para resolver títulos de dependencias). sessions.list y
// personas.list van en el primer lote; lo demás best-effort.
import { create } from "zustand";
import type { CardRef, LooseSession, NodeInfo, SessionSummary } from "./types.ts";
import { hubRequest } from "../client/hub-request.ts";

interface SessionsState {
  sessions: SessionSummary[];
  loose: LooseSession[] | null;
  looseSearched: string[];
  nodes: NodeInfo[] | null;
  cards: CardRef[];
  personas: { id: string; name: string }[];
  loaded: boolean;
  error: string | null;
  reload: () => Promise<void>;
}

function asArray<T>(v: unknown): T[] {
  return Array.isArray(v) ? (v as T[]) : [];
}

export const useSessions = create<SessionsState>((set) => ({
  sessions: [],
  loose: null,
  looseSearched: [],
  nodes: null,
  cards: [],
  personas: [],
  loaded: false,
  error: null,
  reload: async () => {
    try {
      // personas.list va con sessions.list en el primer lote: el origen
      // ("from {nombre}") y los chips por persona necesitan los nombres en
      // el primer pintado; si llega después, la fila enseña "from ada"
      // (el id) hasta el re-render y el e2e 1.3 flakea (tarjeta 99c287e0).
      const sessionsP = hubRequest<SessionSummary[]>("sessions.list", {});
      const personasP: Promise<{ id: string; name: string }[]> = hubRequest<
        { id: string; name: string }[]
      >("personas.list", {}).catch(() => []);
      const sessions = await sessionsP;
      const personas = await personasP;
      set({ sessions, personas: asArray<{ id: string; name: string }>(personas), loaded: true, error: null });
    } catch (e) {
      set({ loaded: true, error: e instanceof Error ? e.message : String(e) });
      return;
    }
    // Lo secundario no tumba la lista. Va en paralelo y se publica de una
    // vez: en serie, nodes.list (4.º) llegaba tarde bajo carga y el e2e 1.3
    // flakeaba en `loose_pick_machine` con nodes aún vacío (tarjeta 99c287e0).
    const [looseRes, runtimesRes, nodesRes, cardsRes] = await Promise.allSettled([
      hubRequest<LooseSession[]>("loose.list", {}),
      hubRequest<{ searched?: string }[]>("loose.runtimes", {}),
      hubRequest<NodeInfo[]>("nodes.list", {}),
      hubRequest<CardRef[]>("board.get", {}),
    ]);
    set({
      loose: looseRes.status === "fulfilled" ? asArray<LooseSession>(looseRes.value) : null,
      looseSearched:
        runtimesRes.status === "fulfilled"
          ? asArray<{ searched?: string }>(runtimesRes.value).flatMap((r) => r.searched ?? [])
          : [],
      nodes: nodesRes.status === "fulfilled" ? asArray<NodeInfo>(nodesRes.value) : null,
      cards: cardsRes.status === "fulfilled" ? asArray<CardRef>(cardsRes.value) : [],
    });
  },
}));

/** Nodo por id (ausente = máquina del principal, "This machine" no se nombra). */
export function nodeOf(nodes: NodeInfo[] | null, nodeId?: string): NodeInfo | null {
  if (!nodeId) return null;
  return nodes?.find((n) => n.id === nodeId) ?? { id: nodeId, name: nodeId, online: true };
}
