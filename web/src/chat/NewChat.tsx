// Nueva sesión con una persona (chat.md estado 4, NewChatScreen.kt): cabecera
// compacta con la mascota y «New session», bienvenida «What are we working on?»,
// dónde trabajar en tarjetas (carpetas recientes con nombre corto y ruta en gris,
// «No environment», «Browse folders…») y abajo el compositor del chat. La sesión
// se crea con el primer mensaje: `session.start` lleva la carpeta elegida o nada.
import { useCallback, useEffect, useState, type ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import { ErrorBanner } from "../kit/ErrorBanner.tsx";
import { Button } from "../kit/Button.tsx";
import { Icon } from "../kit/Icon.tsx";
import { IconButton } from "../kit/IconButton.tsx";
import { MenuOption } from "../kit/Menu.tsx";
import { Mascot } from "../kit/mascot/Mascot.tsx";
import { personaLook } from "../kit/mascot/look.ts";
import { roleLabel } from "../persona/types.ts";
import { displayEnv } from "../sessions/types.ts";
import { Composer } from "./Composer.tsx";
import { ComposerFooter } from "./ChatFooter.tsx";
import { FolderBrowser, type FolderListing } from "./FolderBrowser.tsx";
import { hubRequest } from "../client/hub-request.ts";
import type { ModelOption, PersonaRef, Quota, RuntimeUsage, SlashCommand } from "./chatTypes.ts";
import "./new-chat.css";

/** Lo elegido: una carpeta o ninguna («No environment»). */
export type NewChatEnv = { folder: string } | null;

/** Modelo, esfuerzo y modo de la sesión que se va a crear. */
export interface NewChatSettings {
  model: string;
  effort: string | null;
  permissionMode: string;
}

/** Los de la persona, salvo que se cambien en el pie (NewChatScreen.kt). */
export function personaSettings(p: PersonaRef): NewChatSettings {
  return { model: p.model ?? "opus", effort: p.effort ?? null, permissionMode: p.permissionMode ?? "default" };
}

/** Las carpetas del picker: las elegidas al explorar van primero (aún no son recientes) y se quedan. */
export function pickerFolders(browsed: string[], recents: string[]): string[] {
  return [...new Set([...browsed, ...recents])];
}

/** Ruta para leer: el home del usuario como «~». */
export function shortPath(path: string, home: string | null): string {
  return home && (path === home || path.startsWith(`${home}/`)) ? `~${path.slice(home.length)}` : path;
}

export function NewChat({
  persona,
  recents,
  initial,
  starting,
  error,
  list,
  models,
  quota,
  usage,
  onStart,
}: {
  persona: PersonaRef;
  recents: string[];
  /** Lo propuesto al abrir (selector-environment.md estado 7). */
  initial: NewChatEnv;
  /** `session.start` en vuelo: no se puede cambiar nada. */
  starting: boolean;
  error: { text: string; retry: () => void } | null;
  list: (path: string | null) => Promise<FolderListing>;
  models: ModelOption[];
  quota: Quota | null;
  usage: RuntimeUsage | null;
  onStart: (projectDir: string | null, text: string, settings: NewChatSettings) => void;
}): ReactElement {
  const nav = useNavigate();
  const [env, setEnv] = useState<NewChatEnv>(initial);
  const [browsing, setBrowsing] = useState(false);
  const [settings, setSettings] = useState<NewChatSettings>(() => personaSettings(persona));
  // El home del equipo del hub (fs.list sin ruta) para enseñar las rutas con «~».
  const [home, setHome] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    list(null)
      .then((l) => alive && setHome(l.home))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [list]);
  const look = personaLook(persona);
  const [browsed, setBrowsed] = useState<string[]>(() => (initial && !recents.includes(initial.folder) ? [initial.folder] : []));
  const folders = pickerFolders(browsed, recents);
  const closeBrowser = useCallback(() => setBrowsing(false), []);
  const loadCommands = useCallback(
    () => hubRequest<SlashCommand[]>("runtime.commands", { runtime: persona.runtime ?? "claude", projectDir: env?.folder ?? "" }),
    [persona.runtime, env?.folder],
  );

  return (
    <main data-testid="new_chat" className="new-chat" data-starting={starting}>
      <header className="chat-header new-chat__header" data-testid="new_chat_header">
        <IconButton label="Back" size={38} testid="screen_back" className="chat-header__back kit-phone-only" onClick={() => nav("/")}>
          <Icon name="back" size={20} />
        </IconButton>
        <Mascot {...look} size={28} testid={`mascot_${persona.id}`} label={persona.name} />
        <span className="chat-header__persona">{persona.name}</span>
        <span className="chat-header__slash" aria-hidden="true">/</span>
        <span className="new-chat__subtitle">New session</span>
      </header>

      <div className="new-chat__body">
        <div className="new-chat__welcome">
          <Mascot {...look} size={72} state={starting ? "starting" : "idle"} testid="new_chat_mascot" />
          <h2 className="new-chat__title">What are we working on?</h2>
          <p className="new-chat__lead" data-testid={starting ? "new_chat_starting" : "new_chat_lead"}>
            {starting
              ? `Starting ${persona.name}'s session…`
              : `${persona.name} · ${roleLabel(persona.role ?? "")}. Same memory as always, fresh context.`}
          </p>
          <div className="new-chat__picker" aria-disabled={starting}>
            <div className="new-chat__card" role="listbox" aria-label="Where to work">
              {folders.map((dir) => (
                <MenuOption
                  key={dir}
                  icon="folder"
                  label={displayEnv(dir)}
                  description={shortPath(dir, home)}
                  selected={env?.folder === dir}
                  disabled={starting}
                  testid="new_chat_folder"
                  onSelect={() => setEnv({ folder: dir })}
                />
              ))}
              <MenuOption
                icon="chat"
                label="No environment"
                description="Just chat; the session is still saved"
                selected={env === null}
                disabled={starting}
                testid="new_chat_no_env"
                onSelect={() => setEnv(null)}
              />
            </div>
            <div className="new-chat__card">
              <MenuOption icon="folder" label="Browse folders…" disabled={starting} testid="new_chat_browse_folder" onSelect={() => setBrowsing(true)} />
            </div>
          </div>
        </div>
      </div>

      <div className="new-chat__bottom">
        {error && (
          <ErrorBanner
            tone="err"
            title="Couldn't start the session"
            text={error.text}
            testid="new_chat_error"
            action={
              <Button variant="secondary" testid="new_chat_retry" onClick={error.retry}>
                Retry
              </Button>
            }
          />
        )}
        <Composer
          agentName={persona.name}
          live
          busy={false}
          capabilities={[]}
          disabled={starting}
          nodeSession={false}
          runtime={persona.runtime ?? "claude"}
          draft={`new-${persona.id}`}
          onSend={(text) => onStart(env?.folder ?? null, text, settings)}
          loadCommands={loadCommands}
          onInterrupt={() => {}}
          onUpload={() => Promise.reject(new Error("no session yet"))}
        />
        <ComposerFooter
          showEnv={false}
          changes={null}
          compact={false}
          settings={settings}
          models={models}
          runtime={persona.runtime ?? "claude"}
          quota={quota}
          usage={usage}
          onChange={(c) => setSettings((cur) => ({ ...cur, ...c }))}
        />
      </div>

      {browsing && (
        <FolderBrowser
          startPath={env?.folder ?? null}
          list={list}
          onDismiss={closeBrowser}
          onPick={(p) => {
            setBrowsing(false);
            setBrowsed((b) => [p, ...b.filter((x) => x !== p)]);
            setEnv({ folder: p });
          }}
        />
      )}
    </main>
  );
}
