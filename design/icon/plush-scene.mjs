// Escena del icono de Potion (docs/decisions/0039-logo-peluche-menta.md): el slime de la app como peluche 3D
// color menta, con sombrero de bruja de fieltro, ojos cerrados y fondo verde azulado con brillo.
// Raymarching de SDF: pelusa con ruido, sombra suave, oclusión, brillo de terciopelo y contorno peludo.
// Exporta pixel(): color lineal (sin mapear) o cobertura de la silueta para el icono temático.

const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x)
const lin = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2)
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const len3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z)
const unit = (v) => { const l = len3(...v); return [v[0] / l, v[1] / l, v[2] / l] }
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const deg = Math.PI / 180

// ---------- diseño ----------
const YAW = 22, TILT = -6 // el personaje mira a la derecha y se inclina un poco
const HAT_AT = [0, 0.54, -0.04], HAT_TILT = -9, HAT_BACK = -12, HAT_BEND = 0.34
const FUR = 0.018
const C = {
  body: lin('#5FD3B0'), bodyDeep: lin('#1E8C78'), sheen: lin('#C8FFF0'), rim: lin('#9AFFE0'),
  eye: lin('#073A30'), blush: lin('#FF7A9A'),
  hat: lin('#6A4FD6'), band: lin('#3A2896'), star: lin('#F5C242'),
  bg: [lin('#0F4A4C'), lin('#03100F')], glow: lin('#1FA08A'),
}
const KEY = unit([-0.55, 0.85, 0.65]), BACK = unit([0.75, 0.25, -0.6])
const KEY_COLOR = [2.3, 2.15, 2.05]
/** Cámara: medio ancho visible a la distancia del personaje en el icono cuadrado. */
export const ICON_HALF = 1.7
const CAM_Z = 6.5, CAM_Y = 0.27

// ---------- ruido ----------
const hash = (x, y, z) => { const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return h - Math.floor(h) }
function vnoise(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z)
  let fx = x - ix, fy = y - iy, fz = z - iz
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz)
  const l = (a, b, t) => a + (b - a) * t
  return l(l(l(hash(ix, iy, iz), hash(ix + 1, iy, iz), fx), l(hash(ix, iy + 1, iz), hash(ix + 1, iy + 1, iz), fx), fy),
    l(l(hash(ix, iy, iz + 1), hash(ix + 1, iy, iz + 1), fx), l(hash(ix, iy + 1, iz + 1), hash(ix + 1, iy + 1, iz + 1), fx), fy), fz)
}
const fur = (x, y, z) => 0.5 * vnoise(x * 48, y * 48, z * 48) + 0.5 * vnoise(x * 110 + 7, y * 110, z * 110)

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
function map(x, y, z, withFur = true) {
  const [lx, ly, lz] = toLocal(x, y, z)
  let d = body(lx, ly, lz)
  if (withFur && d < 0.08) d += (fur(lx, ly, lz) - 0.5) * FUR
  const [hx, hy, hz] = toHat(lx, ly, lz)
  const [br, co] = hat(hx, hy, hz)
  HAT_D = Math.min(br, co)
  ID = 0
  if (br < d) { d = br; ID = 1 }
  if (co < d) { d = co; ID = 2 }
  if (withFur && ID && d < 0.05) d += (vnoise(hx * 70, hy * 70, hz * 70) - 0.5) * 0.006 // fieltro
  return d
}

function normal(x, y, z, withFur) {
  const e = 0.002
  return unit([map(x + e, y, z, withFur) - map(x - e, y, z, withFur), map(x, y + e, z, withFur) - map(x, y - e, z, withFur),
    map(x, y, z + e, withFur) - map(x, y, z - e, withFur)])
}

