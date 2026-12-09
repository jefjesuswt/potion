// Hoja inferior / modal web (componentes.md grupo 2: PotionSheet).
// Overlay real: backdrop fijo que cierra al pulsar + Escape; en móvil (≤480px)
// la lámina sube desde abajo, en escritorio es un diálogo centrado.
import { useEffect, type ReactElement, ReactNode } from "react";

export function Sheet({
  title,
  onDismiss,
  testid = "kit_sheet",
  className,
  children,
}: {
  title: string;
  onDismiss: () => void;
  testid?: string;
  className?: string;
  children: ReactNode;
}): ReactElement {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onDismiss();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onDismiss]);

  return (
    <div
      data-testid={testid}
      data-component="PotionSheet"
      className={["kit-sheet-backdrop", className].filter(Boolean).join(" ")}
      onClick={onDismiss}
    >
      <div
        data-testid="kit_sheet_panel"
        className="kit-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div data-testid="kit_sheet_title" className="kit-sheet__title">
          <span>{title}</span>
          <button data-testid="kit_sheet_close" className="kit-sheet__close" type="button" aria-label="✕" title={title} onClick={onDismiss}>
            ✕
          </button>
        </div>
        <div data-testid="kit_sheet_body" className="kit-sheet__body">
          {children}
        </div>
      </div>
    </div>
  );
}
