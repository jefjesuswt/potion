// Gates en el detalle (gates.md, GateRunView.kt): tarjeta «Gates ·
// deterministic» con el resumen en su color, una fila por gate (✓/✕/girando/
// pendiente, duración y re-run), la salida del que falló desplegada, el
// commit probado (estado 11) y las pasadas anteriores plegadas.
import { useState, type ReactElement } from "react";
import { useHub } from "../client/context.tsx";
import { Icon } from "../kit/Icon.tsx";
import { IconButton } from "../kit/IconButton.tsx";
import { GroupCard, SectionLabel } from "./CardSections.tsx";
import { ago } from "./loop.ts";
import { gateDuration, gateSummary } from "./pipeline.ts";
import type { Card, GateRun, GateStep } from "./types.ts";
import "./board.css";

export function GateSummaryLine({ card }: { card: Card }): ReactElement | null {
  const s = gateSummary(card);
  if (!s) return null;
  return (
    <span data-testid="gate_summary" className="board-gate-summary">
      {s}
    </span>
  );
}

export function GateRunCard({ card, onChanged }: { card: Card; onChanged: (c: Card) => void }): ReactElement | null {
  const run = card.gateRun;
  if (!run) return null;
  const summary = gateSummary(card) ?? "";
  return (
    <GroupCard testid="gate_run" className="board-group--rows">
      <div className="board-group__head board-group__head--pad">
        <SectionLabel>Gates · deterministic</SectionLabel>
        <span className={`board-gate-total board-gate-total--${run.status}`}>{run.only ? `Re-ran ${run.only} · ${summary}` : summary}</span>
      </div>
      <ol className="board-gates">
        {run.steps.map((st) => (
          <GateStepRow key={st.name} cardId={card.id} step={st} running={run.status === "running"} onChanged={onChanged} />
        ))}
      </ol>
      {run.head && (
        <p data-testid="gate_head" className="board-muted board-group__foot">
          commit {run.head.slice(0, 8)}
          {run.dirty ? " + uncommitted changes" : ""}
        </p>
      )}
    </GroupCard>
  );
}

function GateMark({ status }: { status: GateStep["status"] }): ReactElement {
  if (status === "running") return <span className="board-gate__spin" aria-label="running" />;
  if (status === "passed") return <span className="board-gate__mark board-gate__mark--ok" aria-label="passed"><Icon name="check" size={14} /></span>;
  if (status === "failed") return <span className="board-gate__mark board-gate__mark--err" aria-label="failed"><Icon name="close" size={14} /></span>;
  return <span className="board-gate__dot" aria-label="pending" />;
}

function GateStepRow({ cardId, step, running, onChanged }: { cardId: string; step: GateStep; running: boolean; onChanged: (c: Card) => void }): ReactElement {
  const hub = useHub();
  const [open, setOpen] = useState(step.status === "failed");
  const [msg, setMsg] = useState<string | null>(null);
  async function rerun(): Promise<void> {
    setMsg(null);
    try {
      onChanged(await hub.request<Card>("card.rerunGate", { cardId, gate: step.name }));
      setMsg(`Re-ran ${step.name}`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  }
  const canOpen = !!step.output;
  return (
    <li data-testid={`gate_step_${step.name}`} data-status={step.status} className="board-gate">
      <div className="board-gate__row">
        <button type="button" className="board-gate__main" disabled={!canOpen} onClick={() => setOpen(!open)} aria-expanded={canOpen ? open : undefined}>
          <GateMark status={step.status} />
          <span className={step.status === "pending" ? "board-gate__name board-gate__name--pending" : "board-gate__name"}>{step.name}</span>
          <span className="board-muted">{gateDuration(step.durationMs)}</span>
        </button>
        {!running && (
          <IconButton label={`Re-run ${step.name}`} size={28} testid={`gate_rerun_${step.name}`} onClick={() => void rerun()}>
            <Icon name="refresh" size={14} />
          </IconButton>
        )}
      </div>
      {open && step.output && (
        <pre data-testid="gate_output" className="board-gate__output">
          {step.output.trimEnd()}
        </pre>
      )}
      {msg && (
        <p data-testid="gate_notice" className="board-muted board-gate__notice">
          {msg}
        </p>
      )}
    </li>
  );
}

/** Pasadas anteriores (GateHistory.kt): plegadas, la más reciente arriba. */
export function GateHistory({ card, now }: { card: Card; now: number }): ReactElement | null {
  const [open, setOpen] = useState(false);
  const previous = (card.gateHistory ?? []).filter((r) => r.startedAt !== card.gateRun?.startedAt);
  if (previous.length === 0) return null;
  return (
    <div data-testid="gate_history" className="board-history">
      <button type="button" className="board-history__toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name={open ? "chevron-down" : "chevron-right"} size={14} />
        Previous runs ({previous.length})
      </button>
      {open && (
        <ol className="board-history__list">
          {[...previous].reverse().map((r: GateRun) => (
            <li key={r.startedAt}>
              <span className="board-history__dots" aria-hidden="true">
                {r.steps.map((s) => (
                  <span key={s.name} className={`board-history__dot board-history__dot--${s.status}`} />
                ))}
              </span>
              <span>
                {[ago(r.finishedAt ?? r.startedAt, now), r.only ? `only ${r.only}` : null, gateSummary({ gateRun: r } as Card)].filter(Boolean).join(" · ")}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
