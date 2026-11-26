// Genera el icono de Potion: un slime orchid blandito con sombrero de bruja, ojos cerrados, girado en tres
// cuartos e inclinado, sobre un fondo ciruela con brillo (docs/decisions/0038-logo-slime-bruja.md).
// Uso: node design/icon/gen-icon.mjs   (pinta los PNG con Edge o Chrome; ver BROWSER)
// Escribe:
//   design/icon/potion-icon.svg, potion-icon-512.png y android-preview.png
//   app/desktopApp/src/main/resources/potion-icon.png
//   app/androidApp/src/main/res/mipmap-*/ic_launcher_foreground.png  (la pelusa y los difuminados no caben en un vector)
//   app/androidApp/src/main/res/drawable/ic_launcher_{background,monochrome}.xml
// El giro copia el de la app (MascotPainter.drawHead): el cuerpo se estrecha, la cara se corre hacia donde
// mira (sin) y se aplana (cos). El sombrero es el Wizard de OutfitArt.
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..')
const res = join(root, 'app', 'androidApp', 'src', 'main', 'res')
// ponytail: ruta fija de Edge en Windows; en otro sistema, pasa el navegador en POTION_BROWSER.
const BROWSER = process.env.POTION_BROWSER ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

// ---------- diseño ----------
const YAW = 30, TILT = -9
const C = {
  body: ['#FF9BD0', '#E2479F', '#8E1A5C'], // luz, medio, sombra
  bg: ['#4B1452', '#16061C'],
  eye: '#4A0F33', blush: '#FF5C8A',
  hat: ['#8B6BF0', '#3A2896'], star: '#F2B634',
  mono: '#21423A', monoBg: '#D6E3DC', // solo para la vista previa del icono temático
}
// Formas de la app: slime (MascotShapes.kt) y sombrero Wizard (OutfitArt: ancho 40, y = 0 en el ala).
const SLIME = 'M50 14C72 14 88 32 88 58C88 72 84 80 76 80C70 80 68 82 67 86C66 92 62 95 58.5 95C55 95 52 92 52 87C52 83 49 81 45 81C41 81 39 83 37 86C35.5 88.5 33 89.5 31 89.5C28 89.5 26 87 26 84C26 81 24 80 21 79C15 76 12 68 12 58C12 32 28 14 50 14Z'
const SLIME_ORIGIN_Y = 88
const HAT = {
  cone: 'M-13 -1Q-6 -14 -1 -30Q4 -40 12 -35Q4 -30 6 -18Q8 -8 13 -1Z',
  brim: 'M-21 -1.5Q0 -5 21 -1.5Q23 0 21 1.5Q0 4 -21 1.5Q-23 0 -21 -1.5Z',
  star: 'M-1 -17L0.2 -14.5L3 -14.2L0.9 -12.4L1.5 -9.7L-1 -11.1L-3.5 -9.7L-2.9 -12.4L-5 -14.2L-2.2 -14.5Z',
  dot: 'M4 -26A1.3 1.3 0 1 0 6.6 -26A1.3 1.3 0 1 0 4 -26Z',
}

// ---------- giro ----------
const yaw = (YAW * Math.PI) / 180
const cosY = Math.cos(yaw), sinY = Math.sin(yaw)
const narrow = 1 - (1 - cosY) * 0.35
const sx = 0.55 + 0.45 * cosY
const faceX = Math.min(14, sinY * 30)
/** Pasa una x de pantalla a coordenadas del cuerpo estrechado (la cara no se estrecha con él). */
const local = (x) => 50 + (x - 50) / narrow
const r = (n) => +n.toFixed(2)
/** El sombrero, ajustado a ojo: más ancho que en la app para tapar la coronilla girada. */
const HAT_X = 50 + sinY * 5 + 1, HAT_Y = 21.3

/** Escala del lienzo de 100 en el lanzador: la punta del sombrero queda dentro de la zona segura. */
const LAUNCHER = 0.72
/** En la silueta, el cuerpo empieza algo por debajo del ala para que el sombrero se lea separado. */
const MONO_CUT = `M-100 ${r(HAT_Y + 1.2 * 4.5)}H200V200H-100Z`

