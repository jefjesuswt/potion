// Genera el icono de Potion: el slime de peluche menta con sombrero de bruja (docs/decisions/0039-logo-peluche-menta.md).
// Uso: node design/icon/gen-icon.mjs   (renderiza la escena de plush-scene.mjs con un hilo por núcleo; tarda menos de un minuto)
// Escribe:
//   design/icon/potion-icon-512.png y android-preview.png
//   app/desktopApp/src/main/resources/potion-icon.png
//   app/androidApp/src/main/res/mipmap-*/ic_launcher_{foreground,monochrome}.png
//   app/androidApp/src/main/res/drawable/ic_launcher_background.xml
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync } from 'node:zlib'
import { ICON_HALF, pixel } from './plush-scene.mjs'

const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x)
const aces = (x) => clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14))
const EXPOSURE = 0.85
/** En el lanzador se ve un círculo de 72 de los 108 dp: abrimos la cámara para que el personaje quepa en él. */
const LAUNCHER_HALF = 2.35

// ---------- hilo de trabajo: renderiza unas filas ----------
function renderRows({ size, ss, half, mode, y0, y1 }) {
  const out = new Float32Array((y1 - y0) * size * 4)
  for (let y = y0; y < y1; y++) for (let x = 0; x < size; x++) {
    const acc = [0, 0, 0]
    for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) {
      const px = ((x + (i + 0.5) / ss) / size) * 2 - 1, py = 1 - ((y + (j + 0.5) / ss) / size) * 2
      const c = pixel(px, py, half, mode)
      if (mode === 'mask') acc[0] += c
      else { acc[0] += c[0]; acc[1] += c[1]; acc[2] += c[2] }
    }
    const k = ((y - y0) * size + x) * 4, n = ss * ss
    if (mode === 'mask') out.set([1, 1, 1, acc[0] / n], k)
    else out.set([...acc.map((v) => aces((v / n) * EXPOSURE) ** (1 / 2.2)), 1], k)
  }
  return out
}

/** Renderiza size×size en RGBA (0..1, sRGB) repartiendo las filas entre los núcleos. */
async function render(size, { half = ICON_HALF, mode = 'color', ss = 3 } = {}) {
  const n = cpus().length, rows = Math.ceil(size / n)
  const img = new Float32Array(size * size * 4)
  await Promise.all(Array.from({ length: n }, (_, i) => {
    const y0 = i * rows, y1 = Math.min(size, y0 + rows)
    if (y0 >= y1) return null
    return new Promise((res, rej) => {
      const w = new Worker(fileURLToPath(import.meta.url), { workerData: { size, ss, half, mode, y0, y1 } })
      w.on('message', (m) => { img.set(m, y0 * size * 4); res() }).on('error', rej)
    })
  }))
  return img
}

/** Multiplica el alfa por una máscara con borde suavizado: inside(x, y) da la distancia con signo en píxeles. */
function mask(img, size, inside) {
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) img[(y * size + x) * 4 + 3] *= clamp(0.5 - inside(x + 0.5, y + 0.5))
  return img
}
const roundedSquare = (size, r) => (x, y) => {
  const qx = Math.max(Math.abs(x - size / 2) - (size / 2 - r), 0), qy = Math.max(Math.abs(y - size / 2) - (size / 2 - r), 0)
  return Math.hypot(qx, qy) - r
}
const circle = (size, r) => (x, y) => Math.hypot(x - size / 2, y - size / 2) - r

// ---------- PNG ----------
const CRC = Array.from({ length: 256 }, (_, k) => { for (let j = 0; j < 8; j++) k = k & 1 ? 0xedb88320 ^ (k >>> 1) : k >>> 1; return k >>> 0 })
const crc = (buf) => { let c = ~0; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return ~c >>> 0 }
function writePng(path, w, h, img) {
  const raw = Buffer.alloc((w * 4 + 1) * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w * 4; x++) {
    const dither = x % 4 < 3 ? Math.random() - 0.5 : 0 // contra las bandas del degradado
    raw[y * (w * 4 + 1) + 1 + x] = clamp(Math.round(img[y * w * 4 + x] * 255 + dither), 0, 255)
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
    const td = Buffer.concat([Buffer.from(type), data]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td))
    return Buffer.concat([len, td, c])
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6
  writeFileSync(path, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]))
}

