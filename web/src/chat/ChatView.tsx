// Pantalla de chat de una sesión humana como Compose (ChatScreen.kt):
// cabecera (persona / sesión, estado, detener, opciones), transcripción rica
// (markdown, herramientas, avisos, preguntas y permisos), compositor y pie con
// entorno, modelo, modo y uso. Las peticiones salen al llegar el `welcome`.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import "./chat.css";
import { useHub } from "../client/context.tsx";
import { hubRequest } from "../client/hub-request.ts";
import { Button } from "../kit/Button.tsx";
import { Feed } from "./Feed.tsx";
import { contextTokens, eventsToItems } from "./transcript.ts";
import { Composer, type PendingFile } from "./Composer.tsx";
import { ComposerFooter } from "./ChatFooter.tsx";
import { ChatHeader } from "./ChatHeader.tsx";
import { useSessionRequests } from "./useSessionRequests.ts";
import { useWorkspaceChanges } from "./useWorkspaceChanges.ts";
import type { ThreadRef } from "./threads.ts";
import { AgentPanel, type PanelTab } from "../panel/AgentPanel.tsx";
import { LIVE_STATES } from "./chatModel.ts";
import type { CardRef } from "../sessions/types.ts";
import { envOfSession } from "../sessions/types.ts";
import { ENV_ALL, ENV_NONE, useEnvironment } from "../sessions/environment.ts";
import { sendErrorCode } from "./send-error.ts";
import { showAgentMessages } from "../settings/agentMessages.ts";
import { loadToken } from "../pairing/token-store.ts";
import type { ModelOption, PersonaRef, Quota, RuntimeUsage, SessionEventPayload, SlashCommand } from "./chatTypes.ts";
import type { CardRef as BoardCard } from "../sessions/types.ts";

export interface ChatViewSession {
  id: string;
  title: string;
  state: string;
  personaId?: string;
  model?: string;
  effort?: string | null;
  permissionMode?: string;
  runtime?: string;
  nodeId?: string;
  projectDir: string;
  environment?: string | null;
  startedBy?: string;
}

