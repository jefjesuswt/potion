// El SPEC de las mascotas sale de una sola fuente: design/mascots/potion-mascots.js
// (el mismo del que se porta Compose, PORTING.md). Aquí solo se tipa lo que usa la web.
import "../../../../design/mascots/potion-mascots.js";

export interface ShapeSpec {
  name: string;
  d: string;
  sat?: string;
  origin: number;
  eyes: { x: number; y: number; gap: number; s: number };
  shine: { kind: "stroke" | "fill"; w?: number; d: string };
  cue: { x: number; y: number };
  halo: { x: number; y: number; r: number };
}
export interface PaletteEntry {
  id: string;
  hex: string;
  eye: string;
  dark?: string;
  eyeDark?: string;
}
export interface SizeTier {
  maxPx: number;
  eyeBoost: number;
  strokeBoost: number;
  cueScale: number;
  badgeScale: number;
  shine: boolean;
}
export interface MascotSpec {
  shapes: Record<string, ShapeSpec>;
  palette: PaletteEntry[];
  sizes: SizeTier[];
  eye: { rx: number; ry: number; stroke: number; closed: string; happy: string; errorL: string; errorR: string };
  ui: { alert: string; alertInk: string; star: string; badgeLight: string; badgeDark: string; stopGrayLight: string; stopGrayDark: string };
}

export const SPEC = (globalThis as unknown as { PotionMascots: { SPEC: MascotSpec } }).PotionMascots.SPEC;

/** Insignias: mismos trazos que el motor (BANG/STAR en potion-mascots.js). */
export const STAR =
  "M-0.45 -5.89Q0 -7 0.45 -5.89L1.63 -2.97Q1.82 -2.51 2.32 -2.47L5.46 -2.25Q6.66 -2.16 5.74 -1.39L3.33 0.64Q2.95 0.96 3.07 1.45L3.82 4.49Q4.11 5.66 3.09 5.03L0.42 3.36Q0 3.1 -0.42 3.36L-3.09 5.03Q-4.11 5.66 -3.82 4.49L-3.07 1.45Q-2.95 0.96 -3.33 0.64L-5.74 -1.39Q-6.66 -2.16 -5.46 -2.25L-2.32 -2.47Q-1.82 -2.51 -1.63 -2.97Z";

export function tierOf(size: number): SizeTier {
  return SPEC.sizes.find((t) => size <= t.maxPx) ?? SPEC.sizes[SPEC.sizes.length - 1]!;
}