/** Ojos cerrados (‿): centro, semiancho y caída de la curva de cada ojo. */
const EYES = [-1, 1].map((s) => ({ x: local(50 + faceX + s * 10 * sx), w: (5.6 * sx) / narrow, y: 55, dip: 5 }))
const EYE_STROKE = 3.6
const eyeCurve = (e) => `M${r(e.x - e.w)} ${e.y}Q${r(e.x)} ${e.y + e.dip} ${r(e.x + e.w)} ${e.y}`
/** El trazo del ojo como contorno relleno, para recortarlo del cuerpo en el monocromo (evenOdd). */
function eyeOutline(e) {
  const h = EYE_STROKE / 2, n = 12, pts = [], nor = []
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const x = (1 - t) ** 2 * (e.x - e.w) + 2 * (1 - t) * t * e.x + t * t * (e.x + e.w)
    const y = (1 - t) ** 2 * e.y + 2 * (1 - t) * t * (e.y + e.dip) + t * t * e.y
    const dx = 2 * e.w, dy = 2 * (1 - t) * e.dip - 2 * t * e.dip
    const l = Math.hypot(dx, dy)
    pts.push([x, y]); nor.push([(-dy / l) * h, (dx / l) * h])
  }
  const a = pts.map(([x, y], i) => [x + nor[i][0], y + nor[i][1]])
  const b = pts.map(([x, y], i) => [x - nor[i][0], y - nor[i][1]]).reverse()
  const line = (ps) => ps.map(([x, y]) => `L${r(x)} ${r(y)}`).join('')
  return `M${r(a[0][0])} ${r(a[0][1])}${line(a.slice(1))}A${h} ${h} 0 0 1 ${r(b[0][0])} ${r(b[0][1])}` +
    `${line(b.slice(1))}A${h} ${h} 0 0 1 ${r(a[0][0])} ${r(a[0][1])}Z`
}

// ---------- transformaciones (las mismas para el SVG y para los vectores de Android) ----------
const T = {
  character: [['t', 50, 57], ['s', 0.66, 0.66], ['t', -50, -50], ['r', TILT, 50, 60]],
  narrow: [['t', 50, SLIME_ORIGIN_Y], ['s', narrow, 1], ['t', -50, -SLIME_ORIGIN_Y]],
  hat: [['t', HAT_X, HAT_Y], ['s', 1.32, 1.2]],
  star: [['t', sinY * 6, 0], ['s', sx, 1]], // la estrella va por delante: gira como la cara
  launcher: [['t', 54, 54], ['s', LAUNCHER, LAUNCHER], ['t', -50, -52]], // lienzo de 100 → 108 dp (zona segura de 66)
}
const svgTransform = (steps) => steps.map(([k, a, b, c]) =>
  k === 't' ? `translate(${r(a)} ${r(b)})` : k === 's' ? `scale(${r(a)} ${r(b)})` : `rotate(${a} ${b} ${c})`).join(' ')
const svgG = (steps, inner) => `<g transform="${svgTransform(steps)}">${inner}</g>`
const xmlG = (steps, inner) => steps.reduceRight((acc, [k, a, b, c]) => {
  const at = k === 't' ? `android:translateX="${r(a)}" android:translateY="${r(b)}"`
    : k === 's' ? `android:scaleX="${r(a)}" android:scaleY="${r(b)}"`
    : `android:rotation="${a}" android:pivotX="${b}" android:pivotY="${c}"`
  return `<group ${at}>${acc}</group>`
}, inner)

