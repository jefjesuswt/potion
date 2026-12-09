// Pastilla de estado/etiqueta + contador (componentes.md grupo 1:
// StatusPill Tone Neutral/Ok/Info/Warn/Err, tamaños Normal 10×4 / Small 8×2).
// `Chip` cubre estado y persona (la persona llega como texto + tono fijo).
import type { ReactElement } from "react";

export type Tone = "neutral" | "ok" | "info" | "warn" | "err";
export type ChipSize = "normal" | "small";

export function Chip({
  text,
  tone = "neutral",
  size = "normal",
  testid = "kit_chip",
}: {
  text: string;
  tone?: Tone;
  size?: ChipSize;
  testid?: string;
}): ReactElement {
  return (
    <span data-testid={testid} data-component="StatusPill" data-tone={tone} data-size={size}>
      {text}
    </span>
  );
}

export function Badge({
  count,
  testid = "kit_badge",
  label,
}: {
  count: number;
  testid?: string;
  label?: string;
}): ReactElement {
  const text = count > 99 ? "99+" : String(Math.max(0, count));
  return (
    <span data-testid={testid} data-component="Badge" aria-label={label ?? `${text} pendientes`}>
      {text}
    </span>
  );
}
