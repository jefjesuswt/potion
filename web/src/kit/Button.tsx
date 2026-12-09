// Botón píldora web (componentes.md grupo 3: Primary/Secondary/Ghost/Danger).
// El estilo va por clase (`kit-button`), nunca por data-testid: las pantallas
// pueden poner su propio test tag sin perder el estilo. Sin lógica de red.
import type { ButtonHTMLAttributes, ReactElement, ReactNode } from "react";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

const LABEL: Record<ButtonVariant, string> = {
  primary: "PrimaryPill",
  secondary: "SecondaryPill",
  ghost: "Ghost",
  danger: "Danger",
};

export function Button({
  variant = "primary",
  disabled = false,
  testid,
  className,
  children,
  ...rest
}: {
  variant?: ButtonVariant;
  disabled?: boolean;
  testid?: string;
  className?: string;
  children: ReactNode;
} & ButtonHTMLAttributes<HTMLButtonElement>): ReactElement {
  const cls = ["kit-button", `kit-button--${variant}`, className].filter(Boolean).join(" ");
  return (
    <button
      type="button"
      className={cls}
      data-testid={testid ?? `kit_button_${variant}`}
      data-variant={variant}
      data-component={LABEL[variant]}
      disabled={disabled}
      aria-disabled={disabled}
      {...rest}
    >
      {children}
    </button>
  );
}
