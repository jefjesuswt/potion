// Botón de icono web (componentes.md grupo 1: IconAction / kit::icon_button).
// Tamaños 28/32/38/44, relleno Ghost/Surface/Primary, `active`.
import type { ButtonHTMLAttributes, ReactElement, ReactNode } from "react";

export type IconFill = "ghost" | "surface" | "primary";

export function IconButton({
  label,
  size = 32,
  fill = "ghost",
  active = false,
  testid = "kit_icon_button",
  children,
  ...rest
}: {
  label: string;
  size?: 28 | 32 | 38 | 44;
  fill?: IconFill;
  active?: boolean;
  testid?: string;
  children: ReactNode;
} & ButtonHTMLAttributes<HTMLButtonElement>): ReactElement {
  return (
    <button
      type="button"
      data-testid={testid}
      data-component="IconAction"
      aria-label={label}
      title={label}
      data-size={size}
      data-fill={fill}
      data-active={active}
      style={{ width: size, height: size }}
      {...rest}
    >
      <span aria-hidden="true">{children}</span>
    </button>
  );
}
