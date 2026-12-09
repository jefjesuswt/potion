// Dónde va cada set de preguntas en el chat (clarify.md estados 10/11/13):
// las respondidas van en el sitio de su `tool_use`; las pendientes, al final
// sobre el compositor; las respondidas o caducadas sin `tool_use` en la
// conversación, entre los mensajes por `createdAt`, nunca al final.
// Igual que `chatUiState`/`chatFeedEntries` en Kotlin y el estado 13 exige
// paginar `session.history` con `afterSeq` hasta agotar (el hub devuelve los
// eventos más viejos primero: una sola página deja fuera el `tool_use`).
import type { QuestionSet } from "./types.ts";

/** Evento guardado del hub (`StoredSessionEvent`): basta `seq`, `ts` y el evento. */
export interface StoredEvent {
  seq: number | null;
  ts: number;
  event: { kind: string; toolUseId?: string };
}

/** Mensaje del transcript ya normalizado: basta su `ts` y el `toolUseId` si es una herramienta. */
export interface FeedMessage {
  key: string;
  ts: number;
  toolUseId?: string;
}

/** Página de 1000, como el nativo (`HISTORY_PAGE`). */
export const HISTORY_PAGE = 1000;

/**
 * Carga el historial completo por páginas (`afterSeq`): sin esto, en sesiones
 * largas (>1000 eventos) el `tool_use` del clarify queda fuera y su tarjeta
 * huérfana cae al final (clarify.md estado 13). `call` es el `request` del
 * HubClient (`session.history`); se inyecta para poder probarlo sin socket.
 */
export async function fetchFullHistory(
  call: (type: "session.history", payload: { sessionId: string; afterSeq?: number; limit: number }) => Promise<StoredEvent[]>,
  sessionId: string,
  pageSize = HISTORY_PAGE,
): Promise<StoredEvent[]> {
  const history: StoredEvent[] = [];
  let afterSeq: number | undefined;
  for (;;) {
    const page = await call("session.history", { sessionId, afterSeq, limit: pageSize });
    if (page.length === 0) break;
    history.push(...page);
    const next = Math.max(...page.map((e) => e.seq ?? 0));
    // Sin avance no hay más que pedir (efímeros sin `seq`): evita el bucle infinito.
    if (page.length < pageSize || next <= (afterSeq ?? 0)) break;
    afterSeq = next;
  }
  return history;
}

export interface PlacedQuestions {
  /** Respondidas en el sitio de su `tool_use` (por `toolUseId`). */
  inline: Map<string, QuestionSet>;
  /** Pendientes: al final, sobre el compositor. */
  trailing: QuestionSet[];
  /** Respondidas o caducadas sin `tool_use`: entre los mensajes por fecha. */
  history: QuestionSet[];
}

/** Reparte los sets de la sesión (por `createdAt`), como `chatUiState`. */
export function splitQuestionSets(
  sessionId: string,
  sets: QuestionSet[],
  toolIds: Set<string>,
): PlacedQuestions {
  const asked = sets.filter((s) => s.sessionId === sessionId).sort((a, b) => a.createdAt - b.createdAt);
  const inline = new Map<string, QuestionSet>();
  const trailing: QuestionSet[] = [];
  const history: QuestionSet[] = [];
  for (const set of asked) {
    if (set.status === "pending") trailing.push(set);
    else if (set.toolUseId != null && toolIds.has(set.toolUseId)) inline.set(set.toolUseId, set);
    else history.push(set);
  }
  return { inline, trailing, history };
}

export type FeedEntry =
  | { kind: "message"; item: FeedMessage }
  | { kind: "question"; set: QuestionSet };

/**
 * Intercala las resueltas sin `tool_use` entre los mensajes por fecha, para
 * que una caducada no se quede pegada al final cuando la conversación
 * continúa. Al final solo van pendientes. Como `chatFeedEntries`.
 */
export function interleaveFeed(messages: FeedMessage[], history: QuestionSet[]): FeedEntry[] {
  if (history.length === 0) return messages.map((item) => ({ kind: "message", item }) as FeedEntry);
  const ordered = [...history].sort((a, b) => a.createdAt - b.createdAt);
  const out: FeedEntry[] = [];
  let h = 0;
  for (const item of messages) {
    while (h < ordered.length && ordered[h]!.createdAt <= item.ts) out.push({ kind: "question", set: ordered[h++]! });
    out.push({ kind: "message", item });
  }
  while (h < ordered.length) out.push({ kind: "question", set: ordered[h++]! });
  return out;
}
