// Recarga del store de sesiones (lo comparten las rutas y la barra lateral).
import { useEffect } from "react";
import { useConnection } from "../state/connection.ts";
import { useSessions } from "../sessions/store.ts";

/** Las rutas de sesiones recargan el store al montar y cuando el WS conecta
 * (en navegación directa el primer reload puede correr sin socket: reintenta
 * al conectar si la lista sigue vacía). */
export function useLoadSessions(): void {
  const reload = useSessions((s) => s.reload);
  const kind = useConnection((s) => s.kind);
  useEffect(() => {
    void reload();
  }, [reload]);
  useEffect(() => {
    if (kind === "connected" && useSessions.getState().sessions.length === 0) void reload();
  }, [kind, reload]);
}

