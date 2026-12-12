// Mascotas de los asignados, solapadas, y sus nombres (BoardBits.Assignees):
// en el tile solo las mascotas (los nombres van al lector de pantalla); en el
// detalle, también los nombres. `states`: el estado vivo de alguna (el owner).
import type { ReactElement } from "react";
import { Mascot, type MascotState } from "../kit/mascot/Mascot.tsx";
import { personaLook } from "../kit/mascot/look.ts";
import type { PersonaSummary } from "./types.ts";

export function Assignees({
  ids,
  personas,
  showNames = true,
  states = {},
}: {
  ids: string[];
  personas: PersonaSummary[];
  showNames?: boolean;
  states?: Record<string, MascotState>;
}): ReactElement {
  const names = ids.map((id) => personas.find((p) => p.id === id)?.name ?? id).join(", ");
  return (
    <span className="board-assignees" data-testid="card_assignees" aria-label={showNames ? undefined : names}>
      {ids.length > 0 && (
        <span className="board-assignees__mascots" aria-hidden={showNames ? undefined : true}>
          {ids.map((id) => {
            const p = personas.find((x) => x.id === id);
            const look = personaLook(p ?? { id });
            return <Mascot key={id} {...look} state={states[id] ?? "idle"} size={22} label={p?.name ?? id} />;
          })}
        </span>
      )}
      {(showNames || ids.length === 0) && <span className="board-assignees__names">{ids.length === 0 ? "Unassigned" : names}</span>}
    </span>
  );
}

/** Estado de la mascota del owner según su sesión (SessionState → MascotState). */
export function ownerMascot(state: string | undefined): MascotState {
  switch (state) {
    case "running":
    case "starting":
    case "waiting_permission":
    case "error":
      return state;
    case "stopped":
      return "sleeping";
    default:
      return "idle";
  }
}
