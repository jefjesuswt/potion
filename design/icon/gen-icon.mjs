// Genera el icono de Potion: el slime menta con sombrero de bruja, en plano, sobre blanco o negro
// (docs/decisions/0048-icono-plano.md).
// Uso: node design/icon/gen-icon.mjs   (renderiza la escena de slime-scene.mjs con un hilo por núcleo; tarda unos segundos)
// Escribe:
//   design/icon/potion-icon-512.png (fondo blanco), potion-icon-dark-512.png (fondo negro) y android-preview.png
//   app/desktopApp/src/main/resources/potion-icon.png y gpui/assets/potion-icon.png (los dos, el blanco)
//   manual/public/potion-icon.png y potion-icon-dark.png
//   app/androidApp/src/main/res/mipmap-*/ic_launcher_{foreground,monochrome}.png
//   app/androidApp/src/main/res/drawable{,-night}/ic_launcher_background.xml (blanco con tema claro, negro con oscuro)
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync } from 'node:zlib'
import { ICON_HALF, pixel } from './slime-scene.mjs'

const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x)
/** Fondos del icono (sRGB 0..1 y hex para Android). */
const LIGHT = { rgb: [1, 1, 1], hex: 'FFFFFF' }
const DARK = { rgb: [0x11 / 255, 0x11 / 255, 0x11 / 255], hex: '111111' }
/** En el lanzador se ve un círculo de 72 de los 108 dp: abrimos la cámara para que el personaje quepa en él. */
const LAUNCHER_HALF = 2.35

// ---------- hilo de trabajo: renderiza unas filas ----------
function renderRows({ size, ss, half, mode, y0, y1 }) {
  const out = new Float32Array((y1 - y0) * size * 4)
  for (let y = y0; y < y1; y++) for (let x = 0; x < size; x++) {
    const acc = [0, 0, 0, 0]
    for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) {
      const px = ((x + (i + 0.5) / ss) / size) * 2 - 1, py = 1 - ((y + (j + 0.5) / ss) / size) * 2
      const c = mode === 'mask' ? [1, 1, 1, pixel(px, py, half, 'mask')] : pixel(px, py, half)
      for (let k = 0; k < 3; k++) acc[k] += c[k] * c[3]
      acc[3] += c[3]
    }
    const k = ((y - y0) * size + x) * 4
    out.set(acc[3] ? [acc[0] / acc[3], acc[1] / acc[3], acc[2] / acc[3], acc[3] / (ss * ss)] : [0, 0, 0, 0], k)
  }
  return out
}

/** Renderiza size×size en RGBA (0..1, sRGB, alfa sin premultiplicar) repartiendo las filas entre los núcleos. */
async function render(size, { half = ICON_HALF, mode = 'color', ss = 4 } = {}) {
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

/** Una imagen w×h de un color opaco. */
const solid = (w, h, rgb) => { const img = new Float32Array(w * h * 4); for (let i = 0; i < w * h; i++) img.set([...rgb, 1], i * 4); return img }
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

/** Pega src (size×size) en dst (w de ancho) en (ox, oy), con un color plano si tint, usando su alfa. */
function paste(dst, w, src, size, ox, oy, tint) {
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const s = (y * size + x) * 4, d = ((oy + y) * w + ox + x) * 4, a = src[s + 3]
    for (let c = 0; c < 3; c++) dst[d + c] = (tint ? tint[c] : src[s + c]) * a + dst[d + c] * (1 - a)
    dst[d + 3] = a + dst[d + 3] * (1 - a)
  }
  return dst
}

// ---------- PNG ----------
const CRC = Array.from({ length: 256 }, (_, k) => { for (let j = 0; j < 8; j++) k = k & 1 ? 0xedb88320 ^ (k >>> 1) : k >>> 1; return k >>> 0 })
const crc = (buf) => { let c = ~0; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return ~c >>> 0 }
function writePng(path, w, h, img) {
  const raw = Buffer.alloc((w * 4 + 1) * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w * 4; x++) raw[y * (w * 4 + 1) + 1 + x] = clamp(Math.round(img[y * w * 4 + x] * 255), 0, 255)
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
    const td = Buffer.concat([Buffer.from(type), data]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td))
    return Buffer.concat([len, td, c])
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6
  writeFileSync(path, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]))
}

