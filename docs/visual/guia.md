# Guía visual: de Compose (la UI más bonita) a la web

Fuente de verdad para que la web se parezca a Compose. Todo sale del código
(`app/ui/…`, `PotionColors`, `PotionTheme`) y de los prototipos
(`design/prototypes/assets/potion.css`, oklch → sRGB). Capturas de referencia en
`docs/visual/compose/<pantalla>-<tema>-<tamaño>.png`, tomadas en el emulador
(emulator-5556, 1080×2400 teléfono y 1600×2560 tableta simulada con `wm size`,
densidad 320) en claro y en oscuro.

Método: app emparejada a un hub aislado con datos semilla (4 sesiones Haiku
reales: lectura, Bash con permiso manual, pregunta AskUserQuestion, plan;
tablero del `seed-board` con evidencia y un FAIL; una tarea de agente marcada
en el hub). Los equivalentes CSS apuntan a `web/src/theme` (los nombres de
`tokens.ts` ya son los mismos que los roles de Compose).

## 1. Tipografía

Familia: **Inter Variable** (texto) y **JetBrains Mono** (código). Sin color en
la base: el texto hereda el del contenedor (`PotionTheme.kt:63-64`).
Origen: `app/ui/src/commonMain/kotlin/dev/potion/ui/theme/PotionTheme.kt:40-76`.

| Estilo M3 | Tamaño / peso / interlineado | CSS |
|---|---|---|
| `bodyLarge` (burbuja propia, texto chat) | 15sp / Regular / 22sp | `font-size:15px; line-height:22px` |
| `bodyMedium` (burbuja agente, markdown) | 14sp / Regular / 20sp | `font-size:14px; line-height:20px` (`body` del prototipo) |
| `bodySmall` (secundario, `muted`) | 12sp / Regular / 16sp | `font-size:12px; line-height:16px; color:var(--muted)` |
| `labelLarge` (botones, chips con icono) | 14sp / Medium / 20sp | `font-weight:500` |
| `labelMedium` (chips, filtros) | 12sp / Medium / 16sp | `font-weight:500` |
| `labelSmall` (cabeceras de sección) | 11sp / Medium / 14sp, `muted` | `font-size:11px; text-transform:uppercase` aprox. |
| `titleSmall` (títulos de tarjeta RequestCard) | 14sp / SemiBold / 20sp | `font-weight:600` |
| `titleMedium` | 16sp / SemiBold / 22sp | `font-weight:600` |
| `titleLarge` (título de pantalla) | 20sp / SemiBold / 26sp | `font-weight:600` |
| `headlineSmall` (números grandes) | 24sp / SemiBold / 30sp | `font-weight:600` |
| Código (`code, .mono` en el prototipo) | JetBrains Mono, 0.92em | `font-family:var(--mono); font-size:0.92em` |

## 2. Espaciados, radios, elevaciones y sombras

- Escala de espacio base 4dp (`potion.css:56-63`): `--s1:4px; --s2:8px; --s3:12px;
  --s4:16px; --s5:20px; --s6:24px; --s8:32px; --s10:40px`. En Compose los
  paddings habituales son 8/12/14/16 (burbujas 14×10 en `Bubbles.kt:30`,
  `InsetCard` 12 en `InsetCard.kt:35`, `GroupCard` 16 con `spacing` 12 en
  `Surfaces.kt:45-49`).
- Radios (`PotionTheme.kt:24-32` → `potion.css:54`): xs 8, sm 12, md 16, lg 20,
  xl 28, píldora total. CSS: `--r-xs:8px … --r-pill:999px`.
- Elevación casi siempre **cero**: las superficies se separan por color y borde
  de 1dp (`border`), no por sombra. Sombras solo en: menú flotante 8dp
  (`components/Menus.kt:71` → `.menu`: `0 0 0 1px var(--border), 0 18px 40px
  -16px` sombra), panel lateral del tablero 12dp (`board/BoardRoute.kt:202`),
  arrastre de columna 12dp (`board/BoardScreen.kt:149`), avatar de navegación
  6dp (`app/SidebarNav.kt:96`). Diálogo (prototipo): `0 30px 80px -30px` sombra.

## 3. Colores por rol

Origen: `ui/theme/PotionColors.kt:34-59` (sRGB ya convertido del oklch del
prototipo). CSS: las mismas claves en `:root` / `[data-theme="dark"]` y en
`web/src/theme/tokens.ts` (`Light`/`Dark`).

