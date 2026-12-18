// Los permisos pendientes de un chat o un hilo (tarjeta-de-peticion.md, estados
// 3 y 4): una PermissionCard por petición, con la mascota de quien pide. Los
// de un hilo lanzado desde este chat llevan debajo del título en qué hilo esperan.
import type { ReactElement } from "react";
import { Mascot } from "../kit/mascot/Mascot.tsx";
import { personaLook, type PersonaLike } from "../kit/mascot/look.ts";
import { PermissionCard } from "./PermissionCard.tsx";
import type { PermissionDecision, PermissionRequest } from "./types.ts";

export function PermissionCards({
  permissions,
  personas,
  threadTitle,
  onRespond,
}: {
  permissions: PermissionRequest[];
  personas: (PersonaLike & { name: string })[];
  /** Título del hilo donde espera; sin él, la petición es de esta sesión. */
  threadTitle?: (sessionId: string) => string | undefined;
  onRespond: (requestId: string, decision: PermissionDecision, remember: boolean) => void;
}): ReactElement {
  return (
    <>
      {permissions.map((p) => {
        const persona = personas.find((x) => x.id === p.personaId) ?? { id: p.personaId, name: p.personaName ?? p.personaId };
        const thread = threadTitle?.(p.sessionId);
        return (
          <PermissionCard
            key={p.requestId}
            request={p}
            personaName={persona.name}
            subtitle={thread ? `In ${thread}` : undefined}
            leading={<Mascot {...personaLook(persona)} primary={false} state="waiting_permission" size={40} />}
            testid={`permission_card_${p.requestId}`}
            onRespond={(d, remember) => onRespond(p.requestId, d, remember)}
          />
        );
      })}
    </>
  );
}
