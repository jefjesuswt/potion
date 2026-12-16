// La shell del equipo del hub (ShellTerminal.kt): emulador, aviso con su acción
// y, en táctil, la barra de Esc/Tab/Ctrl/flechas.
import { useEffect, useRef, useState, type ReactElement } from "react";
import "./terminal.css";
import { useHub } from "../client/context.tsx";
import { hubRequest } from "../client/hub-request.ts";
import { Button } from "../kit/Button.tsx";
import { bannerText } from "../kit/ConnectionBanner.tsx";
import { Icon } from "../kit/Icon.tsx";
import { useConnection } from "../state/connection.ts";
import { EXTRA_KEYS, keySequence, withCtrl, type ExtraKey } from "./keys.ts";
import { ShellSession, type ShellState } from "./ShellSession.ts";
import { useXterm } from "./useXterm.ts";

export function ShellTerminal({ extraKeys }: { extraKeys: boolean }): ReactElement {
  const client = useHub();
  const status = useConnection();
  const connected = status.kind === "connected";
  const { host, term, failed, retry } = useXterm(false);
  const [session, setSession] = useState<ShellSession | null>(null);
  const [state, setState] = useState<ShellState>({ phase: "opening" });
  const [ctrl, setCtrl] = useState(false);
  const ctrlRef = useRef(ctrl);
  ctrlRef.current = ctrl;

  useEffect(() => {
    if (!term) return;
    const s = new ShellSession(term, hubRequest, (fn) => client.subscribe(fn), setState);
    const input = term.onData((d) => {
      s.send(ctrlRef.current ? withCtrl(d) : d);
      if (d.length === 1) setCtrl(false);
    });
    const size = term.onResize(() => s.resize());
    setSession(s);
    return () => {
      input.dispose();
      size.dispose();
      s.dispose();
      setSession(null);
    };
  }, [term, client]);

  useEffect(() => {
    if (!session) return;
    if (!connected) session.detach();
    // Una shell terminada se queda en pantalla hasta que pidas otra.
    else if (session.state.phase !== "ended") void session.attach();
  }, [session, connected]);

  // En táctil el foco abriría el teclado sin pedirlo.
  useEffect(() => {
    if (term && !extraKeys) term.focus();
  }, [term, extraKeys]);

  const press = (key: ExtraKey) => {
    const seq = keySequence(key, term?.modes.applicationCursorKeysMode ?? false, ctrl);
    if (seq === null) return setCtrl(!ctrl);
    session?.send(seq);
    setCtrl(false);
  };

  const offline = bannerText(status);
  const newShell = () => {
    void session?.attach();
    if (!extraKeys) term?.focus();
  };
  const notice = failed
    ? { text: "Couldn't load the terminal.", action: "Retry", run: retry }
    : offline
      ? { text: offline, action: "Retry", run: () => client.retryNow() }
      : state.phase === "error"
        ? { text: state.message, action: "Retry", run: newShell }
        : state.phase === "ended"
          ? { text: "Shell exited.", action: "New shell", run: newShell }
          : null;

  return (
    <div className="shell" data-phase={offline ? "offline" : state.phase}>
      <div className="shell__screen">
        <div ref={host} className="term" data-testid="shell_terminal" role="region" aria-label="Terminal" />
        {notice && (
          <div className="shell__notice" role="status" data-testid="terminal_notice">
            <span>{notice.text}</span>
            <Button variant="secondary" testid="terminal_restart" onClick={notice.run}>{notice.action}</Button>
          </div>
        )}
      </div>
      {extraKeys && (
        // Sin perder el foco de la terminal, o el teclado del sistema se cerraría.
        <div className="shell__keys" data-testid="terminal_keys" role="toolbar" aria-label="Terminal keys" onMouseDown={(e) => e.preventDefault()}>
          {EXTRA_KEYS.map((k) => (
            <button
              key={k.key}
              type="button"
              className="shell__key"
              data-testid={`key_${k.key}`}
              aria-label={k.name}
              aria-pressed={k.key === "Ctrl" ? ctrl : undefined}
              onClick={() => press(k.key)}
            >
              {k.label}
            </button>
          ))}
          <button type="button" className="shell__key" data-testid="key_Keyboard" aria-label="Show keyboard" onClick={() => term?.focus()}>
            <Icon name="keyboard" size={20} />
          </button>
        </div>
      )}
    </div>
  );
}
