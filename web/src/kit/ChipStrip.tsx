// Fila de píldoras de filtro con scroll horizontal (la Row de SegmentChip de
// LooseSessions.kt / AgentTasksScreen.kt): 16 de margen, 8 entre píldoras.
import type { ReactElement, ReactNode } from "react";

export function ChipStrip({ label, testid, children }: { label: string; testid?: string; children: ReactNode }): ReactElement {
  return (
    <div className="kit-chip-strip" role="tablist" aria-label={label} data-testid={testid}>
      {children}
    </div>
  );
}
