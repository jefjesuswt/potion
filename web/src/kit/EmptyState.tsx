// Estado vacío + pista de una línea (componentes.md grupo 2:
// EmptyState grande y EmptyHint en `muted`).
import type { ReactElement, ReactNode } from "react";

export function EmptyState({
  title,
  text,
  actions,
  testid = "kit_empty_state",
}: {
  title: string;
  text?: string;
  actions?: ReactNode;
  testid?: string;
}): ReactElement {
  return (
    <div data-testid={testid} data-component="EmptyState">
      <p data-testid="kit_empty_title">{title}</p>
      {text && <p data-testid="kit_empty_text">{text}</p>}
      {actions && <div data-testid="kit_empty_actions">{actions}</div>}
    </div>
  );
}

export function EmptyHint({ text, testid = "kit_empty_hint" }: { text: string; testid?: string }): ReactElement {
  return (
    <p data-testid={testid} data-component="EmptyHint">
      {text}
    </p>
  );
}
