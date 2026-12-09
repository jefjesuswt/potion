// Botón píldora web (componentes.md grupo 3: Primary/Secondary/Ghost/Danger).
// Sin lógica de red: recibe texto + callbacks. Test tags: kit_button_<variant>.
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
  children,
  ...rest
}: {
  variant?: ButtonVariant;
  disabled?: boolean;
  testid?: string;
  children: ReactNode;
} & ButtonHTMLAttributes<HTMLButtonElement>): ReactElement {
  return (
    <button
      type="button"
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
