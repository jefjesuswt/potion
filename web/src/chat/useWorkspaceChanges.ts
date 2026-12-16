// Cambios de git de la carpeta de la sesión (`session.changes`): los usan el pie
// del compositor y el panel del agente.
import { useCallback, useEffect, useRef, useState } from "react";
import { hubRequest } from "../client/hub-request.ts";
import type { WorkspaceChanges } from "./chatTypes.ts";

export interface ChangesState {
  /** null: aún no han llegado (o `failed`). */
  changes: WorkspaceChanges | null;
  failed: boolean;
  reload: () => Promise<void>;
}

export function useWorkspaceChanges(sessionId: string): ChangesState {
  const [state, setState] = useState<{ changes: WorkspaceChanges | null; failed: boolean }>({ changes: null, failed: false });
  const current = useRef(sessionId);
  current.current = sessionId;

  const reload = useCallback(async () => {
    const next = await hubRequest<WorkspaceChanges>("session.changes", { sessionId }).then(
      (changes) => ({ changes, failed: false }),
      () => ({ changes: null, failed: true }),
    );
    // La respuesta de la sesión anterior no pisa a la que se está viendo.
    if (current.current === sessionId) setState(next);
  }, [sessionId]);

  useEffect(() => setState({ changes: null, failed: false }), [sessionId]);
  return { ...state, reload };
}
