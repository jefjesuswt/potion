// Pantalla del chat (Web 1.1): cabecera + transcripción + compositor + pie.
// Carga personas, sesión, historial, cambios, modelos y tarjetas; escucha el
// WS en vivo (`session.event`/`session.status`) y manda send/stop/configure.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { useParams } from "react-router-dom";
import { hubClient } from "../state/hub.ts";
import { useConnection } from "../state/connection.ts";
import { Button } from "../kit/Button.tsx";
import { ChatEmpty, ChatHeader } from "./ChatHeader.tsx";
import { eventsToItems, Feed } from "./Feed.tsx";
import { Composer, type PendingFile } from "./Composer.tsx";
import { ComposerFooter } from "./ChatFooter.tsx";
import { NewChat } from "./NewChat.tsx";
import { ShowAgentToggle } from "./SystemMessages.tsx";
import { LIVE_STATES, type CardRef } from "./chatModel.ts";
import type {
  BoardCard,
  ModelOption,
  PersonaSummary,
  Quota,
  RuntimeUsage,
  SessionEventPayload,
  SessionSummary,
  WorkspaceChanges,
} from "./chatTypes.ts";

export function ChatPage(): ReactElement {
  const { id } = useParams();
  const [personas, setPersonas] = useState<PersonaSummary[] | null>(null);
  const [sessions, setSessions] = useState<SessionSummary[] | null>(null);
  const [events, setEvents] = useState<SessionEventPayload[]>([]);
  const [changes, setChanges] = useState<WorkspaceChanges | null>(null);
  const [models, setModels] = useState<ModelOption[]>([]);
  const [quota, setQuota] = useState<Quota | null>(null);
  const [usage, setUsage] = useState<RuntimeUsage | null>(null);
  const [cards, setCards] = useState<CardRef[]>([]);
  const [caps, setCaps] = useState<string[]>([]);
  const [showAgent, setShowAgent] = useState(false);
  const [compact, setCompact] = useState(() => window.innerWidth < 520);
  const [loadError, setLoadError] = useState(false);
  const connKind = useConnection((s) => s.kind);
  const client = hubClient();

  const session = useMemo(() => sessions?.find((s) => s.id === id) ?? null, [sessions, id]);
  const persona = useMemo(() => personas?.find((p) => p.id === session?.personaId) ?? null, [personas, session]);
  const prevId = useRef(id);

  const reload = useCallback(async () => {
    const c = hubClient();
    if (!c || !id) return;
    try {
      const [ps, ss] = await Promise.all([
        c.request<PersonaSummary[]>("personas.list", {}),
        c.request<SessionSummary[]>("sessions.list", {}),
      ]);
      setPersonas(ps);
      setSessions(ss);
      const s = ss.find((x) => x.id === id) ?? null;
      if (!s) return;
      const [ev, ch, ms] = await Promise.all([
        c.request<SessionEventPayload[]>("session.history", { sessionId: id }),
        c.request<WorkspaceChanges>("session.changes", { sessionId: id }).catch(() => null),
        c.request<ModelOption[]>("models.list", {}).catch(() => []),
      ]);
      setEvents(ev);
      setChanges(ch);
      setModels(ms);
      const projectDir = s.environment ?? s.projectDir;
      const board = await c.request<BoardCard[]>("board.get", { projectDir }).catch(() => null);
      setCards((Array.isArray(board) ? board : []).map((b) => ({ id: b.id, title: b.title, status: b.status, archived: !!b.archived })));
      setCaps(c.capabilities);
      if ((s.runtime ?? "claude") === "claude") {
        // La cuota llega en welcome; el anillo pinta 0% hasta entonces.
      } else {
        const u = await c.request<RuntimeUsage | null>("runtime.usage", { runtime: s.runtime ?? "" }).catch(() => null);
        setUsage(u);
      }
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  }, [id]);

  useEffect(() => {
    if (prevId.current !== id) {
      prevId.current = id;
      setEvents([]);
      setChanges(null);
      setCards([]);
    }
    // El primer reload puede correr sin socket (el hello aún no volvió y el
    // hub rechaza sin autenticar): solo pide conectado y reintenta al conectar.
    if (connKind === "connected") void reload();
  }, [id, reload, connKind]);

  useEffect(() => {
    const c = hubClient();
    if (!c) return;
    return c.subscribe((msg) => {
      if (msg.type === "welcome") setQuota((msg.payload as { quota?: Quota })?.quota ?? null);
      if (msg.type === "session.event") {
        const p = msg.payload as SessionEventPayload;
        if (p.sessionId === id) {
          setEvents((cur) => [...cur, p]);
          if (p.event.kind === "turn_end") void reload();
        }
      }
      if (msg.type === "session.status" && (msg.payload as { sessionId?: string }).sessionId === id) void reload();
    });
  }, [id, reload]);

  useEffect(() => {
    const onResize = () => setCompact(window.innerWidth < 520);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  if (!id) return <ChatEmpty />;
  if (personas !== null && sessions !== null && !session) {
    const personaId = personas[0]?.id;
    if (!personaId) return <ChatEmpty />;
    const recents = [...new Set(sessions.map((s) => s.projectDir))].slice(0, 5);
    return (
      <NewChat
        persona={personas[0].name}
        recents={recents}
        home={recents[0] ?? ""}
        onList={async (path: string) => {
          const c = hubClient();
          if (!c) return [];
          const r = await c.request<{ entries: Array<{ name: string; path: string; isGit: boolean }> }>("fs.list", { path });
          return r.entries;
        }}
        onStart={(projectDir: string | null, text: string) => {
          const c = hubClient();
          if (!c) return;
          void c
            .request<SessionSummary>("session.start", {
              personaId,
              ...(projectDir ? { projectDir } : {}),
              title: text.split("\n")[0].slice(0, 60),
              text,
            })
            .then((s) => window.location.assign(`/session/${s.id}`));
        }}
      />
    );
  }

  const st = session?.state ?? "starting";
  const items = eventsToItems(events);

  return (
    <main data-testid="session_detail">
      {session && persona && <ChatHeader persona={persona.name} title={session.title} state={st} onStop={() => void client?.request("session.stop", { sessionId: session.id })} />}
      {loadError && (
        <div data-testid="chat_error" className="chat-error">
          No se pudo cargar el chat. <Button variant="secondary" testid="chat_retry" onClick={() => void reload()}>Reintentar</Button>
        </div>
      )}
      <ShowAgentToggle checked={showAgent} onChange={setShowAgent} />
      <Feed items={items} personas={personas ?? []} cards={cards} isLive={LIVE_STATES.has(st)} showAgent={showAgent} ownChat={(session?.startedBy ?? "you") === "you"} />
      {session && (
        <Composer
          capabilities={caps}
          disabled={!LIVE_STATES.has(st)}
          nodeSession={!!(session as { nodeId?: string }).nodeId}
          onSend={(text, source, attachments) => {
            void client?.request("session.send", { sessionId: session.id, text, mode: "steer", source, attachments });
          }}
          onUpload={async (file) => {
            const token = window.localStorage.getItem("potion_token") ?? new URLSearchParams(window.location.search).get("token") ?? "";
            const fd = new FormData();
            fd.append("file", file);
            fd.append("sessionId", session.id);
            const res = await fetch("/attachments", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: fd });
            if (!res.ok) throw new Error(`upload ${res.status}`);
            const meta = (await res.json()) as { id: string; name: string; size: number; mime: string; kind: string };
            return { id: meta.id, name: meta.name, size: meta.size, kind: meta.kind as PendingFile["kind"] };
          }}
        />
      )}
      {session && (
        <ComposerFooter
          changes={changes}
          compact={compact}
          settings={{ model: session.model, effort: session.effort ?? null, permissionMode: session.permissionMode }}
          models={models}
          runtime={session.runtime ?? "claude"}
          quota={quota}
          usage={usage}
          onChange={(s) => {
            void client?.request("session.configure", { sessionId: session.id, ...s });
          }}
        />
      )}
    </main>
  );
}
