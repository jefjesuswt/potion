// Pastilla de estado/etiqueta + contador (componentes.md grupo 1:
// StatusPill Tone Neutral/Ok/Info/Warn/Err, tamaños Normal 10×4 / Small 8×2).
// `Chip` cubre estado y persona (la persona llega como texto + tono fijo).
// Estilo por clase; el test tag es libre.
import type { ReactElement } from "react";

export type Tone = "neutral" | "ok" | "info" | "warn" | "err";
export type ChipSize = "normal" | "small";

export function Chip({
  text,
  tone = "neutral",
  size = "normal",
  testid = "kit_chip",
  className,
}: {
  text: string;
  tone?: Tone;
  size?: ChipSize;
  testid?: string;
  className?: string;
}): ReactElement {
  const cls = ["kit-chip", `kit-chip--${tone}`, `kit-chip--${size}`, className].filter(Boolean).join(" ");
  return (
    <span data-testid={testid} data-component="StatusPill" data-tone={tone} data-size={size} className={cls}>
      {text}
    </span>
  );
}

export function Badge({
  count,
  testid = "kit_badge",
  label,
  className,
}: {
  count: number;
  testid?: string;
  label?: string;
  className?: string;
}): ReactElement {
  const text = count > 99 ? "99+" : String(Math.max(0, count));
  const cls = ["kit-badge", className].filter(Boolean).join(" ");
  return (
    <span data-testid={testid} data-component="Badge" className={cls} aria-label={label ?? `${text} pendientes`}>
      {text}
    </span>
  );
}
