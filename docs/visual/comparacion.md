# Comparación visual web ↔ Compose (tarjeta c02c)

Pasada visual según `guia.md`: tema, kit, tablero, sesiones, clarify y chat
(1.1–1.4) contra sus referencias. Cada pantalla va en su tabla por
dispositivo, con parejas lado a lado Compose | Web en claro y en oscuro:
teléfono (390×844) y tableta (800×1280 portrait, como las referencias de
1600×2560 @320).

Método: hub de prueba real con los mismos datos semilla (sesiones Haiku,
tablero con evidencia y FAIL, hilo agente↔agente, chat con avisos, tool calls
y veredicto). Capturas Playwright (`web/e2e/visual-pass.spec.ts`, `?theme=`
forzado). Las web viven en `web-c02c/` (copia comprometida de
`.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/`); las referencias en
`compose/`. Donde no hay referencia Compose se dice y la tabla es solo web.

El chat 1.1 se repasa aquí sobre el main: ruta `/session/:id` con el
`ChatView` real cableado por la 1.1.

## Tablero (vista viva, pipeline, veredictos)

Teléfono:

| | Compose | Web |
|---|---|---|
| claro | <img src="compose/board-light-phone.png" width="260"> | <img src="web-c02c/web-board-light-phone.png" width="260"> |
| oscuro | <img src="compose/board-dark-phone.png" width="260"> | <img src="web-c02c/web-board-dark-phone.png" width="260"> |

Tableta:

| | Compose | Web |
|---|---|---|
| claro | <img src="compose/board-light-tablet.png" width="260"> | <img src="web-c02c/web-board-light-tablet.png" width="260"> |
| oscuro | <img src="compose/board-dark-tablet.png" width="260"> | <img src="web-c02c/web-board-dark-tablet.png" width="260"> |

## Detalle de tarjeta (PASS)

Teléfono:

| | Compose | Web |
|---|---|---|
| claro | <img src="compose/card-detail-light-phone.png" width="260"> | <img src="web-c02c/web-card-detail-light-phone.png" width="260"> |
| oscuro | <img src="compose/card-detail-dark-phone.png" width="260"> | <img src="web-c02c/web-card-detail-dark-phone.png" width="260"> |

Tableta:

| | Compose | Web |
|---|---|---|
| claro | <img src="compose/card-detail-light-tablet.png" width="260"> | <img src="web-c02c/web-card-detail-light-tablet.png" width="260"> |
| oscuro | <img src="compose/card-detail-dark-tablet.png" width="260"> | <img src="web-c02c/web-card-detail-dark-tablet.png" width="260"> |

## Detalle de tarjeta (gates en rojo; sin referencia Compose, solo web)

Teléfono:

| | Web |
|---|---|
| claro | <img src="web-c02c/web-card-gates-light-phone.png" width="260"> |
| oscuro | <img src="web-c02c/web-card-gates-dark-phone.png" width="260"> |

Tableta:

| | Web |
|---|---|
| claro | <img src="web-c02c/web-card-gates-light-tablet.png" width="260"> |
| oscuro | <img src="web-c02c/web-card-gates-dark-tablet.png" width="260"> |

## Sesiones (portada Chats)

Teléfono (`home-*`):

| | Compose | Web |
|---|---|---|
| claro | <img src="compose/home-light-phone.png" width="260"> | <img src="web-c02c/web-sessions-light-phone.png" width="260"> |
| oscuro | <img src="compose/home-dark-phone.png" width="260"> | <img src="web-c02c/web-sessions-dark-phone.png" width="260"> |

Tableta (`home-*`):

| | Compose | Web |
|---|---|---|
| claro | <img src="compose/home-light-tablet.png" width="260"> | <img src="web-c02c/web-sessions-light-tablet.png" width="260"> |
| oscuro | <img src="compose/home-dark-tablet.png" width="260"> | <img src="web-c02c/web-sessions-dark-tablet.png" width="260"> |

La fila `agent_tasks` (aviso de tareas) sale en la vista `/tasks`:

Teléfono (`agent-tasks-*`):

