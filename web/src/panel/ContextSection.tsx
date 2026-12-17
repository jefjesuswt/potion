// Contexto usado por la sesión (ContextBar de EnvironmentView.kt): en las
// pestañas Agent y Environment.
import type { ReactElement } from "react";
import { PanelCard, PanelRow, PanelSection } from "./PanelSection.tsx";

/** Ventana de contexto de referencia, la misma de Compose y GPUI. */
const CONTEXT_WINDOW_TOKENS = 200_000;

export function ContextSection({ tokens }: { tokens: number }): ReactElement {
  if (tokens === 0) {
    return (
      <PanelSection title="Context">
        <PanelCard><PanelRow icon="book" label="Measured when the first turn ends" muted /></PanelCard>
      </PanelSection>
    );
  }
  const pct = Math.min(100, Math.floor((tokens * 100) / CONTEXT_WINDOW_TOKENS));
  return (
    <PanelSection title="Context" trailing={`${Math.round(tokens / 1000)}k / ${CONTEXT_WINDOW_TOKENS / 1000}k tokens`}>
      <div className="panel-card panel-context" data-testid="agent_context">
        <span className="panel-context__pct">{pct} %</span>
        <span className="panel-context__track" role="progressbar" aria-label="Context used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          <span className="panel-context__fill" data-warn={pct > 80} style={{ width: `${Math.max(1, pct)}%` }} />
        </span>
      </div>
    </PanelSection>
  );
}
