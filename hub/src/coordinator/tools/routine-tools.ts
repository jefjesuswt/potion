import { ClientMessages, type Routine } from "../../protocol/index.ts";
import type { Dispatch, ToolDef } from "../hub-toolset.ts";

/** Herramientas MCP de rutinas programadas. */
export function routineTools(dispatch: Dispatch): ToolDef[] {
  return [
    {
      name: "routines_list",
      description: "Lista las rutinas programadas (opcionalmente de una persona).",
      group: "equipo",
      hint: "lista",
      input: ClientMessages["routines.list"].shape,
      run: async (a, _h, ctx) => ((await dispatch("routines.list", a, ctx)) as Routine[]).map((r) => ({ id: r.id, name: r.name, personaId: r.personaId, enabled: r.enabled, nextRunAt: r.nextRunAt, lastStatus: r.lastStatus })),
    },
    {
      name: "routine_save",
      description: "Crea o actualiza una rutina programada (daily, weekly o interval en minutos).",
      group: "equipo",
      hint: "crea/edita",
      input: ClientMessages["routine.save"].shape,
      run: (a, _h, ctx) => dispatch("routine.save", a, ctx),
    },
    {
      name: "routine_delete",
      description: "Borra una rutina programada y su historial.",
      group: "equipo",
      hint: "borra",
      input: ClientMessages["routine.delete"].shape,
      run: (a, _h, ctx) => dispatch("routine.delete", a, ctx),
    },
    {
      name: "routine_run",
      description: "Lanza ahora una rutina programada y devuelve su corrida.",
      group: "equipo",
      hint: "lanza",
      input: ClientMessages["routine.run"].shape,
      run: (a, _h, ctx) => dispatch("routine.run", a, ctx),
    },
  ];
}