const backgroundXml = (bg, note) => `<?xml version="1.0" encoding="utf-8"?>
<!-- Generado por design/icon/gen-icon.mjs, no editar a mano. Fondo del lanzador ${note}. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
    <path android:fillColor="#FF${bg.hex}" android:pathData="M0 0H108V108H0Z"/>
</vector>
`

async function main() {
  const here = dirname(fileURLToPath(import.meta.url))
  const root = join(here, '..', '..')
  const res = join(root, 'app', 'androidApp', 'src', 'main', 'res')
  const manual = join(root, 'manual', 'public')

  // Escritorio, release y manual: cuadrado redondeado, en blanco y en negro.
  const figure = await render(512)
  const icon = (bg) => mask(paste(solid(512, 512, bg.rgb), 512, figure, 512, 0, 0), 512, roundedSquare(512, 0.22 * 512))
  writePng(join(here, 'potion-icon-512.png'), 512, 512, icon(LIGHT))
  writePng(join(here, 'potion-icon-dark-512.png'), 512, 512, icon(DARK))
  copyFileSync(join(here, 'potion-icon-512.png'), join(root, 'app', 'desktopApp', 'src', 'main', 'resources', 'potion-icon.png'))
  copyFileSync(join(here, 'potion-icon-512.png'), join(root, 'gpui', 'assets', 'potion-icon.png'))
  copyFileSync(join(here, 'potion-icon-512.png'), join(manual, 'potion-icon.png'))
  copyFileSync(join(here, 'potion-icon-dark-512.png'), join(manual, 'potion-icon-dark.png'))

  // Android: el primer plano es la figura con alfa; el fondo cambia con el tema del sistema.
  const DENSITIES = { mdpi: 108, hdpi: 162, xhdpi: 216, xxhdpi: 324, xxxhdpi: 432 }
  for (const [d, px] of Object.entries(DENSITIES)) {
    mkdirSync(join(res, `mipmap-${d}`), { recursive: true })
    writePng(join(res, `mipmap-${d}`, 'ic_launcher_foreground.png'), px, px, await render(px, { half: LAUNCHER_HALF }))
    writePng(join(res, `mipmap-${d}`, 'ic_launcher_monochrome.png'), px, px, await render(px, { half: LAUNCHER_HALF, mode: 'mask' }))
  }
  mkdirSync(join(res, 'drawable-night'), { recursive: true })
  writeFileSync(join(res, 'drawable', 'ic_launcher_background.xml'), backgroundXml(LIGHT, 'con el tema claro: blanco'))
  writeFileSync(join(res, 'drawable-night', 'ic_launcher_background.xml'), backgroundXml(DARK, 'con el tema oscuro: negro'))

  // Vista previa del lanzador, recortada al círculo visible (72 de 108 dp): claro, oscuro y temático.
  const S = 216, GAP = 24, W = S * 3 + GAP * 4, H = S + GAP * 2
  const sheet = solid(W, H, [0.36, 0.42, 0.47])
  const launcher = await render(S, { half: LAUNCHER_HALF })
  for (const [i, bg] of [LIGHT, DARK].entries()) {
    paste(sheet, W, mask(paste(solid(S, S, bg.rgb), S, launcher, S, 0, 0), S, circle(S, S / 3)), S, GAP + i * (S + GAP), GAP)
  }
  const themed = paste(solid(S, S, [0.84, 0.89, 0.86]), S, await render(S, { half: LAUNCHER_HALF, mode: 'mask' }), S, 0, 0, [0.13, 0.26, 0.23])
  paste(sheet, W, mask(themed, S, circle(S, S / 3)), S, GAP * 3 + S * 2, GAP)
  writePng(join(here, 'android-preview.png'), W, H, sheet)
}

if (isMainThread) await main()
else { const out = renderRows(workerData); parentPort.postMessage(out, [out.buffer]) }
