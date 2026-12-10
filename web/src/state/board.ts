// Estado del tablero (1.4): tarjetas + archivadas + sesiones, un store por
// dominio (plan §1). La vista viva se alimenta de `board.changed` /
// `board.archived` / `session.status` vía HubClient.onEvent.
import { create } from "zustand";
import type { HubClient } from "../client/hub.ts";
import type { Card, PersonaSummary, SessionSummary } from "../board/types.ts";

interface BoardState {
  cards: Card[];
  archived: Card[];
  sessions: SessionSummary[];
  personas: PersonaSummary[];
  loaded: boolean;
  error: string | null;
  load: (client: HubClient, projectDir?: string) => Promise<void>;
  applyEvent: (type: string, payload: unknown) => void;
  refresh: (client: HubClient, projectDir?: string) => Promise<void>;
}

export const useBoard = create<BoardState>((set, get) => ({
  cards: [],
  archived: [],
  sessions: [],
  personas: [],
  loaded: false,
  error: null,

  async load(client, projectDir) {
    set({ error: null });
    try {
      const params = projectDir ? { projectDir } : {};
      const [cards, archived, sessions, personas] = await Promise.all([
        client.request<Card[]>("board.get", params),
        client.request<Card[]>("board.archived", params),
        client.request<SessionSummary[]>("sessions.list", {}),
        client.request<PersonaSummary[]>("personas.list", {}),
      ]);
      set({ cards, archived, sessions, personas, loaded: true });
    } catch (e) {
      set({ error: e instanceof Error ? e.message : String(e), loaded: true });
    }
  },

  applyEvent(type, payload) {
    if (type === "board.changed") {
      const card = payload as Card;
      set((s) => {
        if (card.archivedAt != null) {
          return {
            cards: s.cards.filter((c) => c.id !== card.id),
            archived: upsert(s.archived, card),
          };
        }
        return {
          cards: upsert(s.cards, card),
          archived: s.archived.filter((c) => c.id !== card.id),
        };
      });
      return;
    }
    if (type === "board.archived") {
      set((s) => ({ archived: upsert(s.archived, payload as Card) }));
      return;
    }
    if (type === "session.status") {
      const p = payload as { sessionId: string; state: SessionSummary["state"] };
      set((s) => ({
        sessions: s.sessions.map((x) => (x.id === p.sessionId ? { ...x, state: p.state } : x)),
      }));
    }
  },

  async refresh(client, projectDir) {
    await get().load(client, projectDir);
  },
}));

function upsert(list: Card[], card: Card): Card[] {
  const i = list.findIndex((c) => c.id === card.id);
  if (i < 0) return [...list, card];
  return list.map((c, j) => (j === i ? card : c));
}
