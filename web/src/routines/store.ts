// Estado de rutinas (un store por dominio): la lista de `routines.list`, el
// historial que se ha abierto y los eventos `routine.changed` / `routine.deleted`.
import { create } from "zustand";
import { hubRequest } from "../client/hub-request.ts";
import type { Routine, RoutineDraft, RoutineRun } from "./types.ts";

interface RoutinesState {
  routines: Routine[];
  loaded: boolean;
  /** Error de carga de la lista (no de una acción: esas las enseña la pantalla). */
  loadError: string | null;
  runs: Record<string, RoutineRun[]>;
  load: () => Promise<void>;
  applyEvent: (type: string, payload: unknown) => void;
  save: (draft: RoutineDraft) => Promise<Routine>;
  remove: (id: string) => Promise<void>;
  runNow: (id: string) => Promise<RoutineRun>;
  loadRuns: (id: string) => Promise<void>;
}

const byCreated = (a: Routine, b: Routine): number => a.createdAt - b.createdAt;

function upsert(list: Routine[], r: Routine): Routine[] {
  const i = list.findIndex((x) => x.id === r.id);
  return (i < 0 ? [...list, r] : list.map((x) => (x.id === r.id ? r : x))).sort(byCreated);
}

export const useRoutines = create<RoutinesState>((set) => ({
  routines: [],
  loaded: false,
  loadError: null,
  runs: {},
  async load() {
    try {
      const list = await hubRequest<Routine[]>("routines.list", {});
      set({ routines: (Array.isArray(list) ? list : []).sort(byCreated), loaded: true, loadError: null });
    } catch (e) {
      set({ loaded: true, loadError: e instanceof Error ? e.message : String(e) });
    }
  },
  applyEvent(type, payload) {
    if (type === "routine.changed") set((s) => ({ routines: upsert(s.routines, payload as Routine) }));
    else if (type === "routine.deleted") {
      const id = (payload as { routineId: string }).routineId;
      set((s) => ({ routines: s.routines.filter((r) => r.id !== id) }));
    }
  },
  async save(draft) {
    const r = await hubRequest<Routine>("routine.save", { routine: draft });
    set((s) => ({ routines: upsert(s.routines, r) }));
    return r;
  },
  async remove(id) {
    await hubRequest("routine.delete", { routineId: id });
    set((s) => ({ routines: s.routines.filter((r) => r.id !== id) }));
  },
  async runNow(id) {
    const run = await hubRequest<RoutineRun>("routine.run", { routineId: id });
    set((s) => ({ runs: { ...s.runs, [id]: [run, ...(s.runs[id] ?? []).filter((x) => x.id !== run.id)] } }));
    return run;
  },
  async loadRuns(id) {
    const runs = await hubRequest<RoutineRun[]>("routine.runs", { routineId: id, limit: 20 });
    set((s) => ({ runs: { ...s.runs, [id]: Array.isArray(runs) ? runs : [] } }));
  },
}));