function softShadow(x, y, z, L) {
  let res = 1, t = 0.03
  for (let i = 0; i < 40 && t < 3; i++) {
    const h = map(x + L[0] * t, y + L[1] * t, z + L[2] * t, false)
    res = Math.min(res, (10 * h) / t)
    if (res < 0.01) return 0
    t += clamp(h, 0.02, 0.25)
  }
  return clamp(res)
}
function occlusion(x, y, z, n) {
  let occ = 0, w = 1
  for (let i = 1; i <= 5; i++) {
    const h = 0.04 * i
    occ += (h - map(x + n[0] * h, y + n[1] * h, z + n[2] * h, false)) * w; w *= 0.7
  }
  return clamp(1 - 2.2 * occ)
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

function shade(x, y, z, rd, id) {
  const n = normal(x, y, z, false), nf = normal(x, y, z, true)
  const ns = unit([0, 1, 2].map((i) => n[i] * 0.75 + nf[i] * 0.25)) // el pelo rompe un poco la luz
  const v = [-rd[0], -rd[1], -rd[2]], ndv = clamp(dot(ns, v))
  const [lx, ly, lz] = toLocal(x, y, z)
  let alb, sheenAmt
  if (id === 0) {
    const [ink, blush] = face(lx, ly, lz)
    alb = mixc(C.body, C.bodyDeep, smooth(0.2, -0.9, ly) * 0.55) // más profundo abajo
    alb = mixc(mixc(alb, C.blush, blush * 0.5), C.eye, ink)
    sheenAmt = 0.55 * (1 - ink)
  } else {
    const [band, star] = hatDecor(lx, ly, lz)
    alb = id === 1 ? C.band : mixc(mixc(C.hat, C.band, band), C.star, star * (1 - band))
    sheenAmt = 0.25
  }
  const sh = softShadow(x + n[0] * 0.01, y + n[1] * 0.01, z + n[2] * 0.01, KEY)
  const occ = occlusion(x, y, z, n)
  const kd = clamp((dot(ns, KEY) + 0.35) / 1.35) * (0.25 + 0.75 * sh)
  const hemi = mixc([0.05, 0.02, 0.05], [0.42, 0.33, 0.5], ns[1] * 0.5 + 0.5)
  const back = clamp(dot(ns, BACK) + 0.2) * (1 - ndv) ** 1.5
  const sheen = (1 - ndv) ** 2.5 * sheenAmt
  return [0, 1, 2].map((i) =>
    alb[i] * (kd * KEY_COLOR[i] + hemi[i] * occ) + back * C.rim[i] * 1.3 + sheen * C.sheen[i] * (0.35 * occ + 0.6 * kd))
}

/** Fondo en coordenadas del icono cuadrado (x, y en -1..1 para el icono; más allá en el lanzador). */
function background(x, y) {
  const r = Math.hypot(x * 0.9, y - 0.12)
  const c = mixc(C.bg[0], C.bg[1], smooth(0, 1.35, r))
  const g = Math.exp(-((r / 0.75) ** 2)) * 0.45
  return [c[0] + C.glow[0] * g, c[1] + C.glow[1] * g, c[2] + C.glow[2] * g]
}

/**
 * Un rayo por el punto (px, py) de la imagen (-1..1, y hacia arriba), con medio ancho visible `half`.
 * mode 'color': color lineal [r, g, b]. mode 'mask': cobertura 0..1 de la silueta (sin ojos ni boca,
 * y con una franja libre bajo el ala para que el sombrero se lea separado).
 */
export function pixel(px, py, half, mode = 'color') {
  const rd = unit([px * half, py * half, -CAM_Z])
  const bx = (px * half) / ICON_HALF, by = (py * half) / ICON_HALF
  let t = 4.0, minD = 9, minT = 0
  for (let i = 0; i < 160 && t < 9; i++) {
    const x = rd[0] * t, y = CAM_Y + rd[1] * t, z = CAM_Z + rd[2] * t
    const d = map(x, y, z, mode === 'color')
    if (ID === 0 && d < minD) { minD = d; minT = t }
    if (d < 0.0008) {
      if (mode === 'color') return shade(x, y, z, rd, ID)
      if (ID) return 1
      return HAT_D < 0.07 || face(...toLocal(x, y, z))[0] > 0.5 ? 0 : 1
    }
    t += d * 0.6
  }
  if (mode === 'mask') return 0
  const bg = background(bx, by)
  if (minD < 0.03) { // contorno peludo: el rayo rozó el cuerpo
    const x = rd[0] * minT, y = CAM_Y + rd[1] * minT, z = CAM_Z + rd[2] * minT
    const [lx, ly, lz] = toLocal(x, y, z)
    const a = (1 - minD / 0.03) ** 1.5 * (0.35 + 0.65 * fur(lx * 1.7, ly * 1.7, lz * 1.7))
    return mixc(bg, shade(x, y, z, rd, 0), a * 0.85)
  }
  return bg
}
