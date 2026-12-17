// Hoja inferior / modal web (componentes.md grupo 2: PotionSheet).
// Overlay real: backdrop fijo que cierra al pulsar + Escape; en móvil (≤480px)
// la lámina sube desde abajo, en escritorio es un diálogo centrado.
// `trapFocus`: el foco entra en la hoja, no sale de ella y al cerrar vuelve a
// donde estaba. Es opcional porque la hoja del panel lleva una terminal dentro.
import { useEffect, type ReactElement, ReactNode } from "react";
import { useFocusTrap } from "./useFocusTrap.ts";

export function Sheet({
  title,
  onDismiss,
  testid = "kit_sheet",
  className,
  trapFocus = false,
  children,
}: {
  title: string;
  onDismiss: () => void;
  testid?: string;
  className?: string;
  trapFocus?: boolean;
  children: ReactNode;
}): ReactElement {
  const { panel, toFirst, toLast } = useFocusTrap(trapFocus);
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
        ref={panel}
        data-testid="kit_sheet_panel"
        className="kit-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={trapFocus ? -1 : undefined}
        onClick={(e) => e.stopPropagation()}
      >
        {trapFocus && <FocusGuard onFocus={toLast} />}
        <div data-testid="kit_sheet_title" className="kit-sheet__title">
          <span>{title}</span>
          <button data-testid="kit_sheet_close" className="kit-sheet__close" type="button" aria-label="✕" title={title} onClick={onDismiss}>
            ✕
          </button>
        </div>
        <div data-testid="kit_sheet_body" className="kit-sheet__body">
          {children}
        </div>
        {trapFocus && <FocusGuard onFocus={toFirst} />}
      </div>
    </div>
  );
}

/** Tope invisible del foco: al llegar con Tab, salta al otro extremo de la hoja. */
function FocusGuard({ onFocus }: { onFocus: () => void }): ReactElement {
  return <span data-focus-guard="" className="kit-sheet__guard" tabIndex={0} aria-hidden="true" onFocus={onFocus} />;
}