// ---------- SVG ----------
const stop = (o, c, a = 1) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`
const DEFS = `<defs>
<clipPath id="round"><rect width="100" height="100" rx="22"/></clipPath>
<clipPath id="launcher"><circle cx="54" cy="54" r="36"/></clipPath>
<clipPath id="mono-cut"><path d="${MONO_CUT}"/></clipPath>
<clipPath id="slime"><path d="${SLIME}"/></clipPath>
<clipPath id="under-hat"><rect x="-100" y="0" width="200" height="200" transform="${svgTransform(T.hat)}"/></clipPath>
<radialGradient id="bg" cx="50" cy="48" r="62" gradientUnits="userSpaceOnUse">${stop(0, C.bg[0])}${stop(1, C.bg[1])}</radialGradient>
<radialGradient id="glow" cx="50" cy="56" r="44" gradientUnits="userSpaceOnUse">${stop(0, C.body[1], 0.34)}${stop(1, C.body[1], 0)}</radialGradient>
<radialGradient id="body" cx="38" cy="36" r="62" gradientUnits="userSpaceOnUse">${stop(0, C.body[0])}${stop(0.5, C.body[1])}${stop(1, C.body[2])}</radialGradient>
<linearGradient id="hat" x1="-10" y1="-35" x2="12" y2="0" gradientUnits="userSpaceOnUse">${stop(0, C.hat[0])}${stop(1, C.hat[1])}</linearGradient>
<filter id="fuzz" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves="2" seed="3" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="2.2" xChannelSelector="R" yChannelSelector="G"/></filter>
<filter id="fur"><feTurbulence type="fractalNoise" baseFrequency="2.4" numOctaves="2" seed="7"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0.55 -0.2"/></filter>
<filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.6"/></filter>
<filter id="blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4"/></filter>
<filter id="shade" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="5"/></filter>
</defs>`

/** Fondo en el lienzo de 100 (se pinta de sobra para cubrir también los 108 dp del lanzador). */
const backgroundSvg = () => `<rect x="-30" y="-30" width="160" height="160" fill="url(#bg)"/><circle cx="50" cy="56" r="44" fill="url(#glow)"/>`

/** El personaje en el lienzo de 100, con su sombra en el suelo. */
function characterSvg() {
  const blush = [-1, 1].map((s) => `<ellipse cx="${r(local(50 + faceX + s * 15 * sx))}" cy="63" rx="${r((5 * sx) / narrow)}" ry="3" fill="${C.blush}" opacity="0.55" filter="url(#soft)"/>`).join('')
  // El cuerpo se corta en la línea del ala para que la coronilla no asome por encima del sombrero.
  const body = `<g clip-path="url(#under-hat)"><g filter="url(#fuzz)"><path d="${SLIME}" fill="url(#body)"/><g clip-path="url(#slime)">` +
    `<path d="${SLIME}" fill="none" stroke="${C.body[2]}" stroke-width="16" opacity="0.55" filter="url(#shade)" transform="translate(4 5)"/>` +
    `<ellipse cx="34" cy="34" rx="13" ry="9" fill="#fff" opacity="0.38" filter="url(#blur)" transform="rotate(-30 34 34)"/>` +
    `<rect width="100" height="100" filter="url(#fur)" opacity="0.18"/>` +
    `<ellipse cx="${r(HAT_X)}" cy="24.5" rx="22" ry="3.5" fill="#000" opacity="0.35" filter="url(#soft)"/></g></g></g>`
  const face = blush + `<path d="${EYES.map(eyeCurve).join(' ')}" fill="none" stroke="${C.eye}" stroke-width="${EYE_STROKE}" stroke-linecap="round"/>`
  const hat = svgG(T.hat, `<path d="${HAT.cone}" fill="url(#hat)"/><path d="${HAT.brim}" fill="${C.hat[1]}"/>` +
    svgG(T.star, `<path d="${HAT.star}" fill="${C.star}"/>`) + `<path d="${HAT.dot}" fill="${C.star}"/>`)
  return `<ellipse cx="51" cy="88" rx="22" ry="3.2" fill="#000" opacity="0.5" filter="url(#soft)"/>` +
    svgG(T.character, svgG(T.narrow, body + face + hat))
}

/** Silueta de un solo color: cuerpo con los ojos recortados y sombrero (icono temático de Android). */
function monoSvg(color) {
  return svgG(T.character, svgG(T.narrow, `<g clip-path="url(#mono-cut)"><path fill="${color}" fill-rule="evenodd" d="${SLIME} ${EYES.map(eyeOutline).join(' ')}"/></g>` +
    svgG(T.hat, `<path fill="${color}" d="${HAT.cone}"/><path fill="${color}" d="${HAT.brim}"/>`)))
}

const svgDoc = (vb, w, h, inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="${w}" height="${h}">${DEFS}${inner}</svg>`
/** Icono de escritorio y diseño: esquinas redondeadas, fondo y personaje. */
const iconSvg = (size) => svgDoc('0 0 100 100', size, size, `<g clip-path="url(#round)">${backgroundSvg()}${characterSvg()}</g>`)
/** Primer plano del lanzador: el personaje solo, sobre transparente, en el lienzo de 108 dp. */
const foregroundSvg = (size) => svgDoc('0 0 108 108', size, size, svgG(T.launcher, characterSvg()))
/** Vista previa del lanzador: 108 dp recortados en círculo (72 dp visibles), color y temático. */
const androidPreviewSvg = () => svgDoc('0 0 232 108', 696, 324,
  `<rect width="232" height="108" fill="#5B6B79"/>` +
  `<g clip-path="url(#launcher)">${svgG(T.launcher, backgroundSvg() + characterSvg())}</g>` +
  `<g transform="translate(124 0)"><g clip-path="url(#launcher)"><rect width="108" height="108" fill="${C.monoBg}"/>${svgG(T.launcher, monoSvg(C.mono))}</g></g>`)

