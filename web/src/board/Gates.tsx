// Gates en el detalle (gates.md): resumen, pasos con salida, re-run por gate,
// historial plegado, duración y commit probado (estado 11).
import { useState, type ReactElement } from "react";
import { useHub } from "../client/context.tsx";
import { gateDuration, gateSummary } from "./pipeline.ts";
import type { Card, GateRun } from "./types.ts";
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
  return (
    <section data-testid="gate_run" className="board-section" aria-label="Gates">
      <h3>Gates</h3>
      <ol className="board-gates">
        {run.steps.map((st) => (
          <GateStepRow key={st.name} cardId={card.id} step={st} running={run.status === "running"} onChanged={onChanged} />
        ))}
      </ol>
      {run.head && (
        <p data-testid="gate_head" className="board-muted">
          commit {run.head.slice(0, 8)}
          {run.dirty ? " + cambios sin confirmar" : ""}
        </p>
      )}
      {card.gateHistory && card.gateHistory.length > 0 && <GateHistory history={card.gateHistory} />}
    </section>
  );
}

function GateStepRow({
  cardId,
  step,
  running,
  onChanged,
}: {
  cardId: string;
  step: GateRun["steps"][number];
  running: boolean;
  onChanged: (c: Card) => void;
}): ReactElement {
  const hub = useHub();
  const [open, setOpen] = useState(step.status === "failed");
  const [msg, setMsg] = useState<string | null>(null);
  async function rerun(): Promise<void> {
    setMsg(null);
    try {
      const c = await hub.request<Card>("card.rerunGate", { cardId, gate: step.name });
      onChanged(c);
      setMsg(`Re-ran ${step.name}`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  }
  return (
    <li data-testid={`gate_step_${step.name}`} data-status={step.status} className="board-gate">
      <button type="button" className="board-gate__row" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className={`board-gate__dot board-gate__dot--${step.status}`} />
        <span className="board-gate__name">{step.name}</span>
        <span className="board-muted">{gateDuration(step.durationMs)}</span>
        {running && step.status === "running" && <span className="kit-spin" aria-hidden="true" />}
      </button>
      <span className="board-gate__actions">
        <button type="button" data-testid={`gate_rerun_${step.name}`} title={`Re-run ${step.name}`} onClick={rerun}>
          ↻
        </button>
      </span>
      {open && step.output && (
        <pre data-testid="gate_output" className="board-gate__output">
          {step.output}
        </pre>
      )}
      {msg && (
        <p data-testid="gate_notice" className="board-muted">
          {msg}
        </p>
      )}
    </li>
  );
}

function GateHistory({ history }: { history: GateRun[] }): ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <details data-testid="gate_history" open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary onClick={(e) => { e.preventDefault(); setOpen(!open); }}>
        Previous runs ({history.length})
      </summary>
      {open && (
        <ol className="board-gates">
          {history.map((r) => (
            <li key={r.startedAt} className="board-muted">
              {r.status} · {r.steps.filter((s) => s.status === "passed").length}/{r.steps.length} ·{" "}
              {new Date(r.startedAt).toLocaleString()}
              {r.only ? ` · only ${r.only}` : ""}
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}
