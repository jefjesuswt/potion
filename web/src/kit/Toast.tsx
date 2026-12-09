// Toast con deshacer (p. ej. archivar tarjeta en lote con confirm + undo).
import type { ReactElement } from "react";

export function Toast({
  text,
  onUndo,
  undoLabel = "Undo",
  onDismiss,
  testid = "kit_toast",
}: {
  text: string;
  onUndo?: () => void;
  undoLabel?: string;
  onDismiss?: () => void;
  testid?: string;
}): ReactElement {
  return (
    <div data-testid={testid} data-component="Toast" role="status">
      <span data-testid="kit_toast_text">{text}</span>
      {onUndo && (
        <button data-testid="kit_toast_undo" type="button" onClick={onUndo}>
          {undoLabel}
        </button>
      )}
      {onDismiss && (
        <button data-testid="kit_toast_dismiss" type="button" aria-label="✕" onClick={onDismiss}>
          ✕
        </button>
      )}
    </div>
  );
}
