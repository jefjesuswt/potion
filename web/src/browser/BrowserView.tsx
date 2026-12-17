// Pestaña Browser (BrowserView.kt, browser.md): el navegador que comparten el
// agente y el usuario. Lo que hace el agente se ve en vivo y se puede tocar.
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactElement } from "react";
import "./browser.css";
import { useHub } from "../client/context.tsx";
import { hubRequest } from "../client/hub-request.ts";
import { Button } from "../kit/Button.tsx";
import { ChipStrip } from "../kit/ChipStrip.tsx";
import { bannerText } from "../kit/ConnectionBanner.tsx";
import { EmptyHint } from "../kit/EmptyState.tsx";
import { Icon } from "../kit/Icon.tsx";
import { IconButton } from "../kit/IconButton.tsx";
import { ScreenNotice } from "../kit/ScreenNotice.tsx";
import { SegmentChip } from "../kit/SegmentChip.tsx";
import { useConnection } from "../state/connection.ts";
import { LiveScreen } from "./LiveScreen.tsx";
import { PageInput } from "./pageInput.ts";
import type { BrowserState, BrowserTab } from "./types.ts";
import { useBrowser, type SharedBrowser } from "./useBrowser.ts";

const tabLabel = (t: BrowserTab): string => t.title.trim() || t.url;
/** Una frase no es una dirección; Chromium la aceptaría («half%20typed») y acabaría en una página de error. */
export const isAddress = (text: string): boolean => !/^([a-z][a-z0-9+.-]*:\/\/)?[^/?#]*\s/i.test(text);
const FIELD = { type: "text", autoCapitalize: "off", autoCorrect: "off", autoComplete: "off", spellCheck: false } as const;

export function BrowserView({ projectDir }: { projectDir: string }): ReactElement {
  const client = useHub();
  const status = useConnection();
  const browser = useBrowser(projectDir);
  const input = useMemo(() => new PageInput(projectDir, hubRequest), [projectDir]);
  if (!projectDir) return <EmptyHint text="This session has no project folder, so it has no browser." />;

  const connected = status.kind === "connected";
  const offline = bannerText(status);
  const notice = offline && <ScreenNotice testid="browser_notice" text={offline} action="Retry" actionTestid="browser_retry" onAction={() => client.retryNow()} />;
  const { state, error, track } = browser;
  if (!state?.running) {
    return (
      <div className="browser browser--off">
        {notice || <BrowserOff browser={browser} />}
      </div>
    );
  }
  const active = state.tabs.find((t) => t.targetId === state.activeTargetId);
  return (
    <div className="browser">
      <Toolbar projectDir={projectDir} url={active?.url ?? ""} targetId={active?.targetId} track={track} />
      {error && <p className="browser__error" role="alert" data-testid="browser_error">{error}</p>}
      {state.tabs.length > 1 && <PageTabs state={state} onSelect={(targetId) => void track(hubRequest("browser.selectTab", { projectDir, targetId }))} />}
      <div className="browser__screen">
        <LiveScreen projectDir={projectDir} input={input} connected={connected} label={active ? tabLabel(active) : "no page"} />
        {notice}
      </div>
      <TypeBar disabled={!connected} onSend={(text, enter) => track(input.type(text, enter))} />
    </div>
  );
}

/** Sin Chromium: el motivo, si se cayó o no está, y cómo abrirlo. */
export function BrowserOff({ browser: { state, error, starting, start } }: { browser: Pick<SharedBrowser, "state" | "error" | "starting" | "start"> }): ReactElement {
  // Manda el motivo del hub: una petición a medias falla después con el suyo, que no dice nada.
  const why = state?.error ?? error;
  if (!state && !why) return <p className="browser__off-text">Loading…</p>;
  return (
    <>
      <p className="browser__off-text" role={why ? "alert" : undefined} data-testid="browser_off">{why ?? "No browser open for this project."}</p>
      <Button testid="browser_start" disabled={starting} onClick={start}>{starting ? "Opening…" : "Open browser"}</Button>
    </>
  );
}

function Toolbar({ projectDir, url, targetId, track }: { projectDir: string; url: string; targetId?: string; track: SharedBrowser["track"] }): ReactElement {
  // Solo mientras escribes: el resto del tiempo manda la dirección de la página.
  const [draft, setDraft] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const going = useRef(false);
  // Una dirección que falló se queda para corregirla, hasta que la página cambie por otro lado.
  useEffect(() => {
    if (!going.current && document.activeElement !== field.current) setDraft(null);
  }, [url, targetId]);
  const history = (action: "back" | "forward" | "reload") => {
    setDraft(null);
    void track(hubRequest("browser.history", { projectDir, action }));
  };
  const go = async (e: FormEvent) => {
    e.preventDefault();
    const to = (draft ?? url).trim();
    if (!to) return;
    going.current = true;
    field.current?.blur();
    const ok = await track(isAddress(to) ? hubRequest("browser.navigate", { projectDir, url: to }) : Promise.reject(new Error("That isn't a web address.")));
    going.current = false;
    if (ok) setDraft(null);
  };
  return (
    <form className="browser__bar" onSubmit={(e) => void go(e)}>
      <IconButton label="Back" testid="browser_back" size={38} onClick={() => history("back")}><Icon name="back" /></IconButton>
      <IconButton label="Forward" testid="browser_forward" size={38} onClick={() => history("forward")}><Icon name="forward" /></IconButton>
      <IconButton label="Reload" testid="browser_reload" size={38} onClick={() => history("reload")}><Icon name="refresh" /></IconButton>
      <input
        {...FIELD}
        ref={field}
        className="browser__field"
        data-testid="browser_url"
        aria-label="Address"
        placeholder="Address"
        inputMode="url"
        enterKeyHint="go"
        value={draft ?? url}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={() => !going.current && setDraft(null)}
      />
    </form>
  );
}

export function PageTabs({ state, onSelect }: { state: BrowserState; onSelect: (targetId: string) => void }): ReactElement {
  return (
    <ChipStrip label="Browser tabs" testid="browser_tabs">
      {state.tabs.map((t) => (
        <SegmentChip key={t.targetId} role="tab" text={tabLabel(t)} testid={`browser_tab:${t.targetId}`} selected={t.targetId === state.activeTargetId} onClick={() => onSelect(t.targetId)} />
      ))}
    </ChipStrip>
  );
}

/** Escribir en la página: el teclado del móvil no llega a la imagen, así que el texto va por aquí. */
function TypeBar({ disabled, onSend }: { disabled: boolean; onSend: (text: string, enter: boolean) => Promise<boolean> }): ReactElement {
  const [text, setText] = useState("");
  const send = (enter: boolean) => {
    if (disabled) return;
    setText("");
    // Si no llegó, el texto vuelve al campo (salvo que ya haya otro).
    void onSend(text, enter).then((ok) => !ok && setText((cur) => cur || text));
  };
  return (
    <form
      className="browser__bar"
      onSubmit={(e) => {
        e.preventDefault();
        send(true);
      }}
    >
      <input {...FIELD} className="browser__field" data-testid="browser_type" aria-label="Type into the page" placeholder="Type into the page" enterKeyHint="go" value={text} onChange={(e) => setText(e.target.value)} />
      <Button variant="secondary" testid="browser_type_send" disabled={disabled || !text} onMouseDown={(e) => e.preventDefault()} onClick={() => send(false)}>Send</Button>
    </form>
  );
}