| | Compose | Web |
|---|---|---|
| claro | <img src="compose/agent-tasks-light-phone.png" width="260"> | <img src="web-c02c/web-agent-tasks-light-phone.png" width="260"> |
| oscuro | <img src="compose/agent-tasks-dark-phone.png" width="260"> | <img src="web-c02c/web-agent-tasks-dark-phone.png" width="260"> |

Tableta (`agent-tasks-*`):

| | Compose | Web |
|---|---|---|
| claro | <img src="compose/agent-tasks-light-tablet.png" width="260"> | <img src="web-c02c/web-agent-tasks-light-tablet.png" width="260"> |
| oscuro | <img src="compose/agent-tasks-dark-tablet.png" width="260"> | <img src="web-c02c/web-agent-tasks-dark-tablet.png" width="260"> |

## Hilo agente↔agente (`sessions-*`, vista `thread_view`)

Teléfono:

| | Compose | Web |
|---|---|---|
| claro | <img src="compose/sessions-light-phone.png" width="260"> | <img src="web-c02c/web-threadview-light-phone.png" width="260"> |
| oscuro | <img src="compose/sessions-dark-phone.png" width="260"> | <img src="web-c02c/web-threadview-dark-phone.png" width="260"> |

Tableta:

| | Compose | Web |
|---|---|---|
| claro | <img src="compose/sessions-light-tablet.png" width="260"> | <img src="web-c02c/web-threadview-light-tablet.png" width="260"> |
| oscuro | <img src="compose/sessions-dark-tablet.png" width="260"> | <img src="web-c02c/web-threadview-dark-tablet.png" width="260"> |

## Chat: streaming (burbuja propia, avisos, compositor y pie)

Teléfono (Compose solo tiene claro; en oscuro no hay referencia de teléfono):

| | Compose | Web |
|---|---|---|
| claro | <img src="compose/chat-streaming-light-phone.png" width="260"> | <img src="web-c02c/web-chat-light-phone.png" width="260"> |
| oscuro | sin referencia | <img src="web-c02c/web-chat-dark-phone.png" width="260"> |

Tableta (Compose solo tiene oscuro; en claro no hay referencia de tableta):

| | Compose | Web |
|---|---|---|
| claro | sin referencia | <img src="web-c02c/web-chat-light-tablet.png" width="260"> |
| oscuro | <img src="compose/chat-streaming-dark-tablet.png" width="260"> | <img src="web-c02c/web-chat-dark-tablet.png" width="260"> |

## Chat: herramientas plegables

Teléfono:

| | Compose | Web |
|---|---|---|
| claro | <img src="compose/chat-tools-light-phone.png" width="260"> | <img src="web-c02c/web-chat-tools-light-phone.png" width="260"> |
| oscuro | <img src="compose/chat-tools-dark-phone.png" width="260"> | <img src="web-c02c/web-chat-tools-dark-phone.png" width="260"> |

Tableta:

| | Compose | Web |
|---|---|---|
| claro | <img src="compose/chat-tools-light-tablet.png" width="260"> | <img src="web-c02c/web-chat-tools-light-tablet.png" width="260"> |
| oscuro | <img src="compose/chat-tools-dark-tablet.png" width="260"> | <img src="web-c02c/web-chat-tools-dark-tablet.png" width="260"> |

## Chat: aviso de otro agente (una fila «Name replied →» por hilo)

Teléfono (Compose no tiene oscuro de teléfono):

| | Compose | Web |
|---|---|---|
| claro | <img src="compose/chat-agent-notice-light-phone.png" width="260"> | <img src="web-c02c/web-thread-light-phone.png" width="260"> |
| oscuro | sin referencia | <img src="web-c02c/web-thread-dark-phone.png" width="260"> |

Tableta (Compose no tiene oscuro de tableta):

| | Compose | Web |
|---|---|---|
| claro | <img src="compose/chat-agent-notice-light-tablet.png" width="260"> | <img src="web-c02c/web-thread-light-tablet.png" width="260"> |
| oscuro | sin referencia | <img src="web-c02c/web-thread-dark-tablet.png" width="260"> |

## Chat: veredicto FAIL (sin referencia Compose, solo web)

Teléfono:

| | Web |
|---|---|
| claro | <img src="web-c02c/web-chat-verdict-light-phone.png" width="260"> |
| oscuro | <img src="web-c02c/web-chat-verdict-dark-phone.png" width="260"> |

