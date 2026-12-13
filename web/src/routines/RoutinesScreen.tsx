// Pantalla de rutinas programadas (rutinas.md; RoutinesScreen.kt de Compose):
// lista con su horario y último estado, interruptor, lanzar ahora, historial
// debajo de su tarjeta y editor (hoja en el móvil, panel desde 840 px).
import { useEffect, useState, type ReactElement } from "react";
import { useHub } from "../client/context.tsx";
import { Button } from "../kit/Button.tsx";
import { EmptyState } from "../kit/EmptyState.tsx";
import { ErrorBanner } from "../kit/ErrorBanner.tsx";
import { ScreenHeader } from "../kit/ScreenHeader.tsx";
import { Spinner } from "../kit/Spinner.tsx";
import { useLoadSessions } from "../shell/useLoadSessions.ts";
import { useSessions } from "../sessions/store.ts";
import { useConnection } from "../state/connection.ts";
import { RoutineCard } from "./RoutineCard.tsx";
import { RoutineEditor } from "./RoutineEditor.tsx";
import { RoutineRuns } from "./RoutineRuns.tsx";
import { newRoutineDraft } from "./routineForm.ts";
import { useRoutines } from "./store.ts";
import { draftFromRoutine, type Routine, type RoutineDraft } from "./types.ts";
import "./routines.css";

export const ROUTINES_EMPTY_TITLE = "Schedule work for your team";
export const ROUTINES_EMPTY_TEXT =
  'A routine starts a session with a persona on its own: "every weekday at 9, check outdated dependencies and open a card if a major bump is pending". Create one with New routine.';

const message = (e: unknown, fallback: string): string => (e instanceof Error && e.message ? e.message : fallback);

/** Carga la lista al montar y al conectar, y escucha `routine.changed` / `routine.deleted`. */
function useLoadRoutines(): void {
  const client = useHub();
  const kind = useConnection((s) => s.kind);
  const { load, applyEvent } = useRoutines.getState();
  useEffect(() => client.subscribe((e) => applyEvent(e.type, e.payload)), [client, applyEvent]);
  useEffect(() => {
    if (kind === "connected" || !useRoutines.getState().loaded) void load();
  }, [kind, load]);
}

export function RoutinesScreen(): ReactElement {
  useLoadRoutines();
  useLoadSessions();
  const { routines, loaded, loadError, runs, save, remove, runNow, loadRuns } = useRoutines();
  const { personas, sessions } = useSessions();
  const [editing, setEditing] = useState<RoutineDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openRuns, setOpenRuns] = useState<string | null>(null);
  const [loadingRuns, setLoadingRuns] = useState(false);
  const now = Date.now();
  const byId = new Map(personas.map((p) => [p.id, p]));
  const recentFolders = [...new Set(sessions.filter((s) => s.projectDir).sort((a, b) => b.updatedAt - a.updatedAt).map((s) => s.projectDir))];

  const act = (p: Promise<unknown>, fallback: string, then?: () => void): void => {
    setError(null);
    p.then(then, (e) => setError(message(e, fallback)));
  };
  const openNew = (): void => {
    setError(null);
    setEditing(newRoutineDraft(personas[0]?.id ?? ""));
  };
  const toggleRuns = (id: string): void => {
    if (openRuns === id) return setOpenRuns(null);
    setOpenRuns(id);
    setLoadingRuns(true);
    act(
      loadRuns(id).finally(() => setLoadingRuns(false)),
      "Could not load run history.",
    );
  };
  const onToggle = (r: Routine, enabled: boolean): void => act(save({ ...draftFromRoutine(r), enabled }), "Could not update routine.");
  const onSave = (d: RoutineDraft): void => act(save(d), "Could not save routine.", () => setEditing(null));
  const onDelete = (id: string): void =>
    act(remove(id), "Could not delete routine.", () => {
      setEditing(null);
      if (openRuns === id) setOpenRuns(null);
    });

  return (
    <>
      <main data-testid="routines" className={editing ? "routines routines--editing" : "routines"}>
        <ScreenHeader
          title="Routines"
          back="/"
          backPhoneOnly
          actions={
            <Button variant="primary" testid="routine_new" onClick={openNew}>
              New routine
            </Button>
          }
        />
        {/* Con el editor abierto el error va dentro del editor (estado 9), no también aquí. */}
        {error && !editing && <ErrorBanner tone="err" title={error} testid="routines_error" onDismiss={() => setError(null)} />}
        {!loaded ? (
          <div className="rt-loading">
            <Spinner />
          </div>
        ) : loadError ? (
          <ErrorBanner tone="err" title="Could not load routines" text={loadError} testid="routines_error" />
        ) : routines.length === 0 ? (
          <EmptyState
            title={ROUTINES_EMPTY_TITLE}
            text={ROUTINES_EMPTY_TEXT}
            testid="routines_empty"
            actions={
              <Button variant="primary" testid="routines_empty_new" onClick={openNew}>
                New routine
              </Button>
            }
          />
        ) : (
          <div className="rt-list" data-testid="routines_list">
            {routines.map((r) => (
              <div key={r.id} className={openRuns === r.id ? "rt-list__item rt-list__item--open" : "rt-list__item"}>
                <RoutineCard
                  routine={r}
                  persona={byId.get(r.personaId)}
                  now={now}
                  historyOpen={openRuns === r.id}
                  onToggle={(on) => onToggle(r, on)}
                  onRunNow={() => act(runNow(r.id), "Could not run routine.")}
                  onEdit={() => (setError(null), setEditing(draftFromRoutine(r)))}
                  onHistory={() => toggleRuns(r.id)}
                />
                {/* El historial va justo debajo de su tarjeta, no al final de la lista. */}
                {openRuns === r.id && (
                  <RoutineRuns
                    routineId={r.id}
                    routineName={r.name}
                    runs={runs[r.id] ?? []}
                    loading={loadingRuns}
                    now={now}
                    sessions={sessions}
                    onClose={() => setOpenRuns(null)}
                  />
                )}
              </div>
            ))}
          </div>
        )}
      </main>
      {editing && (
        <RoutineEditor
          key={editing.id ?? "new"}
          draft={editing}
          personas={personas}
          recentFolders={recentFolders}
          hubError={error}
          onSave={onSave}
          onDelete={onDelete}
          onDismiss={() => setEditing(null)}
        />
      )}
    </>
  );
}
