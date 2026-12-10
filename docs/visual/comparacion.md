# Comparación visual web ↔ Compose (tarjeta c02c)

Pasada visual según `guia.md`: tema, kit, tablero, sesiones, clarify y chat
(1.1–1.4) contra sus referencias. Cada pareja va lado a lado: Compose a la
izquierda, web a la derecha, en claro y en oscuro, teléfono (390×844) y
tableta (800×1280 portrait, como las referencias de 1600×2560 @320).

Método: hub de prueba real con los mismos datos semilla que las referencias
de Compose (sesiones Haiku, tablero con evidencia y FAIL, hilo agente↔agente,
chat con avisos y veredicto). Capturas Playwright en
`../../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/` (spec
`web/e2e/visual-pass.spec.ts`, `?theme=` forzado). Las referencias viven en
`compose/`.

El chat 1.1 se repasa aquí con vista previa `?view=chat` (su cableado final
es de la tarjeta 0a7e525d, aún en curso): el CSS es el definitivo y sus
capturas salen del `ChatPage` real.

## Tablero (vista viva, pipeline, veredictos)

| | Compose teléfono | Web teléfono | Web tableta |
|---|---|---|---|
| claro | <img src="compose/board-light-phone.png" width="260"> | <img src="../../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/web-board-light-phone.png" width="260"> | <img src="../../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/web-board-light-tablet.png" width="260"> |
| oscuro | <img src="compose/board-dark-phone.png" width="260"> | <img src="../../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/web-board-dark-phone.png" width="260"> | <img src="../../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/web-board-dark-tablet.png" width="260"> |

Referencia tableta extra: `compose/board-light-tablet.png`,
`compose/board-dark-tablet.png` — misma estructura en 1 columna.

## Detalle de tarjeta (gates, evidencia, PASS y gate rojo)

| | Compose teléfono | Web teléfono | Web tableta |
|---|---|---|---|
| claro (PASS) | <img src="compose/card-detail-light-phone.png" width="260"> | <img src="../../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/web-card-detail-light-phone.png" width="260"> | <img src="../../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/web-card-detail-light-tablet.png" width="260"> |
| oscuro (gates) | <img src="compose/card-detail-dark-phone.png" width="260"> | <img src="../../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/web-card-gates-dark-phone.png" width="260"> | <img src="../../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/web-card-gates-dark-tablet.png" width="260"> |

Referencias tableta extra: `compose/card-detail-light-tablet.png`,
`compose/card-detail-dark-tablet.png`.

## Sesiones (portada Chats + archivadas)

| | Compose teléfono | Web teléfono | Web tableta |
|---|---|---|---|
| claro | <img src="compose/home-light-phone.png" width="260"> | <img src="../../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/web-sessions-light-phone.png" width="260"> | <img src="../../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/web-sessions-light-tablet.png" width="260"> |
| oscuro | <img src="compose/home-dark-tablet.png" width="260"> | <img src="../../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/web-sessions-dark-phone.png" width="260"> | <img src="../../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/web-sessions-dark-tablet.png" width="260"> |

`sessions-*-phone/tablet.png` enseñan lo mismo con el hilo abierto.
La fila `agent_tasks` (aviso de tareas) sale en la misma captura web
(`compose/agent-tasks-light-phone.png`, `compose/agent-tasks-dark-tablet.png`).

## Chat: streaming (burbuja propia, avisos, compositor y pie)

| | Compose | Web teléfono | Web tableta |
|---|---|---|---|
| claro | <img src="compose/chat-streaming-light-phone.png" width="260"> | <img src="../../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/web-chat-light-phone.png" width="260"> | <img src="../../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/web-chat-light-tablet.png" width="260"> |
| oscuro | <img src="compose/chat-streaming-dark-tablet.png" width="260"> | <img src="../../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/web-chat-dark-phone.png" width="260"> | <img src="../../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/web-chat-dark-tablet.png" width="260"> |

Herramientas y pie con anillo (`compose/chat-tools-light-phone.png`,
`compose/chat-tools-dark-phone.png`): mismo `web-chat-*` (pie visible abajo).

## Chat: veredicto FAIL

| | Web teléfono | Web tableta |
|---|---|---|
| claro | <img src="../../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/web-chat-verdict-light-phone.png" width="260"> | <img src="../../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/web-chat-verdict-light-tablet.png" width="260"> |
| oscuro | <img src="../../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/web-chat-verdict-dark-phone.png" width="260"> | <img src="../../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/web-chat-verdict-dark-tablet.png" width="260"> |

## Chat: aviso de otro agente (fila `agent_notice_row`)

| | Compose | Web teléfono | Web tableta |
|---|---|---|---|
| claro | <img src="compose/chat-agent-notice-light-phone.png" width="260"> | <img src="../../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/web-thread-light-phone.png" width="260"> | <img src="../../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/web-thread-light-tablet.png" width="260"> |
| oscuro | <img src="compose/chat-agent-notice-dark-phone.png" width="260"> | <img src="../../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/web-thread-dark-phone.png" width="260"> | <img src="../../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/web-thread-dark-tablet.png" width="260"> |

## Clarify / RequestCard (permiso, preguntas, plan)

| | Compose teléfono | Web teléfono | Web tableta |
|---|---|---|---|
| claro | <img src="compose/chat-clarify-light-phone.png" width="260"> | <img src="../../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/web-clarify-light-phone.png" width="260"> | <img src="../../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/web-clarify-light-tablet.png" width="260"> |
| oscuro | <img src="compose/chat-clarify-dark-phone.png" width="260"> | <img src="../../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/web-clarify-dark-phone.png" width="260"> | <img src="../../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/web-clarify-dark-tablet.png" width="260"> |

Referencias tableta extra: `compose/chat-clarify-light-tablet.png`,
`compose/chat-clarify-dark-tablet.png` (mismo esqueleto `RequestCard`).

## Kit (solo web, sin referencia Compose: componentes de `componentes.md`)

| | Web teléfono | Web tableta |
|---|---|---|
| claro | <img src="../../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/web-kit-light-phone.png" width="260"> | <img src="../../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/web-kit-light-tablet.png" width="260"> |
| oscuro | <img src="../../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/web-kit-dark-phone.png" width="260"> | <img src="../../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f/web-kit-dark-tablet.png" width="260"> |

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
  herramientas plegables, aviso Potion, filas de agentes, compositor estilo
  Claude Code, pie a la derecha, veredicto FAIL. Cableado real pendiente de
  1.1 (vista `?view=chat` provisional); además se arregló que `setHubClient`
  nunca se llamaba (el `ChatPage` cargaba vacío).
- **Shell**: navegación superior en teléfono/tableta (como Compose) y sidebar
  lateral desde 1024px (como el prototipo desktop).

## Diferencias que quedan (no bloquean)

1. **Selector de environment**: `<select>` nativo en la lista de chats;
   el prototipo usa `.sel` en píldora. Cosmético, pendiente de 2.2.
2. **Grupo surface sobre fondo surface** (sección Cards del kit): invisible,
   igual que en Compose (`GroupCard` sin borde). Fiel al original.
3. **Anillo de uso**: texto mono con % (1.1) en vez del SVG del prototipo.
   Pendiente de 5.1 (mascotas/SVG) o de 1.1.
4. **Ajustes** (`settings-*.png`): la pantalla es de la fase 4.3, no existe
   en la web todavía. Fuera de alcance.
