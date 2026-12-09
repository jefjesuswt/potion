// Estado de sesiones 1.3 (un store por dominio): sesiones, sueltas, nodos y
// tarjetas (solo para resolver títulos de dependencias). Todo best-effort
// salvo sessions.list: lo que falle queda en null y la lista sigue.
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
      const sessions = await hubRequest<SessionSummary[]>("sessions.list", {});
      set({ sessions, loaded: true, error: null });
    } catch (e) {
      set({ loaded: true, error: e instanceof Error ? e.message : String(e) });
      return;
    }
    // Lo secundario no tumba la lista.
    try {
      const loose = await hubRequest<LooseSession[]>("loose.list", {});
      set({ loose: asArray<LooseSession>(loose) });
    } catch {
      set({ loose: null });
    }
    try {
      const runtimes = await hubRequest<{ searched?: string }[]>("loose.runtimes", {});
      const searched = asArray<{ searched?: string }>(runtimes).flatMap((r) => r.searched ?? []);
      set({ looseSearched: searched });
    } catch {
      set({ looseSearched: [] });
    }
    try {
      const nodes = await hubRequest<NodeInfo[]>("nodes.list", {});
      set({ nodes: asArray<NodeInfo>(nodes) });
    } catch {
      set({ nodes: null });
    }
    try {
      const cards = await hubRequest<CardRef[]>("board.get", {});
      set({ cards: asArray<CardRef>(cards) });
    } catch {
      set({ cards: [] });
    }
    try {
      const personas = await hubRequest<{ id: string; name: string }[]>("personas.list", {});
      set({ personas: asArray<{ id: string; name: string }>(personas) });
    } catch {
      set({ personas: [] });
    }
  },
}));

/** Nodo por id (ausente = máquina del principal, "This machine" no se nombra). */
export function nodeOf(nodes: NodeInfo[] | null, nodeId?: string): NodeInfo | null {
  if (!nodeId) return null;
  return nodes?.find((n) => n.id === nodeId) ?? { id: nodeId, name: nodeId, online: true };
}
