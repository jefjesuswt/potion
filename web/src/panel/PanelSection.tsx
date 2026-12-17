// Piezas del panel (PanelSection.kt): sección con título pequeño y un dato a la
// derecha, y fila con icono, texto y valor dentro de su tarjeta.
import type { ReactElement, ReactNode } from "react";
import { Button } from "../kit/Button.tsx";
import { EmptyHint } from "../kit/EmptyState.tsx";
import { Icon, type IconName } from "../kit/Icon.tsx";

export function PanelSection({ title, trailing, children }: { title: string; trailing?: string; children: ReactNode }): ReactElement {
  return (
    <section className="panel-section" aria-label={title}>
      <h3 className="panel-section__head">
        <span>{title}</span>
        {trailing && <span className="panel-section__trailing">{trailing}</span>}
      </h3>
      {children}
    </section>
  );
}

export function PanelCard({ children }: { children: ReactNode }): ReactElement {
  return <div className="panel-card">{children}</div>;
}

export function PanelRow({
  icon,
  label,
  detail,
  trailing,
  muted = false,
  testid,
  onClick,
}: {
  icon: IconName;
  label: string;
  detail?: string;
  trailing?: ReactNode;
  /** Estado vacío: texto apagado. */
  muted?: boolean;
  testid?: string;
  onClick?: () => void;
}): ReactElement {
  const body = (
    <>
      <Icon name={icon} size={18} />
      <span className="panel-row__body">
        <span className={muted ? "panel-row__label panel-row__label--muted" : "panel-row__label"}>{label}</span>
        {detail && <span className="panel-row__detail" title={detail}>{detail}</span>}
      </span>
      {trailing}
      {onClick && <Icon name="chevron-right" size={16} />}
    </>
  );
  return onClick ? (
    <button type="button" className="panel-row" data-testid={testid} onClick={onClick}>{body}</button>
  ) : (
    <div className="panel-row" data-testid={testid}>{body}</div>
  );
}

/** Un dato que no se pudo cargar, con «Retry». */
export function PanelError({ text, testid, onRetry }: { text: string; testid: string; onRetry: () => void }): ReactElement {
  return (
    <div className="panel-error">
      <EmptyHint text={text} />
      <Button variant="secondary" testid={testid} onClick={onRetry}>Retry</Button>
    </div>
  );
}

/** «+41 −3» en los colores del diff. */
export function DiffStats({ added, removed }: { added: number; removed: number }): ReactElement {
  return (
    <span className="panel-stats">
      {added > 0 && <span className="panel-stats__added">+{added}</span>}
      {removed > 0 && <span className="panel-stats__removed">−{removed}</span>}
    </span>
  );
}
