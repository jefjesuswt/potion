// Toast con deshacer (p. ej. archivar tarjeta en lote con confirm + undo).
// Estilo por clase; el test tag es libre.
import type { ReactElement } from "react";

export function Toast({
  text,
  onUndo,
  undoLabel = "Undo",
  onDismiss,
  testid = "kit_toast",
  className,
}: {
  text: string;
  onUndo?: () => void;
  undoLabel?: string;
  onDismiss?: () => void;
  testid?: string;
  className?: string;
}): ReactElement {
  return (
    <div data-testid={testid} data-component="Toast" role="status" className={["kit-toast", className].filter(Boolean).join(" ")}>
      <span data-testid="kit_toast_text" className="kit-toast__text">
        {text}
      </span>
      {onUndo && (
        <button data-testid="kit_toast_undo" className="kit-toast__undo" type="button" onClick={onUndo}>
          {undoLabel}
        </button>
      )}
      {onDismiss && (
        <button data-testid="kit_toast_dismiss" className="kit-toast__dismiss" type="button" aria-label="✕" onClick={onDismiss}>
          ✕
        </button>
      )}
    </div>
  );
}
