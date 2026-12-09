// Hoja inferior / modal web (componentes.md grupo 2: PotionSheet).
// En móvil es hoja inferior con ✕; en escritorio, diálogo centrado.
import type { ReactElement, ReactNode } from "react";

export function Sheet({
  title,
  onDismiss,
  testid = "kit_sheet",
  children,
}: {
  title: string;
  onDismiss: () => void;
  testid?: string;
  children: ReactNode;
}): ReactElement {
  return (
    <div data-testid={testid} data-component="PotionSheet" role="dialog" aria-modal="true" aria-label={title}>
      <div data-testid="kit_sheet_title">
        <span>{title}</span>
        <button data-testid="kit_sheet_close" type="button" aria-label="✕" title={title} onClick={onDismiss}>
          ✕
        </button>
      </div>
      <div data-testid="kit_sheet_body">{children}</div>
    </div>
  );
}