// ---------- Android ----------
const argb = (hex, a = 1) => '#' + Math.round(a * 255).toString(16).padStart(2, '0').toUpperCase() + hex.slice(1).toUpperCase()
/** Punto del lienzo de 100 en el de 108 dp (como T.launcher). */
const dp = (x, y) => [54 + (x - 50) * LAUNCHER, 54 + (y - 52) * LAUNCHER]
const VECTOR = `<vector xmlns:android="http://schemas.android.com/apk/res/android" xmlns:aapt="http://schemas.android.com/aapt"
    android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">`
const header = (what) => `<?xml version="1.0" encoding="utf-8"?>\n<!-- Generado por design/icon/gen-icon.mjs, no editar a mano. ${what} -->\n`

function backgroundXml() {
  const radial = ([cx, cy], rad, stops) => `<aapt:attr name="android:fillColor"><gradient android:type="radial" android:centerX="${r(cx)}" android:centerY="${r(cy)}" android:gradientRadius="${r(rad * LAUNCHER)}">` +
    stops.map(([o, c]) => `<item android:offset="${o}" android:color="${c}"/>`).join('') + `</gradient></aapt:attr>`
  return header('Fondo del lanzador: degradado ciruela y brillo rosa detrás del slime.') + VECTOR + `
    <path android:pathData="M0 0H108V108H0Z">${radial(dp(50, 48), 62, [[0, argb(C.bg[0])], [1, argb(C.bg[1])]])}</path>
    <path android:pathData="M0 0H108V108H0Z">${radial(dp(50, 56), 44, [[0, argb(C.body[1], 0.34)], [1, argb(C.body[1], 0)]])}</path>
</vector>
`
}

function monochromeXml() {
  const fill = (d, evenOdd = false) => `<path android:fillColor="#FF000000"${evenOdd ? ' android:fillType="evenOdd"' : ''} android:pathData="${d}"/>`
  const inner = `<group><clip-path android:pathData="${MONO_CUT}"/>${fill(`${SLIME} ${EYES.map(eyeOutline).join(' ')}`, true)}</group>` +
    xmlG(T.hat, fill(HAT.cone) + fill(HAT.brim))
  return header('Icono temático de Android 13+: silueta del slime con el sombrero y los ojos recortados.') + VECTOR + `
    ${xmlG(T.launcher, xmlG(T.character, xmlG(T.narrow, inner)))}
</vector>
`
}

// ---------- salida ----------
const tmp = mkdtempSync(join(tmpdir(), 'potion-icon-'))
/** Pinta un SVG a PNG de w×h con fondo transparente. */
function render(name, svg, w, h) {
  const html = join(tmp, name + '.html')
  writeFileSync(html, `<!doctype html><style>body{margin:0}svg{display:block}</style>${svg}`)
  const png = join(tmp, name + '.png')
  execFileSync(BROWSER, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--default-background-color=00000000',
    `--window-size=${w},${h}`, `--screenshot=${png}`, pathToFileURL(html).href], { stdio: 'ignore' })
  return png
}

writeFileSync(join(here, 'potion-icon.svg'), `<!-- Icono de Potion: slime orchid con sombrero de bruja. Generado por design/icon/gen-icon.mjs, no editar a mano. -->\n${iconSvg(512)}\n`)
copyFileSync(render('icon', iconSvg(512), 512, 512), join(here, 'potion-icon-512.png'))
copyFileSync(join(here, 'potion-icon-512.png'), join(root, 'app', 'desktopApp', 'src', 'main', 'resources', 'potion-icon.png'))
copyFileSync(render('android', androidPreviewSvg(), 696, 324), join(here, 'android-preview.png'))

const DENSITIES = { mdpi: 108, hdpi: 162, xhdpi: 216, xxhdpi: 324, xxxhdpi: 432 }
for (const [d, px] of Object.entries(DENSITIES)) {
  mkdirSync(join(res, `mipmap-${d}`), { recursive: true })
  copyFileSync(render(`fg-${d}`, foregroundSvg(px), px, px), join(res, `mipmap-${d}`, 'ic_launcher_foreground.png'))
}
writeFileSync(join(res, 'drawable', 'ic_launcher_background.xml'), backgroundXml())
writeFileSync(join(res, 'drawable', 'ic_launcher_monochrome.xml'), monochromeXml())
