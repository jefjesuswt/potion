// Historial de una rutina (rutinas.md, estado 8; RoutineRunsSection.kt): cada
// corrida con su estado, disparador, hora, duración y resumen; las perdidas
// también salen. Al pulsar una, se abre su sesión.
import type { ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import { Chip } from "../kit/Chip.tsx";
import { EmptyHint } from "../kit/EmptyState.tsx";
import { Icon } from "../kit/Icon.tsx";
import { IconButton } from "../kit/IconButton.tsx";
import { Spinner } from "../kit/Spinner.tsx";
import { runMeta, runStatusLabel, runStatusTone, runTitle } from "./routineText.ts";
import type { RoutineRun } from "./types.ts";

export function RoutineRuns({
  routineId,
  routineName,
  runs,
  loading,
  now,
  sessions,
  onClose,
}: {
  routineId: string;
  routineName: string;
  runs: RoutineRun[];
  loading: boolean;
  now: number;
  sessions: Array<{ id: string; title: string }>;
  onClose: () => void;
}): ReactElement {
  const navigate = useNavigate();
  return (
    <section className="rt-runs" data-testid={`routine_runs_${routineId}`} aria-label={`Run history of ${routineName}`}>
      <div className="rt-runs__head">
        <span className="rt-runs__title">Run history · {routineName}</span>
        <IconButton label="Close run history" size={28} testid={`routine_runs_close_${routineId}`} onClick={onClose}>
          <Icon name="close" size={14} />
        </IconButton>
      </div>
      {loading && runs.length === 0 ? (
        <div className="rt-runs__loading">
          <Spinner />
        </div>
      ) : runs.length === 0 ? (
        <EmptyHint text="No runs yet." testid="routine_runs_empty" />
      ) : (
        runs.map((run) => {
          const missed = run.status === "missed";
          const title = missed ? "Missed while the hub was off" : runTitle(run, sessions);
          const sessionId = run.sessionId;
          const open = sessionId ? () => navigate(`/session/${sessionId}`) : undefined;
          const subtitle = run.error ?? run.summary;
          return (
            <div
              key={run.id}
              data-testid={`routine_run_row_${run.id}`}
              className={missed ? "rt-run rt-run--missed" : "rt-run"}
              role={open ? "button" : "listitem"}
              tabIndex={open ? 0 : undefined}
              aria-label={open ? `Open session ${title}` : undefined}
              onClick={open}
              onKeyDown={open ? (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), open()) : undefined}
            >
              <Chip text={runStatusLabel(run.status)} tone={runStatusTone(run.status)} size="small" className="rt-state" />
              <span className="rt-run__body">
                <span className="rt-run__top">
                  <span className="rt-run__title">{title}</span>
                  <span className="rt-run__meta">{runMeta(run, now)}</span>
                </span>
                {subtitle && <span className={run.error ? "rt-run__sub rt-run__sub--err" : "rt-run__sub"}>{subtitle}</span>}
              </span>
            </div>
          );
        })
      )}
    </section>
  );
}
