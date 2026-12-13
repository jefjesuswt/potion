// Estado de sesiones 1.3 (un store por dominio): sesiones, sueltas, nodos y
// tarjetas (solo para resolver títulos de dependencias). sessions.list y
// personas.list van en el primer lote; lo demás best-effort.
import { create } from "zustand";
import type { CardRef, LooseSession, NodeInfo, PersonaInfo, SessionSummary } from "./types.ts";
import { hubRequest } from "../client/hub-request.ts";

interface SessionsState {
  sessions: SessionSummary[];
  loose: LooseSession[] | null;
  /** Por qué falló loose.list (la lista enseña el aviso con «Retry»). */
  looseError: string | null;
  looseSearched: string[];
  nodes: NodeInfo[] | null;
  cards: CardRef[];
  personas: PersonaInfo[];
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
  looseError: null,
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
      const personasP: Promise<PersonaInfo[]> = hubRequest<PersonaInfo[]>("personas.list", {}).catch(() => []);
      const sessions = await sessionsP;
      const personas = await personasP;
      set({ sessions, personas: asArray<PersonaInfo>(personas), loaded: true, error: null });
    } catch (e) {
      set({ loaded: true, error: e instanceof Error ? e.message : String(e) });
      return;
    }
    // Lo secundario no tumba la lista. Las cuatro van en paralelo y cada una
    // se publica al llegar: esperar a la más lenta (allSettled + un solo set)
    // dejaba nodes vacío bajo carga y el e2e 1.3 flakeaba en
    // `loose_pick_machine` (tarjeta 99c287e0, FAIL de sherlock).
    const publishing = Promise.allSettled([
      hubRequest<LooseSession[]>("loose.list", {}).then(
        (v) => set({ loose: asArray<LooseSession>(v), looseError: null }),
        (e: unknown) => set({ loose: null, looseError: e instanceof Error ? e.message : String(e) }),
      ),
      hubRequest<{ searched?: string }[]>("loose.runtimes", {}).then(
        (v) => set({ looseSearched: asArray<{ searched?: string }>(v).flatMap((r) => r.searched ?? []) }),
        () => set({ looseSearched: [] }),
      ),
      hubRequest<NodeInfo[]>("nodes.list", {}).then(
        (v) => set({ nodes: asArray<NodeInfo>(v) }),
        () => set({ nodes: null }),
      ),
      hubRequest<CardRef[]>("board.get", {}).then(
        (v) => set({ cards: asArray<CardRef>(v) }),
        () => set({ cards: [] }),
      ),
    ]);
    await publishing;
  },
}));

/** Nodo por id (ausente = máquina del principal, "This machine" no se nombra). */
export function nodeOf(nodes: NodeInfo[] | null, nodeId?: string): NodeInfo | null {
  if (!nodeId) return null;
  return nodes?.find((n) => n.id === nodeId) ?? { id: nodeId, name: nodeId, online: true };
}
