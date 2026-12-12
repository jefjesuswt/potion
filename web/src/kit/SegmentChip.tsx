// Píldora pulsable (SegmentChip.kt): estilos primary (elegida = primary), soft
// y outline; con icono delante y una pastilla de estado detrás (p. ej. «1 waiting»).
import type { ReactElement, ReactNode } from "react";

export function SegmentChip({
  text,
  selected = false,
  variant = "primary",
  leading,
  trailing,
  testid,
  role,
  onClick,
}: {
  text: string;
  selected?: boolean;
  variant?: "primary" | "soft" | "outline";
  leading?: ReactNode;
  trailing?: ReactNode;
  testid?: string;
  role?: "tab" | "button";
  onClick: () => void;
}): ReactElement {
  const cls = [
    "kit-seg-chip",
    `kit-seg-chip--${variant}`,
    selected ? "kit-seg-chip--selected" : "",
    leading ? "kit-seg-chip--leading" : "",
    trailing ? "kit-seg-chip--trailing" : "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <button
      type="button"
      role={role}
      aria-selected={role === "tab" ? selected : undefined}
      aria-pressed={role === "tab" ? undefined : selected}
      data-testid={testid}
      data-component="SegmentChip"
      className={cls}
      onClick={onClick}
    >
      {leading}
      <span className="kit-seg-chip__text">{text}</span>
      {trailing}
    </button>
  );
}
