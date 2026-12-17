// Un dato del hub para una pestaña del panel: se pide al montar, al cambiar
// `payload` y al reconectar. `payload` null: no hay nada que pedir.
import { useCallback, useEffect, useRef, useState } from "react";
import { hubRequest } from "../client/hub-request.ts";
import type { ClientMessageType } from "../protocol/gen.ts";
import { useConnection } from "../state/connection.ts";

export interface HubLoad<T> {
  /** null: aún no ha llegado (o `failed`). */
  value: T | null;
  failed: boolean;
  reload: () => void;
}

export function useHubLoad<T>(type: ClientMessageType, payload: object | null): HubLoad<T> {
  const connected = useConnection((s) => s.kind === "connected");
  const key = payload && JSON.stringify(payload);
  const [state, setState] = useState<{ value: T | null; failed: boolean }>({ value: null, failed: false });
  const last = useRef(0);

  const reload = useCallback(() => {
    const ask = ++last.current;
    if (key === null) return;
    // Solo cuenta la última petición; la de antes no pisa lo que se está viendo.
    const done = (value: T | null, failed: boolean) => ask === last.current && setState({ value, failed });
    setState((s) => ({ ...s, failed: false }));
    hubRequest<T>(type, JSON.parse(key)).then((v) => done(v, false), () => done(null, true));
  }, [type, key]);

  useEffect(() => setState({ value: null, failed: false }), [type, key]);
  useEffect(() => {
    if (connected) reload();
    return () => void last.current++;
  }, [connected, reload]);
  return { ...state, reload };
}
