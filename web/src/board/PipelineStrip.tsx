// Tira del pipeline en la tarjeta (pipeline.md 1-12, PipelineStrip.kt): los 4
// pasos en una fila a todo lo ancho, punto + nombre, unidos por una línea
// (verde tras un paso hecho), badge ↻n en pastilla y tooltip con nombre+estado.
// Las animaciones de una sola vez (Passed/Failed) se disparan solo al ver el
// cambio: el previo vive en un ref por tarjeta, no al abrir el tablero (0043).
import { Fragment, useRef, type ReactElement } from "react";
import { Chip } from "../kit/Chip.tsx";
import { pipelineSteps, retries, retryLevel, stepActivity, stepTip } from "./pipeline.ts";
import type { StepState } from "./pipeline.ts";
import type { Card, SessionSummary } from "./types.ts";
import "./board.css";

export function PipelineStrip({
  card,
  sessions,
  onOpenBuild,
  onOpenDetail,
}: {
  card: Card;
  sessions: SessionSummary[];
  onOpenBuild: () => void;
  onOpenDetail: () => void;
}): ReactElement | null {
  const prevRef = useRef<{ id: string; states: string } | null>(null);
  const n = retries(card);
  // Backlog sin empezar ni fallar: sin tira (estado 1). Ready sí la lleva.
  if (card.status === "backlog" && n === 0) return null;
  const steps = pipelineSteps(card);
  const states = steps.map((s) => s.state);
  const prev = prevRef.current?.id === card.id ? (prevRef.current.states.split(",") as StepState[]) : null;
  prevRef.current = { id: card.id, states: states.join(",") };
  const level = retryLevel(n);
  return (
    <div data-testid={`pipeline_${card.id.slice(0, 8)}`} className="board-pipeline" role="group" aria-label="Pipeline">
      {steps.map((s, i) => {
        const activity = stepActivity(card, s, sessions, prev);
        return (
          <Fragment key={s.node}>
            {i > 0 && <span className={steps[i - 1]!.state === "done" ? "board-pipeline__line board-pipeline__line--done" : "board-pipeline__line"} />}
            <button
              type="button"
              data-testid={`pipeline_step_${s.node.toLowerCase()}`}
              data-activity={activity}
              data-state={s.state}
              title={stepTip(s.node, card)}
              aria-label={stepTip(s.node, card)}
              className={`board-pipeline__step board-pipeline__step--${s.state}`}
              onClick={(e) => {
                e.stopPropagation();
                if (s.node === "Build") onOpenBuild();
                else onOpenDetail();
              }}
            >
              <span className="board-pipeline__dot" />
              <span className="board-pipeline__label">{s.node}</span>
            </button>
          </Fragment>
        );
      })}
      {level !== "none" && (
        <span title={`${n} retries`} aria-label={`${n} retries`} className="board-pipeline__retries">
          <Chip text={`↻${n}`} tone={level === "alert" ? "err" : "warn"} size="small" testid="retries" />
        </span>
      )}
    </div>
  );
}
