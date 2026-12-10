// Tira del pipeline en la tarjeta (pipeline.md 1-12): 4 pasos a todo lo ancho,
// badge ↻n, tooltip con nombre+estado, actividad por paso. Las animaciones de
// una sola vez (Passed/Failed) se disparan solo al ver el cambio: el previve en
// un ref por tarjeta, no al abrir el tablero (decisión 0043).
import { useRef, type ReactElement } from "react";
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
  if (card.status === "backlog" && card.gateRun == null) return null;
  const steps = pipelineSteps(card);
  const states = steps.map((s) => s.state);
  const prev =
    prevRef.current?.id === card.id
      ? (prevRef.current.states.split(",") as StepState[])
      : null;
  prevRef.current = { id: card.id, states: states.join(",") };
  const n = retries(card);
  const level = retryLevel(n);
  return (
    <div data-testid={`pipeline_${card.id.slice(0, 8)}`} className="board-pipeline" role="group" aria-label="Pipeline">
      {steps.map((s) => (
        <button
          key={s.node}
          type="button"
          data-testid={`pipeline_step_${s.node}`}
          data-activity={stepActivity(card, s, sessions, prev)}
          data-state={s.state}
          title={stepTip(s.node, card)}
          aria-label={stepTip(s.node, card)}
          className={`board-pipeline__step board-pipeline__step--${s.state}`}
          onClick={s.node === "Build" ? onOpenBuild : onOpenDetail}
        >
          <span className="board-pipeline__dot" />
          <span className="board-pipeline__label">{s.node}</span>
        </button>
      ))}
      {level !== "none" && (
        <span
          data-testid="retries"
          title={`${n} reintentos`}
          className={`board-pipeline__retries board-pipeline__retries--${level}`}
        >
          ↻{n}
        </span>
      )}
    </div>
  );
}
