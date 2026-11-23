/*!
 * potion-mascots.js — Potion persona mascots (v0.2). No dependencies, no network.
 * Works as a classic <script src> (sets window.PotionMascots) or via `import "./potion-mascots.js"` (same global).
 *
 *   const m = PotionMascots.mount(el, { shape: "flask", color: "teal", state: "running", size: 40, primary: false, theme: "auto" });
 *   m.setState("waiting_permission"); m.setShape("gem"); m.setColor("berry"); m.setPrimary(true); m.destroy();
 *   <span data-mascot="flask" data-color="teal" data-state="running" data-size="40" data-primary></span>   (auto-mounted)
 *   PotionMascots.scan(root)  — mount declarative hosts added later. Changing their data-* attributes updates them live.
 *   PotionMascots.setReducedMotion(true | false | null)  — force on / force off / follow the OS.
 *
 * SPEC below is the single source of truth: CSS keyframes and per-state rules are generated from it at runtime,
 * and PORTING.md (for the Compose port) is generated from it by gen-porting.mjs.
 */
(function (global) {
"use strict";
const SPEC = /*SPEC-START*/{
  viewBox: [0, 0, 100, 100],

  /* Eyes. Each shape positions an eye PAIR: centre (x,y), centre-to-centre gap, scale s.
     Geometry below is per eye, in eye-local units (eye centre = 0,0), before scale s. */
  eye: {
    rx: 4.4, ry: 6.6,                       // open eye = filled ellipse
    stroke: 4.2,                            // stroke width for closed / happy / error eyes
    closed: "M-5 0.5Q0 3.5 5 0.5",          // stopped: gentle downward arc
    happy:  "M-5 2.5Q0 -4.5 5 2.5",         // done: ^ arc
    errorL: "M-3.5 -4.5L3 0L-3.5 4.5",      // error: >  (left eye)
    errorR: "M3.5 -4.5L-3 0L3.5 4.5",       // error: <  (right eye)
    sweat:  "M0 -5C2.6 -1.6 3.6 0.4 3.6 2A3.6 3.6 0 0 1 -3.6 2C-3.6 0.4 -2.6 -1.6 0 -5Z",
    glanceX: 4.5,                           // look-left / look-right offset (viewBox units)
  },

  /* Shapes. d = body silhouette (nonzero fill, may contain several sub-paths, all clockwise).
     sat = optional satellite part with its own bob. origin = y of the squash pivot (bottom of body, x = 50).
     emit = where "running" bubbles start. cue = centre of the alert badge / waiting dots / sparkles.
     halo = attention ring circle. sweat = sweat-drop centre (error). shine = glass highlight. */
  shapes: {
    flask: {
      name: "Flask", group: "potion",
      d: "M42 21H41.5A4.5 4.5 0 0 1 37 16.5A4.5 4.5 0 0 1 41.5 12H58.5A4.5 4.5 0 0 1 63 16.5A4.5 4.5 0 0 1 58.5 21H58V30Q58 33.5 60 34.7A30 30 0 1 1 40 34.7Q42 33.5 42 30Z",
      origin: 93, eyes: { x: 50, y: 66, gap: 18, s: 1 },
      shine: { kind: "stroke", w: 5, d: "M27.5 61A23 23 0 0 1 34 46" },
      emit: { x: 50, y: 10 }, cue: { x: 81, y: 22 }, halo: { x: 50, y: 58, r: 45 }, sweat: { x: 69, y: 50 },
    },
    drop: {
      name: "Drop", group: "potion",
      d: "M47.6 10.2Q50 6 52.4 10.2C61 24 80 41 80 63A30 30 0 0 1 20 63C20 41 39 24 47.6 10.2Z",
      origin: 93, eyes: { x: 50, y: 66, gap: 18, s: 1 },
      shine: { kind: "stroke", w: 5, d: "M27 63A23 23 0 0 1 32 48" },
      emit: { x: 50, y: 6 }, cue: { x: 80, y: 22 }, halo: { x: 50, y: 56, r: 45 }, sweat: { x: 68, y: 52 },
    },
    vial: {
      name: "Vial", group: "potion",
      d: "M32 26H31.5A5 5 0 0 1 26.5 21V19A5 5 0 0 1 31.5 14H68.5A5 5 0 0 1 73.5 19V21A5 5 0 0 1 68.5 26H68V72A18 18 0 0 1 32 72Z",
      origin: 90, eyes: { x: 50, y: 60, gap: 15, s: 0.95 },
      shine: { kind: "stroke", w: 4.5, d: "M39 34V47" },
      emit: { x: 50, y: 12 }, cue: { x: 85, y: 34 }, halo: { x: 50, y: 52, r: 45 }, sweat: { x: 61, y: 44 },
    },
    bubbles: {
      name: "Bubbles", group: "potion",
      d: "M46 26A33 33 0 1 1 46 92A33 33 0 1 1 46 26Z",
      sat: "M81 9A11.5 11.5 0 1 1 81 32A11.5 11.5 0 1 1 81 9Z",
      origin: 92, eyes: { x: 46, y: 62, gap: 18, s: 1 },
      shine: { kind: "stroke", w: 5, d: "M23.5 58A23 23 0 0 1 30 43" },
      emit: { x: 81, y: 6 }, cue: { x: 16, y: 18 }, halo: { x: 50, y: 56, r: 46 }, sweat: { x: 66, y: 46 },
    },
    slime: {
      name: "Slime", group: "potion",
      d: "M50 14C72 14 88 32 88 58C88 72 84 80 76 80C70 80 68 82 67 86C66 92 62 95 58.5 95C55 95 52 92 52 87C52 83 49 81 45 81C41 81 39 83 37 86C35.5 88.5 33 89.5 31 89.5C28 89.5 26 87 26 84C26 81 24 80 21 79C15 76 12 68 12 58C12 32 28 14 50 14Z",
      origin: 88, eyes: { x: 50, y: 54, gap: 19, s: 1 },
      shine: { kind: "stroke", w: 5, d: "M23 48A28 28 0 0 1 31 32" },
      emit: { x: 50, y: 12 }, cue: { x: 84, y: 18 }, halo: { x: 50, y: 54, r: 46 }, sweat: { x: 70, y: 40 },
    },
    gem: {
      name: "Gem", group: "potion",
      d: "M25.52 21.38Q30 16 37 16L63 16Q70 16 74.48 21.38L85.52 34.62Q90 40 85.73 45.55L55.49 84.87Q50 92 44.51 84.87L14.27 45.55Q10 40 14.48 34.62Z",
      origin: 90, eyes: { x: 50, y: 46, gap: 17, s: 1 },
      shine: { kind: "stroke", w: 5, d: "M23 36L30.5 27" },
      emit: { x: 50, y: 13 }, cue: { x: 85, y: 14 }, halo: { x: 50, y: 52, r: 46 }, sweat: { x: 68, y: 32 },
    },
    cauldron: {
      name: "Cauldron", group: "potion",
      d: "M17 40H83C83 67 70 86 50 86C30 86 17 67 17 40Z M17 30H83A7 7 0 0 1 83 44H17A7 7 0 0 1 17 30Z M30 78H34A4 4 0 0 1 38 82V88A4 4 0 0 1 34 92H30A4 4 0 0 1 26 88V82A4 4 0 0 1 30 78Z M66 78H70A4 4 0 0 1 74 82V88A4 4 0 0 1 70 92H66A4 4 0 0 1 62 88V82A4 4 0 0 1 66 78Z",
      origin: 92, eyes: { x: 50, y: 61, gap: 19, s: 1 },
      shine: { kind: "stroke", w: 5, d: "M25.5 53Q27 64 33 72" },
      emit: { x: 50, y: 27 }, cue: { x: 86, y: 18 }, halo: { x: 50, y: 60, r: 46 }, sweat: { x: 70, y: 52 },
    },
    shroom: {
      name: "Shroom", group: "potion",
      d: "M14 56C8 56 7.5 49 10 44C17 27 32 14 50 14C68 14 83 27 90 44C92.5 49 92 56 86 56Z M37 50H63C68 50 70 55 70 61V79C70 87 64 92 56 92H44C36 92 30 87 30 79V61C30 55 32 50 37 50Z",
      origin: 92, eyes: { x: 50, y: 70, gap: 14.5, s: 0.88 },
      shine: { kind: "fill", d: "M27.5 37A4.5 4.5 0 1 0 36.5 37A4.5 4.5 0 1 0 27.5 37Z M45 25A3.5 3.5 0 1 0 52 25A3.5 3.5 0 1 0 45 25Z M64 34A3 3 0 1 0 70 34A3 3 0 1 0 64 34Z" },
      emit: { x: 50, y: 11 }, cue: { x: 86, y: 18 }, halo: { x: 50, y: 54, r: 46 }, sweat: { x: 63, y: 62 },
    },

    /* ── Classic geometric shapes ── */
    circle: {
      name: "Circle", group: "classic",
      d: "M12 54A38 38 0 1 1 88 54A38 38 0 1 1 12 54Z",
      origin: 92, eyes: { x: 50, y: 57, gap: 19, s: 1 },
      shine: { kind: "stroke", w: 5, d: "M21.5 51.5A29 29 0 0 1 29.7 32.4" },
      emit: { x: 50, y: 12 }, cue: { x: 84, y: 18 }, halo: { x: 50, y: 54, r: 46 }, sweat: { x: 70, y: 40 },
    },
    square: {
      name: "Square", group: "classic",
      d: "M32 20H68A18 18 0 0 1 86 38V74A18 18 0 0 1 68 92H32A18 18 0 0 1 14 74V38A18 18 0 0 1 32 20Z",
      origin: 92, eyes: { x: 50, y: 59, gap: 19, s: 1 },
      shine: { kind: "stroke", w: 5, d: "M24.5 52V42A12 12 0 0 1 32 31" },
      emit: { x: 50, y: 16 }, cue: { x: 86, y: 16 }, halo: { x: 50, y: 56, r: 47 }, sweat: { x: 72, y: 40 },
    },
    triangle: {
      name: "Triangle", group: "classic",
      d: "M43.71 21.38Q50 10 56.29 21.38L86.68 76.37Q92 86 81 86L19 86Q8 86 13.32 76.37Z",
      origin: 86, eyes: { x: 50, y: 64, gap: 16, s: 0.95 },
      shine: { kind: "stroke", w: 5, d: "M31 61L40 45" },
      emit: { x: 50, y: 11 }, cue: { x: 80, y: 24 }, halo: { x: 50, y: 58, r: 46 }, sweat: { x: 60, y: 48 },
    },
    hexagon: {
      name: "Hexagon", group: "classic",
      d: "M43.07 15Q50 11 56.93 15L78.58 27.5Q85.51 31.5 85.51 39.5L85.51 64.5Q85.51 72.5 78.58 76.5L56.93 89Q50 93 43.07 89L21.42 76.5Q14.49 72.5 14.49 64.5L14.49 39.5Q14.49 31.5 21.42 27.5Z",
      origin: 91, eyes: { x: 50, y: 56, gap: 19, s: 1 },
      shine: { kind: "stroke", w: 5, d: "M23 54V42" },
      emit: { x: 50, y: 10 }, cue: { x: 85, y: 16 }, halo: { x: 50, y: 52, r: 46 }, sweat: { x: 70, y: 40 },
    },
    pill: {
      name: "Pill", group: "classic",
      d: "M32 30H68A24 24 0 0 1 68 78H32A24 24 0 0 1 32 30Z",
      origin: 78, eyes: { x: 50, y: 55, gap: 19, s: 1 },
      shine: { kind: "stroke", w: 5, d: "M18.5 52A15 15 0 0 1 26 40" },
      emit: { x: 50, y: 26 }, cue: { x: 86, y: 24 }, halo: { x: 50, y: 54, r: 46 }, sweat: { x: 68, y: 44 },
    },
    star: {
      name: "Star", group: "classic",
      d: "M46.14 17.01Q50 10 53.86 17.01L62.66 32.96Q64.11 35.58 67.05 36.15L84.94 39.59Q92.8 41.09 87.33 46.93L74.88 60.23Q72.83 62.42 73.2 65.39L75.46 83.47Q76.45 91.41 69.21 88.01L52.72 80.27Q50 79 47.28 80.27L30.79 88.01Q23.55 91.41 24.54 83.47L26.8 65.39Q27.17 62.42 25.12 60.23L12.67 46.93Q7.2 41.09 15.06 39.59L32.95 36.15Q35.89 35.58 37.34 32.96Z",
      origin: 89, eyes: { x: 50, y: 58, gap: 15, s: 0.9 },
      shine: { kind: "stroke", w: 4.5, d: "M45.5 24L41.5 31.5" },
      emit: { x: 50, y: 8 }, cue: { x: 84, y: 16 }, halo: { x: 50, y: 54, r: 46 }, sweat: { x: 61, y: 46 },
    },
    cloud: {
      name: "Cloud", group: "classic",
      d: "M28 50H72A18 18 0 0 1 72 86H28A18 18 0 0 1 28 50Z M14 50A20 20 0 1 1 54 50A20 20 0 1 1 14 50Z M37 42A25 25 0 1 1 87 42A25 25 0 1 1 37 42Z",
      origin: 86, eyes: { x: 50, y: 64, gap: 19, s: 1 },
      shine: { kind: "stroke", w: 5, d: "M20 50A14 14 0 0 1 27 38" },
      emit: { x: 62, y: 13 }, cue: { x: 88, y: 20 }, halo: { x: 50, y: 52, r: 46 }, sweat: { x: 76, y: 56 },
    },
    rhombus: {
      name: "Rhombus", group: "classic",
      d: "M42.22 15.78Q50 8 57.78 15.78L84.22 42.22Q92 50 84.22 57.78L57.78 84.22Q50 92 42.22 84.22L15.78 57.78Q8 50 15.78 42.22Z",
      origin: 88, eyes: { x: 50, y: 54, gap: 17, s: 1 },
      shine: { kind: "stroke", w: 5, d: "M21 44L30 35" },
      emit: { x: 50, y: 7 }, cue: { x: 82, y: 18 }, halo: { x: 50, y: 50, r: 46 }, sweat: { x: 64, y: 40 },
    },
  },

  /* Palette. hex = light theme fill; dark = dark-theme override (only Ink, which inverts). eye = eye colour. */
  palette: [
    { id: "ink",    name: "Ink",    hex: "#23262B", eye: "#FFFFFF", dark: "#E9E6DF", eyeDark: "#23262B" },
    { id: "slate",  name: "Slate",  hex: "#6E7480", eye: "#FFFFFF" },
    { id: "berry",  name: "Berry",  hex: "#E0444E", eye: "#FFFFFF" },
    { id: "ember",  name: "Ember",  hex: "#E5600F", eye: "#FFFFFF" },
    { id: "honey",  name: "Honey",  hex: "#BB8209", eye: "#FFFFFF" },
    { id: "moss",   name: "Moss",   hex: "#2F9E5F", eye: "#FFFFFF" },
    { id: "teal",   name: "Teal",   hex: "#11968A", eye: "#FFFFFF" },
    { id: "azure",  name: "Azure",  hex: "#1F7FE0", eye: "#FFFFFF" },
    { id: "violet", name: "Violet", hex: "#8B55D6", eye: "#FFFFFF" },
    { id: "orchid", name: "Orchid", hex: "#D23F94", eye: "#FFFFFF" },
  ],
  ui: { alert: "#FFC21A", alertInk: "#2B1D00", star: "#FFC21A", badgeLight: "#1C1D1F", badgeDark: "#ECEBE7",
        stopGrayLight: "#A4A8AF", stopGrayDark: "#5F646C",
        ringLight: "#FFFFFF", ringDark: "#1A1B1E" },  // badge ring = background behind the avatar; override with --pm-ring

  /* Size → amplitude. amp scales idle/working motion; ampA scales attention/one-shot motion. */
  sizes: [
    { maxPx: 28,  amp: 0.40, ampA: 0.85, eyeBoost: 1.18, strokeBoost: 1.2, cueScale: 1.40, badgeScale: 1.25, shine: false },
    { maxPx: 56,  amp: 0.65, ampA: 1.00, eyeBoost: 1.00, strokeBoost: 1.0, cueScale: 1.15, badgeScale: 1.10, shine: true },
    { maxPx: 1e9, amp: 1.00, ampA: 1.00, eyeBoost: 1.00, strokeBoost: 1.0, cueScale: 1.00, badgeScale: 1.00, shine: true },
  ],

  /* Easings as cubic-bezier control points (Compose: CubicBezierEasing(a,b,c,d)). */
  ease: {
    inOut:   [0.45, 0, 0.55, 1],
    out:     [0.22, 0.8, 0.3, 1],
    in:      [0.55, 0, 0.85, 0.35],
    backOut: [0.34, 1.56, 0.64, 1],
    linear:  [0, 0, 1, 1],
  },

  /* Animations. frames: [t (0..1), {tx,ty (viewBox units), r (deg), sx,sy or s (scale), o (opacity)}, easeToNext?]
     Unspecified transform fields = identity. If amp is set, tx/ty/r and (scale-1) are multiplied by that amplitude.
     Loops ("infinite") get per-instance tempo (0.9–1.1×) and a random phase so instances never sync. */
  anims: {
    bob:        { dur: 3400, ease: "inOut", iter: "infinite", amp: "amp",
                  frames: [[0, { ty: 0 }], [0.5, { ty: -2.4 }], [1, { ty: 0 }]] },
    breathe:    { dur: 4200, ease: "inOut", iter: "infinite", amp: "amp",
                  frames: [[0, { sx: 1, sy: 1 }], [0.5, { sx: 0.985, sy: 1.03 }], [1, { sx: 1, sy: 1 }]] },
    sway:       { dur: 5600, ease: "inOut", iter: "infinite", amp: "amp",
                  frames: [[0, { r: -3 }], [0.5, { r: 3 }], [1, { r: -3 }]] },
    doze:       { dur: 5600, ease: "inOut", iter: "infinite", amp: "amp",
                  frames: [[0, { sx: 1, sy: 1 }], [0.5, { sx: 1.02, sy: 0.97 }], [1, { sx: 1, sy: 1 }]] },
    busyBob:    { dur: 820, ease: "inOut", iter: "infinite", amp: "amp",
                  frames: [[0, { ty: 0 }], [0.5, { ty: -3.2 }], [1, { ty: 0 }]] },
    busySquash: { dur: 820, ease: "inOut", iter: "infinite", amp: "amp",
                  frames: [[0, { sx: 1.03, sy: 0.965 }], [0.5, { sx: 0.985, sy: 1.025 }], [1, { sx: 1.03, sy: 0.965 }]] },
    attnHop:    { dur: 1800, ease: "inOut", iter: "infinite", amp: "ampA",
                  frames: [[0, { ty: 0 }, "out"], [0.1, { ty: -9 }, "in"], [0.2, { ty: 0 }, "out"], [0.28, { ty: -4.5 }, "in"], [0.36, { ty: 0 }], [1, { ty: 0 }]] },
    attnSquash: { dur: 1800, ease: "inOut", iter: "infinite", amp: "ampA",
                  frames: [[0, { sx: 1, sy: 1 }], [0.1, { sx: 0.95, sy: 1.06 }], [0.2, { sx: 1.08, sy: 0.92 }], [0.24, { sx: 1, sy: 1 }], [0.28, { sx: 0.98, sy: 1.03 }], [0.36, { sx: 1.05, sy: 0.95 }], [0.42, { sx: 1, sy: 1 }], [1, { sx: 1, sy: 1 }]] },
    shake:      { dur: 560, ease: "inOut", iter: 1, amp: "ampA",
                  frames: [[0, { tx: 0 }], [0.14, { tx: -4.5 }], [0.3, { tx: 4.5 }], [0.46, { tx: -3.5 }], [0.62, { tx: 2.5 }], [0.8, { tx: -1.2 }], [1, { tx: 0 }]] },
    hop:        { dur: 760, ease: "inOut", iter: 1, amp: "ampA",
                  frames: [[0, { ty: 0 }], [0.12, { ty: 0 }, "out"], [0.42, { ty: -12 }, "in"], [0.7, { ty: 0 }, "out"], [0.84, { ty: -2.5 }, "in"], [1, { ty: 0 }]] },
    hopSquash:  { dur: 760, ease: "inOut", iter: 1, amp: "ampA",
                  frames: [[0, { sx: 1, sy: 1 }], [0.12, { sx: 1.09, sy: 0.9 }], [0.3, { sx: 0.94, sy: 1.08 }], [0.6, { sx: 1, sy: 1 }], [0.72, { sx: 1.08, sy: 0.91 }], [0.86, { sx: 0.98, sy: 1.02 }], [1, { sx: 1, sy: 1 }]] },
    blink:      { dur: 150, ease: "inOut", iter: 1, amp: null,
                  frames: [[0, { sy: 1 }], [0.45, { sy: 0.08 }], [0.6, { sy: 0.08 }], [1, { sy: 1 }]] },
    blinkSlow:  { dur: 440, ease: "inOut", iter: 1, amp: null,
                  frames: [[0, { sy: 1 }], [0.35, { sy: 0.06 }], [0.65, { sy: 0.06 }], [1, { sy: 1 }]] },
    sat:        { dur: 2600, ease: "inOut", iter: "infinite", amp: "amp",
                  frames: [[0, { ty: 0 }], [0.5, { ty: -3.5 }], [1, { ty: 0 }]] },
    halo:       { dur: 1800, ease: "out", iter: "infinite", amp: null,
                  frames: [[0, { s: 0.82, o: 0.55 }], [0.7, { s: 1.16, o: 0 }], [1, { s: 1.16, o: 0 }]] },
    rise:       { dur: 1500, ease: "out", iter: "infinite", amp: null,
                  frames: [[0, { ty: 0, s: 0.3, o: 0 }], [0.15, { ty: -2, s: 1, o: 0.9 }], [0.6, { tx: 1.5, ty: -12, s: 0.9, o: 0.7 }], [1, { tx: -1, ty: -22, s: 0.6, o: 0 }]] },
    dot:        { dur: 1200, ease: "inOut", iter: "infinite", amp: null,
                  frames: [[0, { s: 0.8, o: 0.25 }], [0.3, { s: 1.1, o: 1 }], [0.6, { s: 0.8, o: 0.25 }], [1, { s: 0.8, o: 0.25 }]] },
    pop:        { dur: 380, ease: "backOut", iter: 1, amp: null,
                  frames: [[0, { s: 0, o: 0 }], [1, { s: 1, o: 1 }]] },
    pulse:      { dur: 1800, ease: "inOut", iter: "infinite", amp: null,
                  frames: [[0, { s: 1 }], [0.1, { s: 1.18 }], [0.2, { s: 1 }], [0.28, { s: 1.1 }], [0.36, { s: 1 }], [1, { s: 1 }]] },
    sweat:      { dur: 2400, ease: "inOut", iter: "infinite", amp: null,
                  frames: [[0, { ty: -2, o: 0 }], [0.2, { ty: 0, o: 0.95 }], [0.8, { ty: 5, o: 0.9 }], [1, { ty: 7, o: 0 }]] },
    spark:      { dur: 900, ease: "out", iter: 1, amp: null,
                  frames: [[0, { s: 0, r: 0, o: 1 }], [0.45, { s: 1.1, r: 45, o: 1 }], [1, { s: 0, r: 90, o: 0 }]] },
  },

  /* Overlays: small glyphs that appear per state. stagger = delay between copies (ms). */
  overlays: {
    bubbles:  { anims: ["rise"], count: 3, stagger: 500,  sel: ".pm-bub" },
    dots:     { anims: ["dot"],  count: 3, stagger: 160,  sel: ".pm-dot" },
    alert:    { anims: ["pop", "pulse@380"], sel: ".pm-alert" },
    halo:     { anims: ["halo"], sel: ".pm-halo" },
    sweat:    { anims: ["sweat"], sel: ".pm-sweat" },
    sparkles: { anims: ["spark"], count: 2, stagger: 140, sel: ".pm-spark" },
  },

  /* States. layers: which anims run on hop / bob / breathe ("name@ms" = start after ms, no phase).
     eyes: open | closed | happy | error. pose: eye-pair transform (ty in eye units, sx/sy/s).
     blink: random interval [min,max] ms, which blink anim, chance of a double blink. glance: random interval or null.
     desat: blend body toward stop-gray (0..1). */
  states: {
    idle:               { label: "Idle", cue: "Calm breathing, random blinks, glances around.",
                          layers: { bob: ["bob"], breathe: ["breathe"] }, eyes: "open", pose: null,
                          blink: { min: 2200, max: 5600, anim: "blink", double: 0.22 }, glance: { min: 3500, max: 9000, hold: [600, 1600] },
                          overlays: [] },
    starting:           { label: "Starting / queued", cue: "Sleepy half-closed eyes, slow sway, waiting dots.",
                          layers: { bob: ["sway"], breathe: ["doze"] }, eyes: "open", pose: { ty: 1.8, sx: 1, sy: 0.42 },
                          blink: { min: 3000, max: 6500, anim: "blinkSlow", double: 0 }, glance: null,
                          overlays: ["dots"] },
    running:            { label: "Running", cue: "Focused: eyes down on the work, quick busy bob, bubbles rising.",
                          layers: { bob: ["busyBob"], breathe: ["busySquash"] }, eyes: "open", pose: { ty: 3.4, sx: 1, sy: 0.86 },
                          blink: { min: 2800, max: 6500, anim: "blink", double: 0.1 }, glance: null,
                          overlays: ["bubbles"] },
    waiting_permission: { label: "Needs permission", cue: "Looks straight at you with wide eyes, hops twice, “!” badge and pulsing ring.",
                          layers: { hop: ["attnHop"], breathe: ["attnSquash"] }, eyes: "open", pose: { ty: -0.5, s: 1.16 },
                          blink: { min: 1600, max: 3800, anim: "blink", double: 0.35 }, glance: null,
                          overlays: ["halo", "alert"] },
    error:              { label: "Error", cue: "Squeezed >< eyes, one shake on entry, sweat drop.",
                          layers: { hop: ["shake"], breathe: ["breathe"] }, eyes: "error", pose: null,
                          blink: null, glance: null,
                          overlays: ["sweat"] },
    stopped:            { label: "Stopped", cue: "Eyes closed, colour drained, perfectly still.",
                          layers: {}, eyes: "closed", pose: null, blink: null, glance: null, desat: 0.8,
                          overlays: [] },
    done:               { label: "Done", cue: "Happy ^^ squint, a little hop and sparkle, then calm.",
                          layers: { hop: ["hop"], breathe: ["hopSquash", "breathe@760"] }, eyes: "happy", pose: null,
                          blink: null, glance: { min: 4000, max: 9000, hold: [700, 1400] },
                          overlays: ["sparkles"] },
  },
  aliases: { queued: "starting", success: "done" },
}/*SPEC-END*/;

/* ═══════════════════════════ Engine ═══════════════════════════ */
const S = SPEC;
const SHAPE_IDS = Object.keys(S.shapes);
const STATE_IDS = Object.keys(S.states);
const PALETTE_IDS = S.palette.map(p => p.id);
const DEFAULTS = { shape: "flask", color: "ink", state: "idle", size: 40, primary: false, theme: "auto", label: "" };
const rand = (a, b) => a + Math.random() * (b - a);
const f = n => +(+n).toFixed(3);
const hasDOM = typeof document !== "undefined";

/* ── CSS: static runtime rules + keyframes/state rules generated from SPEC ──
   Layer tree (outer → inner), each layer owns exactly ONE transform role:
   svg.pm
     circle.pm-halo                         attention ring (behind)
     g.pm-hop      one-shots / attention hops / shake    pivot (50, origin)
       g.pm-bob    continuous bob / sway                 pivot (50, origin)
         g.pm-breathe  squash & stretch                  pivot (50, origin)
           path.pm-shape (+ .pm-sat)  .pm-shine
           g.pm-look  glance
             g (static: eye-pair translate + scale)
               g.pm-eyepose > g.pm-blink > g.pm-eyes-open (ellipses)
               g.pm-eyes-closed / -happy / -error (strokes, cross-faded)
           .pm-sweat
       overlays: .pm-bub ×3 @emit, .pm-dot ×3 / .pm-alert / .pm-spark ×2 @cue
       g.pm-primary (star badge) */
function themeVars(dark) {
  const u = S.ui;
  let v = S.palette.map(p => `--pm-c-${p.id}:${dark ? p.dark || p.hex : p.hex};--pm-e-${p.id}:${dark ? p.eyeDark || p.eye : p.eye};`).join("");
  v += `--pm-stop-gray:${dark ? u.stopGrayDark : u.stopGrayLight};--pm-badge:${dark ? u.badgeDark : u.badgeLight};--pm-ring-auto:${dark ? u.ringDark : u.ringLight};`;
  return v;
}
const easeCss = k => `cubic-bezier(${S.ease[k].join(",")})`;
function frameCss(A, p) {
  const usesT = A.frames.some(([, q]) => ["tx", "ty", "r", "s", "sx", "sy"].some(k => k in q));
  let out = "";
  if (usesT) {
    const a = A.amp ? `var(--pm-${A.amp})` : null;
    const len = (v, u) => a && v ? `calc(${v}${u} * ${a})` : `${v}${u}`;
    const sc = v => a && v !== 1 ? `calc(1 + ${f(v - 1)} * ${a})` : `${v}`;
    const sx = p.sx ?? p.s ?? 1, sy = p.sy ?? p.s ?? 1;
    out += `transform:translate(${len(p.tx || 0, "px")},${len(p.ty || 0, "px")}) rotate(${len(p.r || 0, "deg")}) scale(${sc(sx)},${sc(sy)});`;
  }
  if (p.o !== undefined) out += `opacity:${p.o};`;
  return out;
}
const kfName = n => `pm-${n}`;
function keyframes(name) {
  const A = S.anims[name];
  return `@keyframes ${kfName(name)}{` + A.frames.map(([t, p, e]) =>
    `${f(t * 100)}%{${frameCss(A, p)}${e ? `animation-timing-function:${easeCss(e)};` : ""}}`).join("") + "}";
}
/* "name" or "name@delayMs"; extra = stagger. Loops get per-instance tempo + phase unless explicitly delayed. */
function animDecl(spec, extra = 0) {
  const [name, at] = spec.split("@");
  const A = S.anims[name], loop = A.iter === "infinite";
  const dur = loop ? `calc(${A.dur}ms * var(--pm-tempo))` : `${A.dur}ms`;
  const fixed = (at ? +at : 0) + extra;
  const delay = loop && !at ? `calc(${fixed}ms - ${A.dur}ms * var(--pm-tempo) * var(--pm-phase))` : `${fixed}ms`;
  return `${kfName(name)} ${dur} ${easeCss(A.ease)} ${delay} ${loop ? "infinite" : 1} ${loop ? "none" : "both"}`;
}
function buildCSS() {
  const L = themeVars(false), D = themeVars(true), u = S.ui, gx = S.eye.glanceX;
  let css = `
:root{${L}--pm-alert:${u.alert};--pm-alert-ink:${u.alertInk};--pm-star:${u.star}}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){${D}}}
[data-theme="light"],.pm.pm-light{${L}}
[data-theme="dark"],.pm.pm-dark{${D}}
.pm{overflow:visible;display:inline-block;vertical-align:middle;flex:none;--pm-ring-c:var(--pm-ring,var(--pm-ring-auto))}
.pm-hop,.pm-bob,.pm-breathe{transform-box:view-box;transform-origin:var(--pm-ox) var(--pm-oy)}
.pm-sat,.pm-eyepose,.pm-blink,.pm-halo,.pm-bub,.pm-dot,.pm-alert,.pm-spark,.pm-sweat{transform-box:fill-box;transform-origin:center}
.pm-shape{fill:var(--pm-fill);transition:fill .45s}
.pm-shine{opacity:.3}
.pm-sm .pm-shine{display:none}
.pm-look{transition:transform .22s cubic-bezier(.3,.7,.4,1)}
.pm.pm-look-l .pm-look{transform:translateX(-${gx}px)}
.pm.pm-look-r .pm-look{transform:translateX(${gx}px)}
.pm-eyepose{transition:transform .28s cubic-bezier(.3,.7,.4,1)}
.pm-eyes-open,.pm-eyes-closed,.pm-eyes-happy,.pm-eyes-error{opacity:0;transition:opacity .14s}
.pm-eyes-open{fill:var(--pm-eye)}
.pm-eyes-closed,.pm-eyes-happy,.pm-eyes-error{fill:none;stroke:var(--pm-eye);stroke-linecap:round;stroke-linejoin:round}
.pm-halo,.pm-bub,.pm-dot,.pm-alert,.pm-spark,.pm-sweat{visibility:hidden}
.pm-halo{opacity:.35;fill:none;stroke:var(--pm-fill)}
.pm-bub,.pm-dot{fill:var(--pm-fill)}
.pm-dot{opacity:.7}
.pm-spark{fill:var(--pm-fill);opacity:0}
.pm-sweat{fill:var(--pm-eye);opacity:.9}
.pm-shine-s{fill:none;stroke:var(--pm-eye);stroke-linecap:round}
.pm-shine-f{fill:var(--pm-eye)}
.pm-alert-bg{fill:var(--pm-alert);stroke:var(--pm-ring-c)}
.pm-alert-bar{fill:none;stroke:var(--pm-alert-ink)}
.pm-alert-dot{fill:var(--pm-alert-ink)}
.pm-badge-bg{fill:var(--pm-badge);stroke:var(--pm-ring-c)}
.pm-badge-star{fill:var(--pm-star)}
.pm-primary{display:none}
.pm.pm-is-primary .pm-primary{display:inline}
.pm-off,.pm-off *{animation-play-state:paused!important}
.pm[data-state="stopped"] .pm-look{opacity:.85}
`;
  css += Object.keys(S.anims).map(keyframes).join("\n") + "\n";
  for (const [id, st] of Object.entries(S.states)) {
    const sel = `.pm[data-state="${id}"]`;
    const LAYER = { hop: ".pm-hop", bob: ".pm-bob", breathe: ".pm-breathe" };
    for (const [layer, list] of Object.entries(st.layers)) css += `${sel} ${LAYER[layer]}{animation:${list.map(x => animDecl(x)).join(",")}}\n`;
    css += `${sel} .pm-eyes-${st.eyes}{opacity:1}\n`;
    if (st.pose) {
      const p = st.pose, sx = p.sx ?? p.s ?? 1, sy = p.sy ?? p.s ?? 1;
      css += `${sel} .pm-eyepose{transform:translateY(${p.ty || 0}px) scale(${sx},${sy})}\n`;
    }
    if (st.desat) css += `${sel} .pm-shape{fill:color-mix(in oklab,var(--pm-fill),var(--pm-stop-gray) ${st.desat * 100}%)}\n`;
    if (id !== "stopped") css += `${sel} .pm-sat{animation:${animDecl("sat")}}\n`;
    for (const ov of st.overlays) {
      const O = S.overlays[ov];
      for (let i = 0; i < (O.count || 1); i++) {
        const s2 = O.count ? `${O.sel}${O.sel}-${i}` : O.sel;
        css += `${sel} ${s2}{visibility:visible;animation:${O.anims.map(a => animDecl(a, (O.stagger || 0) * i)).join(",")}}\n`;
      }
    }
  }
  for (const id of ["blink", "blinkSlow"]) css += `.pm.pm-${id === "blink" ? "blinking" : "blinking-slow"} .pm-blink{animation:${kfName(id)} ${S.anims[id].dur}ms ${easeCss(S.anims[id].ease)} 1 both}\n`;
  /* reduced motion: no movement, blink only; overlays become static glyphs */
  const rm = p => `${p} .pm *:not(.pm-blink){animation:none!important;transition:none!important}
${p} .pm .pm-bub-0{transform:translate(0,-6px)} ${p} .pm .pm-bub-1{transform:translate(0,-13px)} ${p} .pm .pm-bub-2{opacity:0}
${p} .pm .pm-dot{opacity:.8} ${p} .pm .pm-halo{opacity:.35} ${p} .pm .pm-spark{opacity:0}`;
  css += `@media (prefers-reduced-motion:reduce){${rm("html:not(.pm-motion)")}}\n${rm("html.pm-rm")}\n`;
  return css;
}
function injectCSS() {
  if (!hasDOM || document.getElementById("potion-mascots-css")) return;
  const el = document.createElement("style");
  el.id = "potion-mascots-css";
  el.textContent = buildCSS();
  (document.head || document.documentElement).appendChild(el);
}

/* ── Markup ── */
const BANG = `<path class="pm-alert-bar" d="M0 -6V1" stroke-width="3.6" stroke-linecap="round"/><circle class="pm-alert-dot" cy="6" r="2"/>`;
const SPARK = "M0 -6Q1 -1 6 0Q1 1 0 6Q-1 1 -6 0Q-1 -1 0 -6Z";
const STAR = "M-0.45 -5.89Q0 -7 0.45 -5.89L1.63 -2.97Q1.82 -2.51 2.32 -2.47L5.46 -2.25Q6.66 -2.16 5.74 -1.39L3.33 0.64Q2.95 0.96 3.07 1.45L3.82 4.49Q4.11 5.66 3.09 5.03L0.42 3.36Q0 3.1 -0.42 3.36L-3.09 5.03Q-4.11 5.66 -3.82 4.49L-3.07 1.45Q-2.95 0.96 -3.33 0.64L-5.74 -1.39Q-6.66 -2.16 -5.46 -2.25L-2.32 -2.47Q-1.82 -2.51 -1.63 -2.97Z";
const sizeTier = px => S.sizes.find(t => px <= t.maxPx);
const esc = s => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const normState = s => { const x = S.aliases[s] || s; return S.states[x] ? x : (warn(`unknown state "${s}"`), "idle"); };
const normShape = s => S.shapes[s] ? s : (warn(`unknown shape "${s}"`), DEFAULTS.shape);
const normColor = c => PALETTE_IDS.includes(c) ? c : (warn(`unknown color "${c}"`), DEFAULTS.color);
const warned = new Set();
function warn(m) { if (!warned.has(m)) { warned.add(m); console.warn("[PotionMascots] " + m); } }

function markup(o, phase = Math.random(), tempo = rand(0.9, 1.1)) {
  const shape = normShape(o.shape), color = normColor(o.color), st = normState(o.state);
  const size = +o.size || DEFAULTS.size;
  const sh = S.shapes[shape], E = S.eye, T = sizeTier(size);
  const e = sh.eyes, es = f(e.s * T.eyeBoost), g = e.gap / 2, sw = f(E.stroke * T.strokeBoost);
  const pair = inner => `<g transform="translate(${-g} 0)">${inner("L")}</g><g transform="translate(${g} 0)">${inner("R")}</g>`;
  const shine = sh.shine.kind === "fill"
    ? `<path class="pm-shine pm-shine-f" d="${sh.shine.d}"/>`
    : `<path class="pm-shine pm-shine-s" d="${sh.shine.d}" stroke-width="${sh.shine.w}"/>`;
  const cls = ["pm", size <= 28 && "pm-sm", o.primary && "pm-is-primary", o.theme === "light" && "pm-light", o.theme === "dark" && "pm-dark"].filter(Boolean).join(" ");
  const label = `${o.label || sh.name} — ${S.states[st].label}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" class="${cls}" viewBox="${S.viewBox.join(" ")}" width="${size}" height="${size}" data-shape="${shape}" data-color="${color}" data-state="${st}" role="img" aria-label="${esc(label)}" style="--pm-fill:var(--pm-c-${color});--pm-eye:var(--pm-e-${color});--pm-amp:${T.amp};--pm-ampA:${T.ampA};--pm-ox:50px;--pm-oy:${sh.origin}px;--pm-phase:${f(phase)};--pm-tempo:${f(tempo)}">
<circle class="pm-halo" cx="${sh.halo.x}" cy="${sh.halo.y}" r="${sh.halo.r}" stroke-width="${size <= 28 ? 5 : 3}"/>
<g class="pm-hop"><g class="pm-bob"><g class="pm-breathe">
<path class="pm-shape" d="${sh.d}"/>${sh.sat ? `<path class="pm-shape pm-sat" d="${sh.sat}"/>` : ""}
${shine}
<g class="pm-look"><g transform="translate(${e.x} ${e.y}) scale(${es})">
<g class="pm-eyepose"><g class="pm-blink"><g class="pm-eyes-open"><ellipse cx="${-g}" cy="0" rx="${E.rx}" ry="${E.ry}"/><ellipse cx="${g}" cy="0" rx="${E.rx}" ry="${E.ry}"/></g></g></g>
<g class="pm-eyes-closed" stroke-width="${sw}">${pair(() => `<path d="${E.closed}"/>`)}</g>
<g class="pm-eyes-happy" stroke-width="${sw}">${pair(() => `<path d="${E.happy}"/>`)}</g>
<g class="pm-eyes-error" stroke-width="${sw}">${pair(s => `<path d="${s === "L" ? E.errorL : E.errorR}"/>`)}</g>
</g></g>
<g transform="translate(${sh.sweat.x} ${sh.sweat.y})"><path class="pm-sweat" d="${E.sweat}"/></g>
</g></g>
<g transform="translate(${sh.emit.x} ${sh.emit.y}) scale(${T.cueScale})"><circle class="pm-bub pm-bub-0" cx="-3" cy="0" r="3.4"/><circle class="pm-bub pm-bub-1" cx="3.5" cy="0" r="2.5"/><circle class="pm-bub pm-bub-2" cx="0" cy="0" r="3"/></g>
<g transform="translate(${sh.cue.x} ${sh.cue.y}) scale(${T.cueScale})">
<circle class="pm-dot pm-dot-0" cx="-8.5" cy="0" r="3.8"/><circle class="pm-dot pm-dot-1" cx="0" cy="0" r="3.8"/><circle class="pm-dot pm-dot-2" cx="8.5" cy="0" r="3.8"/>
<path class="pm-spark pm-spark-0" d="${SPARK}"/><g transform="translate(-13 11) scale(.6)"><path class="pm-spark pm-spark-1" d="${SPARK}"/></g>
<g class="pm-alert"><circle class="pm-alert-bg" r="12.5" stroke-width="3.5"/>${BANG}</g>
</g>
<g class="pm-primary" transform="translate(83 84) scale(${T.badgeScale})"><circle class="pm-badge-bg" r="12.5" stroke-width="3.5"/><path class="pm-badge-star" d="${STAR}" transform="scale(1.12)"/></g>
</g></svg>`;
}

/* ── Life scheduler: one timer for every instance ── */
const live = new Set();
let timer = null, io = null;
const mqRM = hasDOM && window.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : null;
function reduced() {
  const c = document.documentElement.classList;
  return c.contains("pm-rm") || (!c.contains("pm-motion") && !!(mqRM && mqRM.matches));
}
function ensureRuntime() {
  injectCSS();
  if (!io && typeof IntersectionObserver !== "undefined") io = new IntersectionObserver(es => es.forEach(en => {
    const inst = en.target.__pm; if (!inst) return;
    inst.visible = en.isIntersecting; en.target.classList.toggle("pm-off", !en.isIntersecting);
  }), { rootMargin: "80px" });
  if (!timer) timer = setInterval(tick, 90);
}
function schedule(inst, now) {
  const st = S.states[inst.opts.state];
  inst.nextBlink = st.blink ? now + rand(st.blink.min, st.blink.max) * rand(0.5, 1) : Infinity;
  inst.nextGlance = st.glance ? now + rand(st.glance.min, st.glance.max) : Infinity;
}
function clearLife(inst) {
  inst.timers.forEach(clearTimeout); inst.timers = [];
  inst.el.classList.remove("pm-look-l", "pm-look-r", "pm-blinking", "pm-blinking-slow");
}
function blink(inst, slow) {
  const cls = slow ? "pm-blinking-slow" : "pm-blinking", d = S.anims[slow ? "blinkSlow" : "blink"].dur;
  inst.el.classList.add(cls);
  inst.timers.push(setTimeout(() => inst.el.classList.remove(cls), d + 20));
}
function glance(inst) {
  const st = S.states[inst.opts.state], dir = Math.random() < 0.5 ? "l" : "r", hold = rand(...st.glance.hold), el = inst.el;
  el.classList.add("pm-look-" + dir);
  inst.timers.push(setTimeout(() => {
    el.classList.remove("pm-look-" + dir);
    if (Math.random() < 0.3) {   // sometimes check the other side too
      el.classList.add("pm-look-" + (dir === "l" ? "r" : "l"));
      inst.timers.push(setTimeout(() => el.classList.remove("pm-look-l", "pm-look-r"), hold * 0.7));
    }
  }, hold));
}
function tick() {
  const now = performance.now(), rm = reduced();
  for (const inst of live) {
    if (!inst.el.isConnected) { if (!inst.host.isConnected) destroy(inst); continue; }
    const st = S.states[inst.opts.state];
    if (!inst.visible) {   // off-screen: keep clocks rolling so nothing fires in a burst on scroll-in
      if (now >= inst.nextBlink) inst.nextBlink = st.blink ? now + rand(st.blink.min, st.blink.max) : Infinity;
      if (now >= inst.nextGlance) inst.nextGlance = st.glance ? now + rand(st.glance.min, st.glance.max) : Infinity;
      continue;
    }
    if (now >= inst.nextBlink && st.blink) {
      const slow = st.blink.anim === "blinkSlow";
      blink(inst, slow);
      if (Math.random() < st.blink.double) inst.timers.push(setTimeout(() => blink(inst, slow), S.anims.blink.dur + 110));
      inst.nextBlink = now + rand(st.blink.min, st.blink.max);
    }
    if (now >= inst.nextGlance && st.glance) {
      if (!rm) glance(inst);
      inst.nextGlance = now + rand(st.glance.min, st.glance.max);
    }
  }
  if (!live.size) { clearInterval(timer); timer = null; }
}
function destroy(inst) {
  clearLife(inst);
  live.delete(inst);
  if (io) io.unobserve(inst.el);
  if (inst.mo) inst.mo.disconnect();
  inst.el.remove();
  if (inst.host.__pm === inst) delete inst.host.__pm;
}

/* ── Instances ── */
function render(inst) {
  const tpl = document.createElement("template");
  tpl.innerHTML = markup(inst.opts, inst.phase, inst.tempo).trim();
  const el = tpl.content.firstElementChild;
  el.__pm = inst;
  if (inst.el) { clearLife(inst); if (io) io.unobserve(inst.el); inst.el.replaceWith(el); }
  else inst.host.appendChild(el);
  inst.el = el;
  if (io) io.observe(el);
  schedule(inst, performance.now());
}
function makeHandle(inst) {
  const set = (k, v, rerender) => {
    if (inst.opts[k] === v) return handle;
    inst.opts[k] = v;
    if (inst.declarative) inst.syncAttr(k);
    rerender ? render(inst) : null;
    return handle;
  };
  const handle = {
    get el() { return inst.el; }, get host() { return inst.host; },
    get state() { return inst.opts.state; }, get options() { return { ...inst.opts }; },
    setState(s) {
      const st = normState(s);
      if (inst.opts.state === st) return handle;
      inst.opts.state = st;
      if (inst.declarative) inst.syncAttr("state");
      clearLife(inst);
      inst.el.dataset.state = st;
      inst.el.setAttribute("aria-label", `${inst.opts.label || S.shapes[inst.opts.shape].name} — ${S.states[st].label}`);
      schedule(inst, performance.now());
      return handle;
    },
    setColor(c) {
      c = normColor(c);
      if (inst.opts.color === c) return handle;
      inst.opts.color = c;
      if (inst.declarative) inst.syncAttr("color");
      inst.el.dataset.color = c;
      inst.el.style.setProperty("--pm-fill", `var(--pm-c-${c})`);
      inst.el.style.setProperty("--pm-eye", `var(--pm-e-${c})`);
      return handle;
    },
    setShape: s => set("shape", normShape(s), true),
    setSize: px => set("size", +px || DEFAULTS.size, true),
    setPrimary(b) { b = !!b; if (inst.opts.primary === b) return handle; inst.opts.primary = b; if (inst.declarative) inst.syncAttr("primary"); inst.el.classList.toggle("pm-is-primary", b); return handle; },
    setTheme(t) { t = t || "auto"; if (inst.opts.theme === t) return handle; inst.opts.theme = t; if (inst.declarative) inst.syncAttr("theme"); inst.el.classList.toggle("pm-light", t === "light"); inst.el.classList.toggle("pm-dark", t === "dark"); return handle; },
    destroy() { destroy(inst); },
  };
  return handle;
}
function mount(host, options = {}) {
  if (!hasDOM) throw new Error("PotionMascots.mount needs a DOM");
  if (typeof host === "string") host = document.querySelector(host);
  if (!host) throw new Error("PotionMascots.mount: no host element");
  ensureRuntime();
  const opts = { ...DEFAULTS, ...options };
  opts.shape = normShape(opts.shape); opts.color = normColor(opts.color); opts.state = normState(opts.state);
  opts.size = +opts.size || DEFAULTS.size; opts.primary = !!opts.primary;
  const inst = { host, opts, el: null, visible: true, timers: [], phase: Math.random(), tempo: rand(0.9, 1.1), nextBlink: 0, nextGlance: 0 };
  inst.handle = makeHandle(inst);
  render(inst);
  live.add(inst);
  return inst.handle;
}

/* ── Declarative: <span data-mascot="flask" data-color="teal" data-state="running" data-size="40" data-primary> ── */
const ATTR = { mascot: "shape", color: "color", state: "state", size: "size", primary: "primary", theme: "theme", label: "label" };
function readAttrs(host) {
  const d = host.dataset, o = {};
  if (d.mascot) o.shape = d.mascot;
  if (d.color) o.color = d.color;
  if (d.state) o.state = d.state;
  if (d.size) o.size = +d.size;
  if (d.theme) o.theme = d.theme;
  if (d.label) o.label = d.label;
  o.primary = "primary" in d && d.primary !== "false";
  return o;
}
function scan(root = hasDOM ? document : null) {
  if (!root) return [];
  const hosts = [...(root.matches && root.matches("[data-mascot]") ? [root] : []), ...root.querySelectorAll("[data-mascot]")];
  return hosts.filter(h => !h.__pmHost).map(host => {
    const handle = mount(host, readAttrs(host));
    const inst = [...live].find(i => i.handle === handle);
    host.__pmHost = handle;
    inst.declarative = true;
    inst.syncAttr = k => {   // reflect API changes back to the host's data-* (only when they differ, to avoid observer loops)
      const key = Object.keys(ATTR).find(a => ATTR[a] === k), v = inst.opts[k], name = "data-" + key;
      if (k === "primary") { if (v !== host.hasAttribute(name)) v ? host.setAttribute(name, "") : host.removeAttribute(name); }
      else if (host.getAttribute(name) !== String(v)) host.setAttribute(name, v);
    };
    inst.mo = new MutationObserver(() => {
      const o = readAttrs(host);
      handle.setShape(o.shape || DEFAULTS.shape); handle.setColor(o.color || DEFAULTS.color);
      handle.setState(o.state || DEFAULTS.state); handle.setSize(o.size || DEFAULTS.size);
      handle.setPrimary(o.primary); handle.setTheme(o.theme || "auto");
    });
    inst.mo.observe(host, { attributes: true, attributeFilter: Object.keys(ATTR).map(a => "data-" + a) });
    const origDestroy = handle.destroy;
    handle.destroy = () => { origDestroy(); delete host.__pmHost; };
    return handle;
  });
}
/* true = force reduced, false = force full motion, null = follow the OS */
function setReducedMotion(v) {
  const c = document.documentElement.classList;
  c.toggle("pm-rm", v === true); c.toggle("pm-motion", v === false);
  if (v) live.forEach(clearLife);
}

const api = {
  version: "0.2.0",
  SPEC: S,
  SHAPES: SHAPE_IDS.map(id => ({ id, name: S.shapes[id].name, group: S.shapes[id].group })),
  PALETTE: S.palette.map(p => ({ ...p })),
  STATES: STATE_IDS.map(id => ({ id, label: S.states[id].label, cue: S.states[id].cue })),
  ALIASES: { ...S.aliases },
  mount, scan, markup, setReducedMotion,
  isReducedMotion: () => hasDOM && reduced(),
  injectCSS,
};
global.PotionMascots = api;
if (typeof module === "object" && module && module.exports) module.exports = api;
if (hasDOM) {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => scan(document));
  else scan(document);
}
})(typeof globalThis !== "undefined" ? globalThis : this);