/** Pega src (size×size) en dst (w de ancho) en (ox, oy), con un color plano si tint, usando su alfa. */
function paste(dst, w, src, size, ox, oy, tint) {
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const s = (y * size + x) * 4, d = ((oy + y) * w + ox + x) * 4, a = src[s + 3]
    for (let c = 0; c < 3; c++) dst[d + c] = (tint ? tint[c] : src[s + c]) * a + dst[d + c] * (1 - a)
  }
}

async function main() {
  const here = dirname(fileURLToPath(import.meta.url))
  const root = join(here, '..', '..')
  const res = join(root, 'app', 'androidApp', 'src', 'main', 'res')

  // Escritorio y diseño: cuadrado redondeado.
  const icon = mask(await render(512), 512, roundedSquare(512, 0.22 * 512))
  writePng(join(here, 'potion-icon-512.png'), 512, 512, icon)
  copyFileSync(join(here, 'potion-icon-512.png'), join(root, 'app', 'desktopApp', 'src', 'main', 'resources', 'potion-icon.png'))

  // Android: el primer plano lleva la escena entera (opaca) en los 108 dp; la silueta temática, en blanco con alfa.
  const DENSITIES = { mdpi: 108, hdpi: 162, xhdpi: 216, xxhdpi: 324, xxxhdpi: 432 }
  for (const [d, px] of Object.entries(DENSITIES)) {
    mkdirSync(join(res, `mipmap-${d}`), { recursive: true })
    writePng(join(res, `mipmap-${d}`, 'ic_launcher_foreground.png'), px, px, await render(px, { half: LAUNCHER_HALF }))
    writePng(join(res, `mipmap-${d}`, 'ic_launcher_monochrome.png'), px, px, await render(px, { half: LAUNCHER_HALF, mode: 'mask', ss: 4 }))
  }
  writeFileSync(join(res, 'drawable', 'ic_launcher_background.xml'), `<?xml version="1.0" encoding="utf-8"?>
<!-- Generado por design/icon/gen-icon.mjs, no editar a mano. Fondo del lanzador: el primer plano ya es opaco; esto solo asoma si el lanzador lo desplaza. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
    <path android:fillColor="#FF03100F" android:pathData="M0 0H108V108H0Z"/>
</vector>
`)

  // Vista previa del lanzador: color y temático, recortados al círculo visible (72 de 108 dp).
  const S = 216, GAP = 24, W = S * 2 + GAP * 3, H = S + GAP * 2
  const sheet = new Float32Array(W * H * 4)
  for (let i = 0; i < W * H; i++) sheet.set([0.36, 0.42, 0.47, 1], i * 4)
  paste(sheet, W, mask(await render(S, { half: LAUNCHER_HALF }), S, circle(S, S / 3)), S, GAP, GAP)
  const themed = new Float32Array(S * S * 4)
  for (let i = 0; i < S * S; i++) themed.set([0.84, 0.89, 0.86, 1], i * 4) // colores de ejemplo de un tema claro
  paste(themed, S, await render(S, { half: LAUNCHER_HALF, mode: 'mask', ss: 4 }), S, 0, 0, [0.13, 0.26, 0.23])
  paste(sheet, W, mask(themed, S, circle(S, S / 3)), S, GAP * 2 + S, GAP)
  writePng(join(here, 'android-preview.png'), W, H, sheet)
}

if (isMainThread) await main()
else { const out = renderRows(workerData); parentPort.postMessage(out, [out.buffer]) }
