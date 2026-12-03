import type { AutoAnswer } from "../permissions/permission-broker.ts";
import type { Routine } from "../protocol/index.ts";
import { routineAnswer } from "./routine-access.ts";

/**
 * Las corridas de una rutina no tienen a nadie delante: sus permisos los responde la política de la rutina.
 * Las demás sesiones (null) preguntan a la persona.
 */
export function routinePermissionPolicy(routines: { routineForSession(sessionId: string): Routine | null }): AutoAnswer {
  return (sessionId, ask) => {
    const r = routines.routineForSession(sessionId);
    return r ? routineAnswer(r.name, r.access, ask) : null;
  };
}
