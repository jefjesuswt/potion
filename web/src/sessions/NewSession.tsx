// Ruta de la sesión nueva (/session/new?persona=id): elige la persona, calcula
// las carpetas recientes y lo propuesto por el selector de environment, y crea
// la sesión con `session.start` (estados «arrancando» y error con reintento).
import { useCallback, useEffect, useState, type ReactElement } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { hubRequest } from "../client/hub-request.ts";
import { NewChat, type NewChatEnv, type NewChatSettings } from "../chat/NewChat.tsx";
import { useHub } from "../client/context.tsx";
import type { FolderListing } from "../chat/FolderBrowser.tsx";
import type { ModelOption, PersonaRef, Quota, RuntimeUsage } from "../chat/chatTypes.ts";
import { ENV_ALL, ENV_NONE, useEnvironment } from "./environment.ts";
import { envOfSession, type SessionSummary } from "./types.ts";
import { useSessions } from "./store.ts";

/** Environments recientes por actividad, sin repetir: el worktree de un worker cuenta como su repo. */
export function recentFolders(sessions: Array<Pick<SessionSummary, "environment" | "projectDir" | "updatedAt">>, max = 5): string[] {
  const out = new Set<string>();
  for (const s of [...sessions].sort((a, b) => b.updatedAt - a.updatedAt)) {
    const env = envOfSession(s);
    if (env && !env.includes(".potion/chats")) out.add(env);
  }
  return [...out].slice(0, max);
}

/** Lo propuesto al abrir: el environment elegido en el selector o, si no, la carpeta más reciente. */
export function initialEnv(choice: string, recents: string[]): NewChatEnv {
  if (choice === ENV_NONE) return null;
  if (choice !== ENV_ALL) return { folder: choice };
  return recents[0] ? { folder: recents[0] } : null;
}

const listFolders = (path: string | null): Promise<FolderListing> => hubRequest<FolderListing>("fs.list", path ? { path } : {});

export function NewSession({ sessions, personas }: { sessions: SessionSummary[]; personas: PersonaRef[] }): ReactElement {
  const nav = useNavigate();
  const loc = useLocation();
  const choice = useEnvironment((s) => s.choice);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<{ text: string; retry: () => void } | null>(null);
  const client = useHub();
  const [models, setModels] = useState<ModelOption[]>([]);
  const [usage, setUsage] = useState<RuntimeUsage | null>(null);
  const quota: Quota | null = client.lastWelcome?.quota ?? null;

  const wanted = new URLSearchParams(loc.search).get("persona");
  const persona = personas.find((p) => p.id === wanted) ?? personas[0];
  const runtime = persona?.runtime ?? "claude";

  // El pie, como en el chat: modelos para elegir y, sin cuota propia (opencode), su uso.
  useEffect(() => {
    let alive = true;
    void hubRequest<ModelOption[]>("models.list", {})
      .catch(() => [])
      .then((ms) => alive && setModels(Array.isArray(ms) ? ms : []));
    if (runtime !== "claude") {
      void hubRequest<RuntimeUsage | null>("runtime.usage", { runtime })
        .catch(() => null)
        .then((u) => alive && setUsage(u));
    }
    return () => {
      alive = false;
    };
  }, [runtime]);

  const start = useCallback(
    (personaId: string, projectDir: string | null, text: string, settings: NewChatSettings) => {
      setStarting(true);
      setError(null);
      hubRequest<SessionSummary>("session.start", {
        personaId,
        ...(projectDir ? { projectDir } : {}),
        model: settings.model,
        ...(settings.effort ? { effort: settings.effort } : {}),
        permissionMode: settings.permissionMode,
        title: text.split("\n")[0]!.slice(0, 60),
        text,
      })
        .then((s) => {
          // La tienda aún no trae la recién creada (misma ruta, sin remontar):
          // se siembra para que el detalle abra directo, sin recarga.
          useSessions.setState((st) => ({ sessions: [s, ...st.sessions] }));
          nav(`/session/${s.id}`);
        })
        .catch((e: unknown) => {
          setStarting(false);
          setError({ text: e instanceof Error ? e.message : String(e), retry: () => start(personaId, projectDir, text, settings) });
        });
    },
    [nav],
  );

  if (!persona) {
    return (
      <main data-testid="session_detail">
        Session not found. <Link to="/" className="board-tile__title">Back</Link>
      </main>
    );
  }
  const recents = recentFolders(sessions);
  return (
    <NewChat
      key={persona.id}
      persona={persona}
      recents={recents}
      initial={initialEnv(choice, recents)}
      starting={starting}
      error={error}
      list={listFolders}
      models={models}
      quota={quota}
      usage={usage}
      onStart={(projectDir, text, settings) => start(persona.id, projectDir, text, settings)}
    />
  );
}
