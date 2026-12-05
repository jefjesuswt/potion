// Escena del icono de Potion (docs/decisions/0048-icono-plano.md): el slime de la app en 3D, menta, con sombrero de
// bruja y ojos cerrados, dibujado en plano. Es la misma geometría del peluche de 0039, pero sin pelusa ni brillos:
// cada material tiene un tono con luz y otro en sombra, y la línea entre los dos la da la luz de la escena.
// Raymarching de SDF. Exporta pixel(): [r, g, b, a] en sRGB (alfa 0 fuera de la figura) o la cobertura de la silueta.

const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x)
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const len3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z)
const unit = (v) => { const l = len3(...v); return [v[0] / l, v[1] / l, v[2] / l] }
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const deg = Math.PI / 180
const srgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)

// ---------- diseño ----------
const YAW = 22, TILT = -6 // el personaje mira a la derecha y se inclina un poco
const HAT_AT = [0, 0.54, -0.04], HAT_TILT = -9, HAT_BACK = -12, HAT_BEND = 0.34
/** Tonos planos: [con luz, en sombra]. */
const C = {
  body: srgb('#5FD3B0'), bodyShade: srgb('#3BAA8C'), bodyHi: srgb('#A6EED6'),
  eye: srgb('#0E3B36'), blush: srgb('#EFA2B2'),
  hat: srgb('#7E6AF0'), hatShade: srgb('#5B46C9'), brim: srgb('#6C57DD'), brimShade: srgb('#3B2C93'),
  band: srgb('#3E2F9A'), star: srgb('#F4C451'),
}
const KEY = unit([-0.55, 0.85, 0.65])
/** Cámara: medio ancho visible a la distancia del personaje en el icono cuadrado. */
export const ICON_HALF = 1.8
const CAM_Z = 6.5, CAM_Y = 0.27

// ---------- formas (fórmulas de distancia de Inigo Quilez) ----------
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25 }
function ellipsoid(x, y, z, rx, ry, rz) {
  const k0 = len3(x / rx, y / ry, z / rz), k1 = len3(x / (rx * rx), y / (ry * ry), z / (rz * rz))
  return (k0 * (k0 - 1)) / k1
}
function cappedCone(x, y, z, h, r1, r2) { // entre y=-h (radio r1) e y=h (radio r2)
  const qx = Math.hypot(x, z), qy = y
  const k2x = r2 - r1, k2y = 2 * h
  const cax = qx - Math.min(qx, qy < 0 ? r1 : r2), cay = Math.abs(qy) - h
  const t = clamp(((r2 - qx) * k2x + (h - qy) * k2y) / (k2x * k2x + k2y * k2y))
  const cbx = qx - r2 + k2x * t, cby = qy - h + k2y * t
  const s = cbx < 0 && cay < 0 ? -1 : 1
  return s * Math.sqrt(Math.min(cax * cax + cay * cay, cbx * cbx + cby * cby))
}
function star5(px, py, r, rf) {
  const k1x = 0.809016994375, k1y = -0.587785252292, k2x = -k1x, k2y = k1y
  px = Math.abs(px)
  let d = 2 * Math.max(k1x * px + k1y * py, 0); px -= d * k1x; py -= d * k1y
  d = 2 * Math.max(k2x * px + k2y * py, 0); px -= d * k2x; py -= d * k2y
  px = Math.abs(px); py -= r
  const bax = rf * -k1y, bay = rf * k1x - 1
  const h = clamp((px * bax + py * bay) / (bax * bax + bay * bay), 0, r)
  return Math.hypot(px - bax * h, py - bay * h) * Math.sign(py * bax - px * bay)
}

// mundo -> personaje (inversa de rotY(yaw)·rotZ(tilt)) y personaje -> sombrero
const rot = (a) => [Math.cos(-a * deg), Math.sin(-a * deg)]
const [cy, sy] = rot(YAW), [ct, st] = rot(TILT), [ch, sh] = rot(HAT_TILT), [cb, sb] = rot(HAT_BACK)
const toLocal = (x, y, z) => { const x1 = x * cy + z * sy, z1 = -x * sy + z * cy; return [x1 * ct - y * st, x1 * st + y * ct, z1] }
const toHat = (x, y, z) => {
  x -= HAT_AT[0]; y -= HAT_AT[1]; z -= HAT_AT[2]
  const x1 = x * ch - y * sh, y1 = x * sh + y * ch
  return [x1, y1 * cb - z * sb, y1 * sb + z * cb]
}

/** El slime: cabeza redonda, base ancha y tres gotas abajo (como MascotShapes.slime). */
function body(x, y, z) {
  let d = len3(x, y - 0.05, z) - 0.8
  d = smin(d, ellipsoid(x, y + 0.4, z, 0.9, 0.38, 0.82), 0.5)
  d = smin(d, len3(x + 0.52, y + 0.72, z - 0.38) - 0.17, 0.22)
  d = smin(d, len3(x - 0.06, y + 0.8, z - 0.55) - 0.2, 0.22)
  d = smin(d, len3(x - 0.55, y + 0.74, z - 0.3) - 0.15, 0.22)
  return d
}
/** Sombrero de bruja: [ala, copa]. El ala cae hacia los bordes y la punta se dobla hacia atrás. */
function hat(hx, hy, hz) {
  const wy = hy + 0.09 * (hx * hx + hz * hz)
  const brim = Math.hypot(Math.max(Math.hypot(hx, hz) - 0.74, 0), Math.max(Math.abs(wy) - 0.022, 0)) - 0.022
  const bx = hx + HAT_BEND * clamp(hy) ** 2.4
  const cone = (cappedCone(bx, hy - 0.5, hz, 0.5, 0.45, 0.035) - 0.025) * 0.8 // 0.8: la curva deforma la distancia
  return [brim, cone]
}

