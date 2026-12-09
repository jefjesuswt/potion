// Aviso web (componentes.md grupo 2: Banner / kit::banner).
// El único banner del kit: Tone, icono, título, texto, acción, onDismiss.
// ConnectionBanner lo reutiliza para los estados de conexión.
// Estilo por clase; el test tag es libre.
import type { ReactElement, ReactNode } from "react";
import type { Tone } from "./Chip.tsx";

export function ErrorBanner({
  tone = "warn",
  icon,
  title,
  text,
  action,
  onDismiss,
  testid = "kit_banner",
  className,
}: {
  tone?: Tone;
  icon?: ReactNode;
  title: string;
  text?: string;
  action?: ReactNode;
  onDismiss?: () => void;
  testid?: string;
  className?: string;
}): ReactElement {
  return (
    <div
      data-testid={testid}
      data-component="Banner"
      data-tone={tone}
      role="alert"
      className={["kit-banner", `kit-banner--${tone}`, className].filter(Boolean).join(" ")}
    >
      {icon && (
        <span data-testid="kit_banner_icon" className="kit-banner__icon" aria-hidden="true">
          {icon}
        </span>
      )}
      <strong data-testid="kit_banner_title" className="kit-banner__title">
        {title}
      </strong>
      {text && (
        <span data-testid="kit_banner_text" className="kit-banner__text">
          {text}
        </span>
      )}
      {action && (
        <span data-testid="kit_banner_action" className="kit-banner__action">
          {action}
        </span>
      )}
      {onDismiss && (
        <button data-testid="kit_banner_dismiss" className="kit-banner__dismiss" type="button" aria-label="✕" onClick={onDismiss}>
          ✕
        </button>
      )}
    </div>
  );
}