| Rol | Claro | Oscuro | CSS |
|---|---|---|---|
| `bg` (fondo) | #F3F4F6 | #0B0C0E | `--bg` |
| `surface` (tarjetas, burbuja agente) | #FFFFFF | #141517 | `--surface` |
| `surface2` (inset por defecto, chips) | #ECEEF0 | #1E1F22 | `--surface-2` |
| `surface3` (seleccionado, botón secundario) | #E0E2E5 | #2B2D30 | `--surface-3` |
| `fg` (texto) | #17181B | #EDEEF1 | `--fg` |
| `muted` (secundario) | #585B61 | #A1A5AB | `--muted` |
| `border` (1dp) | #DEE0E3 | #26282B | `--border` |
| `primary` (botón principal, negro↔blanco) | #0E0F12 | #F1F2F4 | `--primary` |
| `onPrimary` | #FCFCFC | #0E0F12 | `--on-primary` |
| `bubbleMe` / `onBubbleMe` (burbuja propia oscura) | #17181B / #F8F8F8 | #313337 / #F5F5F5 | `--bubble-me` / `--on-bubble-me` |
| `ok` / `okBg` | #137738 / #DCF7E1 | #6FD087 / #1A3520 | `--ok` / `--ok-bg` |
| `info` / `infoBg` | #145EC1 / #E2F0FF | #7FB7FF / #1A2E4C | `--info` / `--info-bg` |
| `warn` / `warnBg` / `warnFill` | #8A5100 / #FFEECB / #F2B036 | #F7C15F / #422B06 / #F2B036 | `--warn*` |
| `err` / `errBg` | #BE2323 / #FFE9E5 | #FF8880 / #4E201E | `--err` / `--err-bg` |
| `orange` (acento, modo Auto) | #C2410C | #FF9A52 | (sin var: añadir `--accent`) |
| `focus` (anillo de foco) | #276ED2 | #7FB7FF | `--focus` |

Tonos (`Tone`, `Surfaces.kt:51-64`): Neutral surface2/fg, Ok/Info/Warn/Err
fondo+texto del rol. Regla de la casa (`PotionColors.kt:9-10` y `tokens.ts`):
la interfaz es neutra — el color lo ponen las mascotas (paleta en
`ui/mascot/MascotPalette.kt:23-30`, iguales en ambos temas); los estados
siempre van con texto o forma, nunca solo color.

## 4. Iconografía

Set propio de trazo (`ui/components/Icons.kt:11-69`): 24×24, trazo 1.8,
extremos y uniones redondeados (igual que `.i` del prototipo:
`stroke-width:1.8`). Tamaños en uso: 12 (carets, menús), 14 (filtros,
trailing), 16 (líderes de fila, contenido), 18 (acciones, enviar), 20
(búsqueda), 22, 24, 28, 36 (botón redondo `Buttons.kt:41`), 44 (cabeceras).
CSS: `.i{width:18px;height:18px} .i-sm{14px} .i-lg{22px}` (`potion.css:74`).

## 5. Animaciones y transiciones

Origen: `ui/components/Motion.kt` (kit) y usos sueltos. Easing: `FastOutSlowIn`
para todo lo que respira o aparece; `Linear` para trabajo en curso.

| Qué | Duración / easing | CSS |
|---|---|---|
| Transición base (hover, caret, pestañas) | 180ms (`--dur`, `potion.css:59`) | `transition: … var(--dur)` |
| Cambio de panel (teléfono) | 260ms tween (`PhoneLayout.kt:46-47`) | `transition: transform 260ms` |
| Spinner de trabajo (arco 110° + punto) | 1 vuelta/s, Linear (`Motion.kt:47-51`) | `animation: spin 1s linear infinite` |
| Esperando a otro (3 puntos) | 1,5s, Linear (`Motion.kt:86-90`) | `animation: pulse 1.5s linear infinite` |
| Listo (anillo que respira) | 800ms ida y vuelta, FastOutSlowIn (`Motion.kt:109-113`) | `animation: ring 1.6s ease-in-out infinite alternate` |
| Aviso en tarjeta (borde 1,5dp que respira) | ciclo 2s, FastOutSlowIn (`Motion.kt:158-190`) | `animation: breathe 2s ease-in-out infinite` |
| Pop al activar (escala →1,25→1) | 150+150ms, FastOutSlowIn (`Motion.kt:125-139`) | `transition: transform 150ms` en dos pasos |
| Sacudida de error (3 oscilaciones) | 400ms, Linear (`Motion.kt:141-156`) | `animation: shake 400ms linear` |
| Contenido que crece (transcripción, avisos) | `animateContentSize` sin duración explícita | `transition: height var(--dur)` |
| Movimiento reducido | ajuste de la app o escala 0 del sistema (`app/Waiting.kt:29-42`) | `@media (prefers-reduced-motion: reduce)` apaga todo |

