// Estado vacío + pista de una línea (componentes.md grupo 2:
// EmptyState grande y EmptyHint en `muted`). Estilo por clase.
import type { ReactElement, ReactNode } from "react";

export function EmptyState({
  title,
  text,
  actions,
  testid = "kit_empty_state",
  className,
}: {
  title: string;
  text?: string;
  actions?: ReactNode;
  testid?: string;
  className?: string;
}): ReactElement {
  return (
    <div data-testid={testid} data-component="EmptyState" className={["kit-empty", className].filter(Boolean).join(" ")}>
      <p data-testid="kit_empty_title" className="kit-empty__title">
        {title}
      </p>
      {text && (
        <p data-testid="kit_empty_text" className="kit-empty__text">
          {text}
        </p>
      )}
      {actions && (
        <div data-testid="kit_empty_actions" className="kit-empty__actions">
          {actions}
        </div>
      )}
    </div>
  );
}

export function EmptyHint({
  text,
  testid = "kit_empty_hint",
  className,
}: {
  text: string;
  testid?: string;
  className?: string;
}): ReactElement {
  return (
    <p data-testid={testid} data-component="EmptyHint" className={["kit-empty-hint", className].filter(Boolean).join(" ")}>
      {text}
    </p>
  );
}
