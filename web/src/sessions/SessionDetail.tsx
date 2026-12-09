// Detalle de sesión 1.3: cabecera (runtime/máquina/carpeta), historial en
// lectura, steer (interrumpe), anotar (pendiente del hub) y notas del ciclo
// de vida. El chat completo (feed rico, 1.1) reutiliza esta ruta.
import { useEffect, useState, type ReactElement } from "react";
import { Link } from "react-router-dom";
import { Button } from "../kit/Button.tsx";
import type { CardRef, NodeInfo, SessionSummary } from "./types.ts";
import { displayEnv, envOfSession, starterOf, stateLabel } from "./types.ts";
import { nodeOf } from "./store.ts";
import { hubRequest } from "../client/hub-request.ts";
import { BlockedBy } from "./BlockedBy.tsx";

interface HistoryEvent {
  kind?: string;
  text?: string;
  message?: string;
  verdict?: string;
  reason?: string;
}

function eventText(e: HistoryEvent): string {
  if (typeof e.text === "string") return e.text;
  if (typeof e.message === "string") return e.message;
  return e.kind ?? "";
}

/** Tarjeta cuyo owner es esta sesión (para el chip de dependencia). */
export function ownerCard(cards: CardRef[], sessionId: string): CardRef | null {
  return cards.find((c) => c.ownerSessionId === sessionId) ?? null;
}

/** Títulos de `after` aún sin cumplir (done/verified valen, ciclo-de-vida 11). */
export function pendingDeps(card: CardRef, byId: Map<string, CardRef>): { titles: string[]; missing: string[] } {
  const titles: string[] = [];
  const missing: string[] = [];
  for (const id of card.after ?? []) {
    const dep = byId.get(id);
    if (!dep) {
      missing.push(id);
      continue;
    }
    if (dep.status !== "done" && dep.status !== "verified") titles.push(dep.title);
  }
  return { titles, missing };
}

export function SessionDetail({
  session,
  sessions,
  cards,
  nodes,
  personas,
}: {
  session: SessionSummary | null;
  sessions: SessionSummary[];
  cards: CardRef[];
  nodes: NodeInfo[] | null;
  personas?: { id: string; name: string }[];
}): ReactElement {
  const [history, setHistory] = useState<HistoryEvent[] | null>(null);
  const [draft, setDraft] = useState("");
  const [steerEcho, setSteerEcho] = useState<string | null>(null);
  const [sendError, setSendError] = useState<{ code: string; text: string } | null>(null);
  const names = personas ?? [];

  useEffect(() => {
    if (!session) return;
    hubRequest<HistoryEvent[]>("session.history", { sessionId: session.id, limit: 200 })
      .then((h) => setHistory(Array.isArray(h) ? h : []))
      .catch(() => setHistory([]));
  }, [session]);

  if (!session) return <main data-testid="session_detail">Session not found. <Link to="/">Back</Link></main>;

  const name = names.find((p) => p.id === session.personaId)?.name ?? session.personaId;
  const node = nodeOf(nodes, session.nodeId);
  const offline = node && !node.online;
  const stopped = session.state === "stopped";
  const starter = starterOf(session);
  const card = ownerCard(cards, session.id);
  const byId = new Map(cards.map((c) => [c.id, c]));
  const deps = card ? pendingDeps(card, byId) : null;
  const parent = session.parentSessionId ? sessions.find((s) => s.id === session.parentSessionId) : null;

  async function send(): Promise<void> {
    const text = draft.trim();
    if (!text) return;
    setSendError(null);
    try {
      await hubRequest("session.send", { sessionId: session!.id, text, mode: "steer" });
      setSteerEcho(text);
      setDraft("");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const code = /capacity/i.test(msg) ? "send_capacity_error" : /runtime/i.test(msg) ? "session_runtime_error" : /pending|queue/i.test(msg) ? "send_pending_error" : "send_error";
      setSendError({ code, text: msg });
    }
  }

  return (
    <main data-testid="session_detail">
      <h1>{session.title}</h1>
      <p>
        {name} · {session.runtime ?? "session"} · {displayEnv(session.projectDir)}
        {node ? ` · ${node.name}${offline ? " · offline" : ""}` : ""}
        {envOfSession(session) === null ? " · No environment" : ""}
      </p>
      {offline && <p data-testid="loose_offline_note">{node?.name} is offline. The conversation continues when it reconnects.</p>}
      {stopped && <p data-testid="session_stopped_note">{name}&apos;s session stopped</p>}
      {deps && (deps.titles.length > 0 || deps.missing.length > 0) && (
        <BlockedBy waitingOn={deps.titles} unresolved={deps.missing} />
      )}
      {starter !== "you" && parent && (
        <Link data-testid="agent_notice_row" to={`/session/${parent.id}`}>
          Agent thread from {name}: open the conversation
        </Link>
      )}
      {history === null ? <p>Loading…</p> : history.map((e, i) => <p key={i}>{eventText(e)}</p>)}
      {steerEcho && <p data-testid="thread_steer_msg">{steerEcho}</p>}
      {offline ? (
        <p data-testid="composer_offline_notice">{node?.name} is offline. The conversation continues when it reconnects.</p>
      ) : (
        <>
          <input
            data-testid="thread_send_hint"
            aria-label={`Write to ${name}`}
            placeholder={`Escribe a ${name}…`}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <Button variant="primary" testid="thread_send_btn" onClick={() => void send()}>
            Mandar
          </Button>
        </>
      )}
      <Button variant="ghost" testid="thread_note_btn" onClick={() => setSendError({ code: "thread_note_na", text: "Anotar necesita el cambio de hub (ver notas)" })}>
        Anotar
      </Button>
      {sendError && <p data-testid={sendError.code}>{sendError.text}</p>}
    </main>
  );
}
