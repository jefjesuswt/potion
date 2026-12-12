// Mascota de una persona (como PersonaMascot de Compose): forma, color, estado,
// sombrero del rol y estrella del coordinador. SVG estático con la geometría del
// SPEC único (design/mascots) y una respiración CSS por estado; el movimiento se
// apaga con prefers-reduced-motion.
import type { CSSProperties, ReactElement } from "react";
import { SPEC, STAR, tierOf } from "./spec.ts";
import { HATS, type Hat } from "./outfit.ts";
import { HAT_ANCHORS } from "./anchors.gen.ts";

export type MascotState =
  | "sleeping"
  | "reading"
  | "idle"
  | "starting"
  | "running"
  | "waiting_permission"
  | "error"
  | "stopped"
  | "done";

type Eyes = "open" | "closed" | "happy" | "error";
interface Pose {
  tx?: number;
  ty?: number;
  sx?: number;
  sy?: number;
}

/** Ojos y postura por estado (MascotStates.kt / SPEC.states). */
const LOOK: Record<MascotState, { eyes: Eyes; pose?: Pose; turn?: number; label: string }> = {
  sleeping: { eyes: "closed", label: "Asleep" },
  reading: { eyes: "open", pose: { tx: -2.5, ty: 3, sy: 0.9 }, turn: -2, label: "Reading" },
  idle: { eyes: "open", label: "Idle" },
  starting: { eyes: "open", pose: { ty: 1.8, sy: 0.42 }, label: "Starting" },
  running: { eyes: "open", pose: { ty: 3.4, sy: 0.86 }, label: "Working" },
  waiting_permission: { eyes: "open", pose: { ty: -0.5, sx: 1.16, sy: 1.16 }, label: "Needs permission" },
  error: { eyes: "error", label: "Error" },
  stopped: { eyes: "closed", label: "Stopped" },
  done: { eyes: "happy", label: "Done" },
};

export function Mascot({
  shape,
  color,
  state = "idle",
  size = 44,
  hat = "none",
  primary = false,
  label,
  testid,
  className,
}: {
  shape: string;
  color: string;
  state?: MascotState;
  size?: number;
  hat?: Hat;
  primary?: boolean;
  label?: string;
  testid?: string;
  className?: string;
}): ReactElement {
  const sh = SPEC.shapes[shape] ?? SPEC.shapes.circle!;
  const shapeId = SPEC.shapes[shape] ? shape : "circle";
  const pal = SPEC.palette.find((p) => p.id === color) ?? SPEC.palette[0]!;
  const tier = tierOf(size);
  const look = LOOK[state];
  const E = SPEC.eye;
  const e = sh.eyes;
  const es = e.s * tier.eyeBoost;
  const g = e.gap / 2;
  const sw = E.stroke * tier.strokeBoost;
  const p = look.pose ?? {};
  const turn = look.turn ?? 0;
  const anchor = HAT_ANCHORS[shapeId];
  const style = {
    "--m-fill": pal.hex,
    "--m-eye": pal.eye,
    "--m-fill-d": pal.dark ?? pal.hex,
    "--m-eye-d": pal.eyeDark ?? pal.eye,
    "--m-oy": `${sh.origin}px`,
  } as CSSProperties;
  const pair = (d: (side: "L" | "R") => string) => (
    <>
      <g transform={`translate(${-g} 0)`}>
        <path d={d("L")} />
      </g>
      <g transform={`translate(${g} 0)`}>
        <path d={d("R")} />
      </g>
    </>
  );
  return (
    <svg
      className={["kit-mascot", className].filter(Boolean).join(" ")}
      data-testid={testid}
      data-component="Mascot"
      data-shape={shapeId}
      data-state={state}
      viewBox="0 0 100 100"
      width={size}
      height={size}
      role="img"
      aria-label={`${label ?? sh.name} — ${look.label}`}
      style={style}
    >
      {state === "waiting_permission" && (
        <circle className="kit-mascot__halo" cx={sh.halo.x} cy={sh.halo.y} r={sh.halo.r} strokeWidth={size <= 28 ? 5 : 3} />
      )}
      <g className={`kit-mascot__body kit-mascot__body--${state}`}>
        <path className="kit-mascot__shape" d={sh.d} />
        {sh.sat && <path className="kit-mascot__shape" d={sh.sat} />}
        {tier.shine &&
          (sh.shine.kind === "fill" ? (
            <path className="kit-mascot__shine kit-mascot__shine--fill" d={sh.shine.d} />
          ) : (
            <path className="kit-mascot__shine" d={sh.shine.d} strokeWidth={sh.shine.w} />
          ))}
        <g transform={`translate(${e.x + turn} ${e.y}) scale(${es})`}>
          <g transform={`translate(${p.tx ?? 0} ${p.ty ?? 0}) scale(${p.sx ?? 1} ${p.sy ?? 1})`}>
            {look.eyes === "open" && (
              <g className="kit-mascot__eyes-open">
                <ellipse cx={-g} cy={0} rx={E.rx} ry={E.ry} />
                <ellipse cx={g} cy={0} rx={E.rx} ry={E.ry} />
              </g>
            )}
            {look.eyes !== "open" && (
              <g className="kit-mascot__eyes-line" strokeWidth={sw}>
                {look.eyes === "closed" && pair(() => E.closed)}
                {look.eyes === "happy" && pair(() => E.happy)}
                {look.eyes === "error" && pair((s) => (s === "L" ? E.errorL : E.errorR))}
              </g>
            )}
          </g>
        </g>
        {hat !== "none" && anchor && (
          <g transform={`translate(${anchor.x + turn} ${anchor.y}) scale(${anchor.s})`} data-hat={hat}>
            {HATS[hat].map((l, i) =>
              l.stroke ? (
                <path key={i} d={l.d} fill="none" stroke={l.color} strokeWidth={l.stroke} strokeLinecap="round" strokeLinejoin="round" />
              ) : (
                <path key={i} d={l.d} fill={l.color} />
              ),
            )}
          </g>
        )}
      </g>
      {state === "waiting_permission" && (
        <g transform={`translate(${sh.cue.x} ${sh.cue.y}) scale(${tier.cueScale})`} data-badge="alert">
          <circle className="kit-mascot__alert" r={12.5} strokeWidth={3.5} />
          <path d="M0 -6V1" className="kit-mascot__bang" strokeWidth={3.6} strokeLinecap="round" />
          <circle cy={6} r={2} className="kit-mascot__bang-dot" />
        </g>
      )}
      {primary && (
        <g transform={`translate(83 84) scale(${tier.badgeScale})`} data-badge="primary">
          <circle className="kit-mascot__badge" r={12.5} strokeWidth={3.5} />
          <path d={STAR} transform="scale(1.12)" className="kit-mascot__star" />
        </g>
      )}
    </svg>
  );
}