export function ChatView({
  session,
  personas,
  siblings = [],
  notes = null,
  threads = [],
  annotatable = false,
  sendErrorText,
  onSendError,
  offline = false,
  offlineName = "",
  initialPanel = null,
}: {
  session: ChatViewSession;
  personas: PersonaRef[];
  /** Otras sesiones de la misma persona (menú de la cabecera). */
  siblings?: Array<{ id: string; title: string; state: string }>;
  /** Notas encima del compositor (sesión parada, nodo caído, bloqueos). */
  notes?: ReactElement | null;
  /** Hilos de agentes lanzados desde este chat (sección «Agent threads» del panel). */
  threads?: ThreadRef[];
  /** Tarea de agente: «Annotate» en «⋯» (chats-de-agentes.md estado 8). */
  annotatable?: boolean;
  sendErrorText?: { code: string; text: string } | null;
  onSendError?: (e: { code: string; text: string } | null) => void;
  offline?: boolean;
  offlineName?: string;
  /** Pestaña del panel con la que se abre el chat («Open in browser» del visor). */
  initialPanel?: PanelTab | null;
}): ReactElement {
  const client = useHub();
  const [events, setEvents] = useState<SessionEventPayload[]>([]);
  const [models, setModels] = useState<ModelOption[]>([]);
  const [quota, setQuota] = useState<Quota | null>(() => client.lastWelcome?.quota ?? null);
  const [usage, setUsage] = useState<RuntimeUsage | null>(null);
  const [cards, setCards] = useState<CardRef[]>([]);
  const [caps, setCaps] = useState<string[]>(() => client.capabilities);
  const [showAgent] = useState(showAgentMessages);
  const [compact, setCompact] = useState(() => typeof window !== "undefined" && window.innerWidth < 520);
  const [loadError, setLoadError] = useState(false);
  const envChoice = useEnvironment((s) => s.choice);
  const id = session.id;
  const workspace = useWorkspaceChanges(id);
  const reloadChanges = workspace.reload;
  const [panel, setPanel] = useState<PanelTab | null>(initialPanel);

  const reload = useCallback(async () => {
    void reloadChanges();
    try {
      const [ev, ms] = await Promise.all([
        hubRequest<SessionEventPayload[]>("session.history", { sessionId: id }),
        hubRequest<ModelOption[]>("models.list", {}).catch(() => []),
      ]);
      setEvents(ev);
      setModels(ms);
      // Estado 9: sin proyecto se resuelve contra el filtro elegido; sin
      // proyecto seleccionado no hay tarjetas y el `card:` queda en texto.
      // ('': hub viejo sin carpeta; se trata igual que null.)
      const own = envOfSession({ environment: session.environment, projectDir: session.projectDir }) || null;
      const dir = own ?? (envChoice !== ENV_ALL && envChoice !== ENV_NONE ? envChoice : null);
      if (dir) {
        const board = await hubRequest<BoardCard[]>("board.get", { projectDir: dir }).catch(() => null);
        setCards((Array.isArray(board) ? board : []).map((b) => ({ id: b.id, title: b.title, status: b.status, archived: !!b.archived })));
      } else {
        setCards([]);
      }
      setCaps(client.capabilities);
      if ((session.runtime ?? "claude") !== "claude") {
        const u = await hubRequest<RuntimeUsage | null>("runtime.usage", { runtime: session.runtime ?? "" }).catch(() => null);
        setUsage(u);
      }
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  }, [id, session.environment, session.projectDir, session.runtime, client, envChoice, reloadChanges]);

  useEffect(() => {
    setEvents([]);
    setCards([]);
    void reload();
  }, [id, reload]);

  useEffect(() => {
    return client.subscribe((msg) => {
      if (msg.type === "welcome") {
        const q = (msg.payload as { quota?: Quota })?.quota ?? null;
        setQuota(q);
        setCaps(client.capabilities);
      }
      if (msg.type === "session.event") {
        const p = msg.payload as SessionEventPayload;
        if (p.sessionId === id) {
          setEvents((cur) => [...cur, p]);
          if (p.event.kind === "turn_end") void reload();
        }
      }
      if (msg.type === "session.status" && (msg.payload as { sessionId?: string }).sessionId === id) void reload();
    });
  }, [id, reload, client]);

  useEffect(() => {
    const onResize = () => setCompact(window.innerWidth < 520);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const threadIds = useMemo(() => threads.map((t) => t.id), [threads]);
  const requests = useSessionRequests(id, threadIds);
  const st = session.state;
  const live = LIVE_STATES.has(st);
  const busy = st === "running" || st === "starting" || st === "waiting_permission";
  const persona = personas.find((p) => p.id === session.personaId) ?? { id: session.personaId ?? "", name: session.personaId ?? "Agent" };

  const loadCommands = useCallback(
    () => hubRequest<SlashCommand[]>("session.commands", { sessionId: id }),
    [id],
  );
  const send = (text: string, mode: "steer" | "queue", attachments: string[], source: "typed" | "voice" = "typed") => {
    onSendError?.(null);
    const m = st === "queued" ? "queue" : mode;
    void hubRequest("session.send", { sessionId: session.id, text: text || " ", mode: m, source, attachments }).catch((e: unknown) => {
      const msg = e instanceof Error ? e.message : String(e);
      onSendError?.({ code: sendErrorCode(msg), text: msg });
    });
  };
  const stop = () => void hubRequest("session.stop", { sessionId: session.id }).catch(() => undefined);
  // «Send now»: corta el turno y el agente toma lo que ya tiene en cola (sin
  // texto: no se duplica). Probado con el SDK real en priority next y later
  // (.potion/runs/57b0c70b…/sdk-probe-*.txt); los runtimes de un proceso por
  // turno arrancan el pendiente al matar el proceso. Un solo interrupt a la vez:
  // un segundo toque cortaría el turno que ya atiende el mensaje. El hub
  // responde al cerrarse el turno cortado, así que el botón vuelve con la cola.
  const [interrupting, setInterrupting] = useState(false);
  const interruptingRef = useRef(false);
  const sendNow = () => {
    if (interruptingRef.current) return;
    interruptingRef.current = true;
    setInterrupting(true);
    void hubRequest("session.interrupt", { sessionId: session.id })
      .catch((e: unknown) => {
        const msg = e instanceof Error ? e.message : String(e);
        onSendError?.({ code: sendErrorCode(msg), text: msg });
      })
      .finally(() => {
        interruptingRef.current = false;
        setInterrupting(false);
      });
  };

  // Último seq visto en reposo: una parada no deja turn_end y el turno viejo no
  // debe dejar «Queued» lo que escribas al reanudar.
  const lastSeq = events[events.length - 1]?.seq ?? undefined;
  const [restSeq, setRestSeq] = useState<number | undefined>(undefined);
  useEffect(() => setRestSeq(undefined), [id]);
  useEffect(() => {
    if (!busy && lastSeq !== undefined) setRestSeq(lastSeq);
  }, [busy, lastSeq]);
  const steerMidTurn = (session.runtime ?? "claude") === "claude";
  const items = useMemo(() => eventsToItems(events, { steerMidTurn, restSeq }), [events, steerMidTurn, restSeq]);
  const ownChat = (session.startedBy ?? "you") === "you";
  const tokens = useMemo(() => contextTokens(events), [events]);
  // Los archivos cambian a mitad de turno: al abrir el panel se vuelven a pedir.
  const togglePanel = () => {
    if (!panel) void reloadChanges();
    setPanel(panel ? null : "agent");
  };

  return (
    <div className="chat-split">
      <div data-testid="chat_view" className="chat-view">
        <ChatHeader
          sessionId={session.id}
          title={session.title}
          state={st}
          persona={persona}
          live={live}
          siblings={siblings}
          onStop={stop}
          panelOpen={panel !== null}
          onPanel={togglePanel}
          onAnnotate={
            annotatable ? () => onSendError?.({ code: "thread_note_na", text: "Annotating needs the hub change (see notes)" }) : undefined
          }
        />
        {loadError && (
          <div data-testid="chat_error" className="chat-load-error" role="alert">
            Couldn&apos;t load the chat.
            <Button variant="secondary" testid="chat_retry" onClick={() => void reload()}>
              Retry
            </Button>
          </div>
        )}
        <Feed
          items={items}
          personas={personas}
          cards={cards}
          isLive={live}
          working={st === "running" || st === "starting"}
          showAgent={showAgent}
          ownChat={ownChat}
          sessionId={session.id}
          personaId={session.personaId ?? ""}
          requests={requests}
          onSendNow={busy ? sendNow : undefined}
          sendingNow={interrupting}
          threads={threads}
        />
        <div className="chat-bottom">
          {notes}
          {sendErrorText && <p data-testid={sendErrorText.code} className="chat-bottom__error">{sendErrorText.text}</p>}
          {offline ? (
            <p data-testid="composer_offline_notice" className="chat-bottom__note">
              {offlineName || "Node"} is offline. The conversation continues when it reconnects.
            </p>
          ) : (
            <Composer
              key={session.id}
              agentName={persona.name}
              live={live}
              busy={busy}
              capabilities={caps}
              nodeSession={!!session.nodeId}
              sessionId={session.id}
              runtime={session.runtime ?? "claude"}
              draft={session.id}
              onSend={send}
              loadCommands={loadCommands}
              onInterrupt={stop}
              onUpload={async (file) => {
                const fd = new FormData();
                fd.append("file", file);
                fd.append("sessionId", session.id);
                // El token vive en el store del contenedor (Keystore en Android),
                // no siempre en localStorage: leerlo por el puente.
                const tok = await loadToken();
                if (!tok) throw new Error("Not paired");
                const res = await fetch("/attachments", { method: "POST", headers: { Authorization: `Bearer ${tok}` }, body: fd });
                if (!res.ok) throw new Error(`upload ${res.status}`);
                const meta = (await res.json()) as { id: string; name: string; size: number; mime: string; kind: string };
                return { id: meta.id, name: meta.name, size: meta.size, kind: meta.kind as PendingFile["kind"] };
              }}
            />
          )}
          <ComposerFooter
            changes={workspace.changes}
            compact={compact}
            settings={{ model: session.model ?? "opus", effort: session.effort ?? null, permissionMode: session.permissionMode ?? "default" }}
            models={models}
            runtime={session.runtime ?? "claude"}
            quota={quota}
            usage={usage}
            onChange={(s) => {
              void hubRequest("session.configure", { sessionId: session.id, ...s });
            }}
          />
        </div>
      </div>
      {panel && (
        <AgentPanel
          tab={panel}
          onTab={setPanel}
          onClose={() => setPanel(null)}
          session={session}
          persona={persona}
          personas={personas}
          items={items}
          contextTokens={tokens}
          models={models}
          changes={workspace}
          threads={threads}
        />
      )}
    </div>
  );
}
