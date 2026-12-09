// Aviso web (componentes.md grupo 2: Banner / kit::banner).
// Reutiliza el estilo de ConnectionBanner para el tono warn. Tone, icono,
// título, texto, acción, onDismiss.
import type { ReactElement, ReactNode } from "react";
import type { Tone } from "./Chip.tsx";

export function ErrorBanner({
  tone = "warn",
  title,
  text,
  action,
  onDismiss,
  testid = "kit_banner",
}: {
  tone?: Tone;
  title: string;
  text?: string;
  action?: ReactNode;
  onDismiss?: () => void;
  testid?: string;
}): ReactElement {
  return (
    <div data-testid={testid} data-component="Banner" data-tone={tone} role="alert">
      <strong data-testid="kit_banner_title">{title}</strong>
      {text && <span data-testid="kit_banner_text">{text}</span>}
      {action && <span data-testid="kit_banner_action">{action}</span>}
      {onDismiss && (
        <button data-testid="kit_banner_dismiss" type="button" aria-label="✕" onClick={onDismiss}>
          ✕
        </button>
      )}
    </div>
  );
}
