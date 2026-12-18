// Lo que la sesión te pide en el chat (tarjeta-de-peticion.md, clarify.md):
// sus sets de preguntas y sus permisos pendientes, vivos por WS
// (`questions.changed`, `permission.requested` / `permission.resolved`).
// También los permisos de sus hilos (agentes que lanzó): el chat del que los
// lanzó los enseña para que se respondan sin ir a buscarlos.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useHub } from "../client/context.tsx";
import { hubRequest } from "../client/hub-request.ts";
import type { PermissionDecision, PermissionRequest, QuestionAnswer, QuestionSet } from "../requests/types.ts";

export interface SessionRequests {
  questions: QuestionSet[];
  permissions: PermissionRequest[];
  /** Permisos que esperan en los hilos de esta sesión (`childIds`). */
  childPermissions: PermissionRequest[];
  answer: (setId: string, answers: Record<string, QuestionAnswer>) => void;
  respond: (requestId: string, decision: PermissionDecision, remember: boolean) => void;
}

export function useSessionRequests(sessionId: string, childIds: readonly string[] = []): SessionRequests {
  const client = useHub();
  const [questions, setQuestions] = useState<QuestionSet[]>([]);
  const [permissions, setPermissions] = useState<PermissionRequest[]>([]);

  const load = useCallback(() => {
    void hubRequest<QuestionSet[]>("questions.list", { sessionId })
      .then((qs) => setQuestions(Array.isArray(qs) ? qs : []))
      .catch(() => undefined);
    void hubRequest<PermissionRequest[]>("permissions.list", {})
      .then((ps) => setPermissions(Array.isArray(ps) ? ps : []))
      .catch(() => undefined);
  }, [sessionId]);

  useEffect(() => {
    setQuestions([]);
    setPermissions([]);
    load();
  }, [load]);

  useEffect(
    () =>
      client.subscribe((msg) => {
        if (msg.type === "welcome") load();
        if (msg.type === "questions.changed") {
          const set = msg.payload as QuestionSet;
          if (set.sessionId !== sessionId) return;
          setQuestions((cur) => [set, ...cur.filter((s) => s.id !== set.id)]);
        }
        if (msg.type === "permission.requested") {
          const p = msg.payload as PermissionRequest;
          setPermissions((cur) => [...cur.filter((x) => x.requestId !== p.requestId), p]);
        }
        if (msg.type === "permission.resolved") {
          const id = (msg.payload as { requestId: string }).requestId;
          setPermissions((cur) => cur.filter((x) => x.requestId !== id));
        }
      }),
    [client, sessionId, load],
  );

  // Mismas listas mientras no cambien: quien las tiene de dependencia (el scroll del Feed) no corre en cada render.
  const childKey = childIds.join("\n");
  const own = useMemo(() => permissions.filter((p) => p.sessionId === sessionId), [permissions, sessionId]);
  const children = useMemo(() => {
    const ids = new Set(childKey ? childKey.split("\n") : []);
    return permissions.filter((p) => p.sessionId !== sessionId && ids.has(p.sessionId));
  }, [permissions, sessionId, childKey]);

  return {
    questions,
    permissions: own,
    childPermissions: children,
    answer: (setId, answers) => {
      void hubRequest<QuestionSet>("questions.answer", { setId, answers })
        .then((set) => setQuestions((cur) => cur.map((s) => (s.id === set.id ? set : s))))
        .catch(() => undefined);
    },
    respond: (requestId, decision, remember) => {
      setPermissions((cur) => cur.filter((x) => x.requestId !== requestId));
      void hubRequest("permission.respond", { requestId, decision, remember }).catch(() => load());
    },
  };
}
