// Cargando web (componentes.md grupo 2: LoadingBox / kit::loading).
// Spinner con texto opcional y Skeleton para filas en carga.
import type { ReactElement } from "react";

export function Spinner({ text, testid = "kit_spinner" }: { text?: string; testid?: string }): ReactElement {
  return (
    <div data-testid={testid} data-component="LoadingBox" role="status" aria-live="polite">
      <span data-testid="kit_spinner_dot" aria-hidden="true" />
      {text && <span data-testid="kit_spinner_text">{text}</span>}
    </div>
  );
}

export function Skeleton({ lines = 3, testid = "kit_skeleton" }: { lines?: number; testid?: string }): ReactElement {
  return (
    <div data-testid={testid} data-component="Skeleton" aria-hidden="true">
      {Array.from({ length: Math.max(1, lines) }, (_, i) => (
        <span key={i} data-testid="kit_skeleton_line" />
      ))}
    </div>
  );
}
