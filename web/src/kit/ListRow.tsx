// Fila de lista web (componentes.md grupo 1: ListRow / kit::list_row).
// inicio (mascota o icono), título, subtítulo opcional con su color, final,
// selected, onClick, densidad compact/normal/media, sangría.
// Pulsable: role button + teclado (Enter/Espacio) + aria-pressed; si no,
// listitem sin atributos de selección (aria-selected no es válido aquí).
// Estilo por clase; el test tag es libre.
import type { HTMLAttributes, ReactElement, ReactNode } from "react";
import { clickOnKey } from "./a11y.ts";

export type Density = "compact" | "normal" | "media";

export function ListRow({
  leading,
  title,
  subtitle,
  subtitleTone = "muted",
  trailing,
  selected = false,
  density = "normal",
  indent = 0,
  testid = "kit_list_row",
  className,
  onClick,
  ...rest
}: {
  leading?: ReactNode;
  title: string;
  subtitle?: string;
  subtitleTone?: "muted" | "ok" | "info" | "warn" | "err";
  trailing?: ReactNode;
  selected?: boolean;
  density?: Density;
  indent?: number;
  testid?: string;
  className?: string;
} & HTMLAttributes<HTMLDivElement>): ReactElement {
  const clickable = typeof onClick === "function";
  const cls = ["kit-list-row", `kit-list-row--${density}`, selected ? "kit-list-row--selected" : "", className]
    .filter(Boolean)
    .join(" ");
  return (
    <div
      data-testid={testid}
      data-component="ListRow"
      data-selected={selected}
      data-density={density}
      className={cls}
      role={clickable ? "button" : "listitem"}
      tabIndex={clickable ? 0 : undefined}
      aria-pressed={clickable ? selected : undefined}
      onClick={onClick}
      onKeyDown={clickable ? (e) => clickOnKey(e, onClick ?? undefined) : undefined}
      style={{ paddingLeft: 12 + indent }}
      {...rest}
    >
      {leading && (
        <span data-testid="kit_list_row_leading" className="kit-list-row__leading" aria-hidden="true">
          {leading}
        </span>
      )}
      <span data-testid="kit_list_row_body" className="kit-list-row__body">
        <span data-testid="kit_list_row_title" className="kit-list-row__title">
          {title}
        </span>
        {subtitle && (
          <span data-testid="kit_list_row_subtitle" data-tone={subtitleTone} className={`kit-list-row__subtitle kit-list-row__subtitle--${subtitleTone}`}>
            {subtitle}
          </span>
        )}
      </span>
      {trailing && <span data-testid="kit_list_row_trailing" className="kit-list-row__trailing">{trailing}</span>}
    </div>
  );
}
