// Cargando web (componentes.md grupo 2: LoadingBox / kit::loading).
// Spinner con texto opcional y Skeleton para filas en carga. Estilo por clase.
import type { ReactElement } from "react";

export function Spinner({
  text,
  testid = "kit_spinner",
  className,
}: {
  text?: string;
  testid?: string;
  className?: string;
}): ReactElement {
  return (
    <div
      data-testid={testid}
      data-component="LoadingBox"
      role="status"
      aria-live="polite"
      className={["kit-spinner", className].filter(Boolean).join(" ")}
    >
      <span data-testid="kit_spinner_dot" className="kit-spinner__dot" aria-hidden="true" />
      {text && (
        <span data-testid="kit_spinner_text" className="kit-spinner__text">
          {text}
        </span>
      )}
    </div>
  );
}

export function Skeleton({
  lines = 3,
  testid = "kit_skeleton",
  className,
}: {
  lines?: number;
  testid?: string;
  className?: string;
}): ReactElement {
  return (
    <div data-testid={testid} data-component="Skeleton" aria-hidden="true" className={["kit-skeleton", className].filter(Boolean).join(" ")}>
      {Array.from({ length: Math.max(1, lines) }, (_, i) => (
        <span key={i} data-testid="kit_skeleton_line" className="kit-skeleton__line" />
      ))}
    </div>
  );
}
