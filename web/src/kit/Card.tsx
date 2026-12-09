// Tarjeta interior web (componentes.md grupo 1: InsetCard / kit::card).
// color surface/surface2/surface3, radio, borde opcional, padding, onClick,
// selected. GroupCard es el caso por defecto (surface2 + borde).
// Estilo por clase; el test tag es libre.
import type { HTMLAttributes, ReactElement } from "react";

export type CardTone = "surface" | "surface2" | "surface3";

export function Card({
  tone = "surface2",
  selected = false,
  bordered = true,
  testid = "kit_card",
  className,
  onClick,
  ...rest
}: {
  tone?: CardTone;
  selected?: boolean;
  bordered?: boolean;
  testid?: string;
  className?: string;
} & HTMLAttributes<HTMLDivElement>): ReactElement {
  const clickable = typeof onClick === "function";
  const cls = [
    "kit-card",
    `kit-card--${tone}`,
    selected ? "kit-card--selected" : "",
    bordered ? "" : "kit-card--flat",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div
      data-testid={testid}
      data-component="InsetCard"
      data-tone={tone}
      data-selected={selected}
      data-bordered={bordered}
      className={cls}
      role={clickable ? "button" : undefined}
      tabIndex={clickable ? 0 : undefined}
      aria-pressed={clickable ? selected : undefined}
      onClick={onClick}
      onKeyDown={
        clickable
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") onClick?.(e as unknown as React.MouseEvent<HTMLDivElement>);
            }
          : undefined
      }
      {...rest}
    />
  );
}