## 6. Densidad, burbujas, chips, tarjetas, pulsado y foco

- Densidad: base 4dp; en teléfono todo a una columna (`PhoneLayout`), en
  tableta paneles laterales (`BoardRoute`, `ResizablePane`). El texto nunca pasa
  de ~560-720dp de ancho (burbuja propia `maxWidth = 560.dp` en
  `Bubbles.kt:27`; avisos `widthIn(max = 720.dp)`).
- Burbujas: propia oscura `lg` (20dp) con padding 14×10 (`Bubbles.kt:22-30`);
  agente `surface` a todo lo ancho con el mismo padding (`Bubbles.kt:47-57`).
  CSS: `border-radius:var(--r-lg); padding:10px 14px`.
- Chips: `SegmentChip` en píldora, padding 14×7 (7×… no, 14 horizontal / 7
  vertical; con icono 6/5), estilos Primary (seleccionado = primary),
  Soft y Outline (`SegmentChip.kt:36-…`). `ReactionChip`: surface con borde
  1dp, radio 14dp, padding 12×8, mascota 28dp (`ReactionChip.kt:40-…`). CSS:
  `.seg button[aria-pressed]` con sombra `0 1px 2px` (prototipo).
- Tarjetas: `InsetCard` surface2/radio md/padding 12 (`InsetCard.kt:29-48`);
  `GroupCard` surface/radio lg(20)/padding 16 (`Surfaces.kt:45-49`);
  `RequestCard` (permisos, preguntas, planes) esqueleto común con borde de
  aviso `warnFill` al 50% y radio lg mientras espera (`RequestCard.kt:27-42`),
  región live para lector de pantalla.
- Pulsado: `clickable(role = Button)` + ripple de Material3 por defecto; sin
  colores propios de pressed en el kit. Foco: token `focus` (`:focus-visible {
  outline: 2px solid var(--focus); outline-offset: 2px }`); el teclado se
  maneja con `FocusRequester` (`PromptField.kt`, `MobileHome.kt`).
- Pie del compositor (`ComposerFooter.kt` + `chat/UsageRing.kt`): modelo y
  esfuerzo, modo de permiso y **anillo de uso** (ventana de contexto y cuota;
  a partir del 70% pasa a aviso, `QUOTA_WARN = 0.7`).

## 7. Cómo comparar (web ↔ Compose)

| Pantalla web | Referencia Compose |
|---|---|
| Portada / lista de chats | `home-<tema>-<tamaño>.png` (fila `agent_tasks` = aviso de tareas) |
| Hilo: streaming y llamadas agrupadas | `chat-streaming-light-phone.png`, `chat-tools-<tema>-<tamaño>.png` |
| Hilo: permiso / pregunta / plan | `chat-clarify-<tema>-<tamaño>.png` (esqueleto RequestCard) |
| Hilo: pie con anillo de uso | pie visible en `chat-tools-*.png` (`ComposerFooter` + `UsageRing`) |
| Tablero (columnas, pipeline, veredictos) | `board-<tema>-<tamaño>.png` |
| Detalle de tarjeta (gates, evidencia, FAIL) | `card-detail-<tema>-<tamaño>.png` |
| Sesiones sueltas | `sessions-<tema>-<tamaño>.png` |
| Tareas de agentes | `agent-tasks-<tema>-<tamaño>.png` (chips All/Ada/Kai, «from …») |
| Ajustes (tema, movimiento, usuario) | `settings-<tema>-<tamaño>.png` |

Lagunas de esta tanda (anotadas en `notes.md` de la tarjeta): streaming solo
en claro/teléfono; tarjeta de permiso no capturada (mismo esqueleto que el
clarify); fila de aviso agente↔agente dentro del hilo no provocada (el aviso
sí sale como fila `agent_tasks` en la portada).
