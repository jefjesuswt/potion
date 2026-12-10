# Comparación visual web ↔ Compose (tarjeta c02cbdf9)

Pasada visual para igualar la web a Compose (la UI más bonita), según
`guia.md`. Orden de la tarjeta: tema, kit, tablero, sesiones y clarify.
**El chat queda fuera**: la tarjeta 1.1 (`0a7e525d`, chat + compositor) sigue
en curso; cuando entre en `main` se rebasa y se repasa el chat
(`chat-streaming-*`, `chat-tools-*`, `chat-agent-notice-*`).

Método: la web se sirve desde un hub de prueba con datos semilla (tablero con
tarjetas en curso + PASS con evidencia y gates rojos; sesiones 1.3 con hilo
agente↔agente), igual que las referencias de Compose. Capturas web en
`../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/` (spec
`web/e2e/visual-pass.spec.ts` + `kit.spec.ts` + `requests.spec.ts`),
forzando `?theme=light|dark`. Teléfono = 390×844 CSS px, escritorio = 1280×800
(proxies de los 1080×2400 teléfono y 1600×2560 tableta @320 de Compose).

## Parejas

| Pantalla | Referencia Compose | Web claro/oscuro × teléfono/escritorio |
|---|---|---|
| Kit (botones, chips, tarjetas, filas, pestañas, hoja, toast, vacíos, carga, avisos) | (kit, sin referencia Compose: componentes de `componentes.md`) | `web-kit-light/desktop.png`, `web-kit-dark-desktop.png`, `web-kit-light-390.png`, `web-kit-dark-390.png` (+ `-sheet`) |
| Tablero (vista viva, pipeline, veredictos) | `board-light-phone.png`, `board-dark-phone.png`, `board-light-tablet.png`, `board-dark-tablet.png` | `web-board-light-phone.png`, `web-board-dark-phone.png`, `web-board-light-desktop.png`, `web-board-dark-desktop.png` |
| Detalle de tarjeta (gates, evidencia, PASS) | `card-detail-light-phone.png`, `card-detail-dark-phone.png`, `card-detail-light-tablet.png`, `card-detail-dark-tablet.png` | `web-card-detail-…` (PASS + evidencia) y `web-card-gates-…` (gate rojo + log) en las 4 combinaciones |
| Sesiones (chats, agent_tasks, archivadas, hilo) | `sessions-light-phone.png`, `sessions-dark-phone.png`, `sessions-light-tablet.png`, `sessions-dark-tablet.png` | `web-sessions-…` (lista) y `web-thread-…` (hilo s-you-1 → s-agent-1) en las 4 combinaciones |
| Clarify / RequestCard (permiso, preguntas, plan) | `chat-clarify-light-phone.png`, `chat-clarify-dark-phone.png`, `chat-clarify-light-tablet.png`, `chat-clarify-dark-tablet.png` | `web-clarify-light-desktop.png`, `web-clarify-dark-desktop.png`, `web-clarify-light-390.png`, `web-clarify-dark-390.png` (página `/requests` en dev: mismo esqueleto `RequestCard` que montará el chat en 1.1) |
| Chat (streaming, herramientas, avisos de agente) | `chat-streaming-*`, `chat-tools-*`, `chat-agent-notice-*` | **Pendiente de 1.1 en main**: repasar al rebasar |

## Qué se igualó en esta pasada

- **Tema** (`web/src/theme/tokens.ts`, `style.css`): colores exactos de
  `PotionColors.kt`; añadidos `primaryHover`, `scrim`, `bubbleMe/onBubbleMe` y
  alias `--bg/--surface/…` de la guía; espaciados `--s1…s10`, radios
  `--r-xs…pill`, duración `--dur: 180ms`; tipografías Inter Variable +
  JetBrains Mono (`web/public/fonts/`, servidas desde `dist/fonts/`);
  `focus-visible` con `--focus`; iconos `.i/.i-sm/.i-lg` (trazo 1.8);
  `prefers-reduced-motion` apaga animaciones; `?theme=` fuerza el tema en toda
  la web para las capturas.
- **Kit**: Secondary = `surface3` (era `surface2`), Ghost transparente,
  Danger sin borde; `IconAction` circular con `active = surface3+fg`;
  `StatusPill` 10×4/8×2 con SemiBold; `InsetCard md/12`, `GroupCard`
  (tone surface) `lg(20)/16`, `selected = surface3` sin contorno; `ListRow`
  título 14/600 + subtítulo 12 en su tono, hover `surface2`, selected
  `surface3`; `Tabs` = `SegmentChip` Primary sin borde (7×14); `Sheet` móvil
  16px arriba y diálogo `xl(28)` con sombra en escritorio, backdrop `scrim`;
  `Spinner` = `MiniSpinner` (arco 110° + punto, 1 vuelta/s) + claves
  `pulse/breathe/pop/shake`; `RequestCard` = `GroupCard` + borde
  `warnFill` al 50% esperando, mono JetBrains, comentario con borde warn.
- **Tablero** (`board.css`): variables `--potion-*` (antes `--border` sueltos
  con colores de GitHub); `StatusDot` 8dp; actividad por paso (spin 1s,
  pulse 1.6/1.5s, pop 300ms, shake 400ms); `needs-you` = contorno warnFill
  1.5dp que respira en el contorno (ya no funde la tarjeta); chips =
  `SegmentChip`; tiles sin estiramientos (chip/enlace/checkbox alineados).
- **Detalle**: volver = botón Ghost (era un botón nativo con borde a todo lo
  ancho); chip y controles alineados; `Mark done` a todo lo ancho
  (`BottomAction`).
- **Sesiones**: fila `agent_tasks` = aviso `warnBg` a todo lo ancho (era un
  enlace en línea); navegación con píldoras.

## Diferencias que quedan (no bloquean)

1. **Estructura del shell**: la web usa navegación superior
   (Board/Chats/Sessions) y columna de 960px; Compose usa sidebar + paneles
   y columnas de 560–720dp. Viene de las tarjetas 1.x, no de esta pasada.
2. **Selector de environment**: `<select>` nativo sin estilizar en la lista
   de chats; el prototipo usa `.sel` en píldora. Cosmético, pendiente de 2.2.
3. **Grupo surface sobre fondo surface** (sección Cards del kit): invisible,
   igual que en Compose (`GroupCard` sin borde). Fiel al original.
4. **Tableta**: las capturas «desktop» son 1280×800, no 1600×2560 @320; el
   layout responde igual (chips en ≥700px, pestañas debajo).
5. **Chat**: sin repasar hasta que 1.1 entre en main (ver tabla).