Tableta:

| | Web |
|---|---|
| claro | <img src="web-c02c/web-chat-verdict-light-tablet.png" width="260"> |
| oscuro | <img src="web-c02c/web-chat-verdict-dark-tablet.png" width="260"> |

## Clarify / RequestCard (permiso, preguntas, plan)

Teléfono:

| | Compose | Web |
|---|---|---|
| claro | <img src="compose/chat-clarify-light-phone.png" width="260"> | <img src="web-c02c/web-clarify-light-phone.png" width="260"> |
| oscuro | <img src="compose/chat-clarify-dark-phone.png" width="260"> | <img src="web-c02c/web-clarify-dark-phone.png" width="260"> |

Tableta:

| | Compose | Web |
|---|---|---|
| claro | <img src="compose/chat-clarify-light-tablet.png" width="260"> | <img src="web-c02c/web-clarify-light-tablet.png" width="260"> |
| oscuro | <img src="compose/chat-clarify-dark-tablet.png" width="260"> | <img src="web-c02c/web-clarify-dark-tablet.png" width="260"> |

## Kit (solo web, sin referencia Compose: componentes de `componentes.md`)

Teléfono:

| | Web |
|---|---|
| claro | <img src="web-c02c/web-kit-light-phone.png" width="260"> |
| oscuro | <img src="web-c02c/web-kit-dark-phone.png" width="260"> |

Tableta:

| | Web |
|---|---|
| claro | <img src="web-c02c/web-kit-light-tablet.png" width="260"> |
| oscuro | <img src="web-c02c/web-kit-dark-tablet.png" width="260"> |

## Qué se igualó en esta pasada

- **Tema**: colores exactos de `PotionColors.kt`; `primaryHover`, `scrim`,
  `bubbleMe/onBubbleMe`, alias `--bg/--surface/…`, espaciados, radios,
  `--dur: 180ms`; Inter + JetBrains Mono en `web/public/fonts`;
  `focus-visible`, iconos `.i`, `prefers-reduced-motion`; `?theme=` global.
- **Kit**: Secondary `surface3`, `IconAction` circular, `StatusPill` 10×4/8×2,
  `GroupCard` lg/16, `SegmentChip` sin borde, `Sheet` xl en escritorio,
  `MiniSpinner` 1 vuelta/s, `RequestCard` con `warnFill` al 50%.
- **Tablero**: vars `--potion-*`, `StatusDot` 8dp, animaciones Motion,
  `needs-you` solo-contorno que respira, chips `SegmentChip`, 1 columna en
  teléfono/tableta como las referencias.
- **Detalle**: volver Ghost, `Mark done` a todo lo ancho (`BottomAction`).
- **Sesiones**: `agent_tasks` como aviso `warnBg`.
- **Chat**: burbuja propia oscura lg con esquina 6px, agente a todo lo ancho,
  herramientas plegables, aviso Potion, una fila «Name replied →» por hilo
  (grupos con nombre y cuenta), compositor estilo Claude Code, pie a la
  derecha, veredicto FAIL. Todo en inglés.
- **Enlaces y controles**: sin azul/morado subrayado (títulos y nav con
  estilo kit), chips con etiqueta humana («In progress», no `in_progress`),
  `select`/`input` con estilo kit, móvil a pantalla completa sin caja.
- **Shell**: navegación superior en teléfono/tableta (como Compose) y sidebar
  lateral desde 1024px (como el prototipo desktop).

## Diferencias que quedan (no bloquean)

1. **Grupo surface sobre fondo surface** (sección Cards del kit): invisible,
   igual que en Compose (`GroupCard` sin borde). Fiel al original.
2. **Anillo de uso**: texto mono con % (1.1) en vez del SVG del prototipo.
   Pendiente de 5.1 (mascotas/SVG) o de 1.1.
3. **Ajustes**: hay referencias Compose (`settings-*`) pero la pantalla web
   es de la fase 4.3 y no existe todavía. Fuera de alcance.
4. **Parejas sin referencia Compose**: streaming en oscuro-teléfono y
   claro-tableta, aviso de agente en oscuro (teléfono y tableta), detalle de
   gates y veredicto FAIL. Se enseñan solo web hasta que haya referencias.