let ID = 0 // material del último map(): 0 cuerpo, 1 ala, 2 copa
let HAT_D = 9 // distancia al sombrero en el último map()
function map(x, y, z) {
  const [lx, ly, lz] = toLocal(x, y, z)
  const [hx, hy, hz] = toHat(lx, ly, lz)
  // La cabeza termina bajo el ala: en plano no debe asomar nada por encima.
  let d = Math.max(body(lx, ly, lz), hy + 0.09 * (hx * hx + hz * hz))
  const [br, co] = hat(hx, hy, hz)
  HAT_D = Math.min(br, co)
  ID = 0
  if (br < d) { d = br; ID = 1 }
  if (co < d) { d = co; ID = 2 }
  return d
}

function normal(x, y, z) {
  const e = 0.002
  return unit([map(x + e, y, z) - map(x - e, y, z), map(x, y + e, z) - map(x, y - e, z), map(x, y, z + e) - map(x, y, z - e)])
}

function softShadow(x, y, z, L) {
  let res = 1, t = 0.03
  for (let i = 0; i < 40 && t < 3; i++) {
    const h = map(x + L[0] * t, y + L[1] * t, z + L[2] * t)
    res = Math.min(res, (10 * h) / t)
    if (res < 0.01) return 0
    t += clamp(h, 0.02, 0.25)
  }
  return clamp(res)
}

/** Cara en coordenadas del personaje: [tinta de ojos y boca 0..1, colorete 0..1]. */
function face(lx, ly, lz) {
  const dy = ly - 0.05, l = len3(lx, dy, lz), nz = lz / l
  if (nz < 0.25) return [0, 0]
  const u = lx / l / nz, v = dy / l / nz // proyección sobre el plano de la cara: sigue la curva de la cabeza
  const arc = (cx, cv, r, a0, a1, w) => { // trazo de arco (ángulos en radianes, v hacia arriba)
    const px = u - cx, py = v - cv, a = Math.atan2(py, px)
    const d = a >= a0 && a <= a1 ? Math.abs(Math.hypot(px, py) - r)
      : Math.min(Math.hypot(px - r * Math.cos(a0), py - r * Math.sin(a0)), Math.hypot(px - r * Math.cos(a1), py - r * Math.sin(a1)))
    return d - w
  }
  const ink = (d) => 1 - smooth(-0.006, 0.006, d)
  let k = ink(arc(0.01, -0.13, 0.085, -2.3, -0.84, 0.024)) // boca
  let blush = 0
  for (const s of [-1, 1]) {
    k = Math.max(k, ink(arc(s * 0.34, 0.08, 0.16, -2.5, -0.64, 0.032))) // ojos cerrados ‿
    blush = Math.max(blush, Math.exp(-(((u - s * 0.52) / 0.14) ** 2 + ((v + 0.1) / 0.08) ** 2)))
  }
  return [k, blush]
}

/** Copa del sombrero: [cinta 0..1, estrella 0..1]. La estrella va delante, en coordenadas cilíndricas. */
function hatDecor(lx, ly, lz) {
  const [hx, hy, hz] = toHat(lx, ly, lz)
  const band = smooth(0.03, 0.045, hy) * (1 - smooth(0.15, 0.165, hy))
  const r = 0.45 + (0.035 - 0.45) * clamp(hy)
  const sd = star5(Math.atan2(hx, hz) * r - 0.02, hy - 0.4, 0.11, 0.45)
  return [band, 1 - smooth(-0.006, 0.006, sd)]
}

/** Tono plano del punto: con luz si mira a la luz y nada lo tapa; un brillo pequeño donde la mira de frente. */
function shade(x, y, z, id) {
  const n = normal(x, y, z)
  const [lx, ly, lz] = toLocal(x, y, z)
  const ndl = dot(n, KEY)
  const lit = ndl > (id === 2 ? 0.2 : 0.02) && softShadow(x + n[0] * 0.01, y + n[1] * 0.01, z + n[2] * 0.01, KEY) > 0.5
  if (id === 0) {
    const [ink, blush] = face(lx, ly, lz)
    let c = lit ? (ndl > 0.965 ? C.bodyHi : C.body) : C.bodyShade
    if (blush > 0.45) c = C.blush
    return mixc(c, C.eye, ink)
  }
  if (id === 1) return lit ? C.brim : C.brimShade
  const [band, star] = hatDecor(lx, ly, lz)
  return mixc(mixc(lit ? C.hat : C.hatShade, C.band, band), C.star, star * (1 - band))
}

/**
 * Un rayo por el punto (px, py) de la imagen (-1..1, y hacia arriba), con medio ancho visible `half`.
 * mode 'color': [r, g, b, a] en sRGB, alfa 0 fuera de la figura. mode 'mask': cobertura 0..1 de la silueta
 * (sin ojos ni boca, y con una franja libre bajo el ala para que el sombrero se lea separado).
 */
export function pixel(px, py, half, mode = 'color') {
  const rd = unit([px * half, py * half, -CAM_Z])
  let t = 4.0
  for (let i = 0; i < 160 && t < 9; i++) {
    const x = rd[0] * t, y = CAM_Y + rd[1] * t, z = CAM_Z + rd[2] * t
    const d = map(x, y, z)
    if (d < 0.0008) {
      if (mode === 'color') return [...shade(x, y, z, ID), 1]
      if (ID) return 1
      return HAT_D < 0.07 || face(...toLocal(x, y, z))[0] > 0.5 ? 0 : 1
    }
    t += d * 0.6
  }
  return mode === 'mask' ? 0 : [0, 0, 0, 0]
}
