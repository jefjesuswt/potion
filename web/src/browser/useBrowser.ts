// Estado del navegador compartido de un proyecto: se pide al entrar y al
// reconectar (sin arrancarlo) y sigue vivo con `browser.changed`.
import { useCallback, useEffect, useState } from "react";
import { useHub } from "../client/context.tsx";
import { hubRequest } from "../client/hub-request.ts";
import { useConnection } from "../state/connection.ts";
import { errorText, type BrowserState } from "./types.ts";

export interface SharedBrowser {
  state: BrowserState | null;
  /** Lo último que falló; null en cuanto algo sale bien. */
  error: string | null;
  starting: boolean;
  start: () => void;
  /** Apunta el error de una acción; resuelve a si salió bien. */
  track: (action: Promise<unknown>) => Promise<boolean>;
}

export function useBrowser(projectDir: string): SharedBrowser {
  const client = useHub();
  const connected = useConnection((s) => s.kind === "connected");
  const [state, setState] = useState<BrowserState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  const track = useCallback(async (action: Promise<unknown>) => {
    try {
      await action;
      setError(null);
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    }
  }, []);
  const open = useCallback((start: boolean) => track(hubRequest<BrowserState>("browser.open", { projectDir, start }).then(setState)), [projectDir, track]);

  useEffect(() => {
    if (connected && projectDir) void open(false);
  }, [connected, projectDir, open]);

  useEffect(
    () =>
      client.subscribe((msg) => {
        if (msg.type !== "browser.changed") return;
        const s = msg.payload as BrowserState;
        if (s.projectDir === projectDir) setState(s);
      }),
    [client, projectDir],
  );

  const start = () => {
    setStarting(true);
    void open(true).then(() => setStarting(false));
  };
  return { state, error, starting, start, track };
}
