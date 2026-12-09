// Fila de lista web (componentes.md grupo 1: ListRow / kit::list_row).
// inicio (mascota o icono), título, subtítulo opcional con su color, final,
// selected, onClick, densidad compact/normal/media, sangría.
import type { HTMLAttributes, ReactElement, ReactNode } from "react";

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
} & HTMLAttributes<HTMLDivElement>): ReactElement {
  const clickable = typeof onClick === "function";
  return (
    <div
      data-testid={testid}
      data-component="ListRow"
      data-selected={selected}
      data-density={density}
      role={clickable ? "button" : "listitem"}
      tabIndex={clickable ? 0 : undefined}
      aria-selected={selected}
      onClick={onClick}
      style={{ paddingLeft: 12 + indent }}
      {...rest}
    >
      {leading && (
        <span data-testid="kit_list_row_leading" aria-hidden="true">
          {leading}
        </span>
      )}
      <span data-testid="kit_list_row_body">
        <span data-testid="kit_list_row_title">{title}</span>
        {subtitle && (
          <span data-testid="kit_list_row_subtitle" data-tone={subtitleTone}>
            {subtitle}
          </span>
        )}
      </span>
      {trailing && <span data-testid="kit_list_row_trailing">{trailing}</span>}
    </div>
  );
}
