# Componentes de UI compartidos

## Propósito
Las piezas que se repiten en varias pantallas son componentes con parámetros. Este es el contrato y lo cumplen los dos clientes: Android/Compose en `app/ui/.../components/` y GPUI en `gpui/src/ui/kit/`. Antes de dibujar a mano una fila, una tarjeta, una pastilla o un botón de icono, se usa uno de estos componentes. Si a un componente le falta algo, se le añade un parámetro.

Cada cliente tiene un test que lee el código fuente y falla si reaparecen los patrones hechos a mano. En GPUI es `kit_rule_test.rs`; en Compose, `ComponentRuleTest`. En la web la regla es de estilo: el CSS del kit solo usa clases `.kit-*`, nunca `data-testid` (lo hace cumplir `kit.test.tsx`: «el CSS del kit no se engancha a data-testid»).

## Grupo 1: filas, tarjetas, pastillas y botones de icono

| Componente | Compose | GPUI | Parámetros |
|---|---|---|---|
| Fila de lista | `ListRow` | `kit::list_row` | inicio (mascota o icono), título, subtítulo opcional (con su color), final, `selected`, `onClick`, densidad (`compact` / `normal` / `media`), sangría |
| Tarjeta interior | `InsetCard` (`GroupCard` es su caso por defecto) | `kit::card` | color (`surface` / `surface2` / `surface3`), radio, borde opcional, padding, `onClick`, `selected` |
| Pastilla de estado o etiqueta | `StatusPill(text, tone, size)` | `kit::pill(text, Tone, size)` | `Tone` = Neutral, Ok, Info, Warn, Err; tamaño `Normal` (10×4) o `Small` (8×2) |
| Botón de icono | `IconAction` | `kit::icon_button` | icono, descripción, tamaño (28 / 32 / 38 / 44), relleno (`Ghost` / `Surface` / `Primary`), `active` |
| Tesela de icono | `IconTile` | `kit::icon_tile` | icono, color; caja redondeada de 36 con el icono a 18 |

## Grupo 2: estructura de pantalla

| Componente | Compose | GPUI | Parámetros |
|---|---|---|---|
| Estado vacío | `EmptyState` (grande) y `EmptyHint` (una línea en `muted`) | `kit::empty_state`, `kit::empty_hint` | título, texto, acciones |
| Cargando | `LoadingBox` | `kit::loading` | texto opcional |
| Aviso (banner) | `Banner` | `kit::banner` | `Tone`, icono, título, texto, acción, `onDismiss` |
| Cabecera de pantalla | `ScreenHeader` con hueco de inicio y subtítulo | `kit::page_header` | título, subtítulo, inicio, acciones |
| Página | — | `kit::page` | cabecera + scroll + columna centrada con `max_w` |
| Hoja inferior | `PotionSheet(title, onDismiss)` | — | título con ✕ |
| Etiqueta de sección | `SectionLabel` | `kit::section_label` | `uppercase` sí/no |
| Ancho de lectura | `ReadingWidth` (860) | `kit::READING_WIDTH` | — |

## Grupo 3: controles

| Componente | Compose | GPUI | Parámetros |
|---|---|---|---|
| Botón píldora | `PrimaryPill`, `SecondaryPill` | `kit::pill_button` | id dinámico, texto, variante (`Primary` / `Ghost` / `Outline` / `Danger`), tamaño, `disabled` |
| Elección segmentada | `SegmentChip` con hueco de inicio | `kit::segment` | id, texto, `selected`, inicio opcional (mascota), estilo cuando no está elegido |
| Campo de texto | `LabeledField`, `SearchBox` y `PromptField` | `kit::pill_input`, `kit::field` | — |
| Menú | `ComposerMenu` + `MenuOption` (en `components/`) | `kit::PopoverState` + `kit::popover_card` + `menu_card` + `menu_option` | cierre con clic fuera y Escape |
| Burbujas del chat | `UserBubble`, `AgentBubble` | `kit::user_bubble`, `kit::agent_bubble` | texto o markdown, ancho máximo |
| Barra de progreso | `ProgressBar` (`progressTrackColor`) | `kit::progress` (`progress_track_color`) | fracción, color, alto; pista translúcida que contrasta sobre `surface3` |
| Placeholder traducido | `stringResource` (se recompone solo) | `kit::localized_input`, `kit::localized_textarea`, `kit::localize` / `localize_with` | clave de `tr()` (o texto calculado); `kit::relocalize_placeholders` los vuelve a traducir todos al cambiar de idioma, sin listas por pantalla |

## Grupo 4: etiquetas y piezas de dominio (Compose)

| Pieza | Compose | Qué hace |
|---|---|---|
| Nombre de carpeta | `folderName` (`components/PathLabel.kt`) | último tramo de una ruta con `/` o `\`, sin barra final; la raíz se queda como está. Para sesiones, `shortFolder` añade «No environment» |
| Ajustes de sesión | `runtimeLabel`, `modelLabel`, `effortLabel`, `modeLabel`, `contextFraction` (`components/SessionSettingsLabels.kt`) | nombre visible del runtime, modelo, esfuerzo y modo, y fracción de la ventana de contexto |
| Opciones de modelo | `ModelMenuOptions` (`components/ModelMenu.kt`) | una `MenuOption` por modelo dentro de un `ComposerMenu`, marcada la elegida; el pie del compositor y el editor de personas ponen su propio disparador |

## Iconos de entradas compartidas
La misma entrada enseña el mismo icono en los dos clientes (92fcd81a: «Agent tasks» era Layers en Android y queue en GPUI).

| Entrada | Icono | Compose | GPUI |
|---|---|---|---|
| Agent tasks (tareas de agentes) | Layers | `PotionIcons.Layers` en `AgentTasksRow` (`sessions/AgentTasksScreen.kt`) | `icon("layers", …)` en `agent_tasks_row` (`ui/sidebar_tasks.rs`) |

Lo hace cumplir `checkEntryIcons` en `scripts/invariants.ts` (falla diciendo qué cliente cambiar).

## Tipografía (GPUI)
- **Un solo tamaño de texto** en toda la app: `theme::TEXT_SIZE` (13 px), fijado una vez en la vista raíz.
- La jerarquía (títulos, nombres) va con color y `FontWeight::MEDIUM`. Nunca con tamaño, ni con SemiBold o Bold, que se veían mal con Google Sans a escala 1,2.
- La terminal conserva la negrita ANSI.
- Lo hace cumplir `one_text_size_and_no_bold_outside_the_terminal` en `kit_rule_test.rs`.
- Decidido por el usuario el 2026-11-29.

## Cliente web (React, `web/src/kit/`)

La UI única (decisión 0054) usa los mismos componentes en `web/src/kit/*.tsx`, con los tokens de `web/src/theme/`:

| Componente | Web | Notas |
|---|---|---|
| Fila de lista | `ListRow` | mismos parámetros que Compose/GPUI |
| Tarjeta interior | `Card` | `tone` surface/surface2/surface3; GroupCard = surface2 + borde |
| Pastilla / contador | `Chip(tone, size)` + `Badge(count)` | `Tone` Neutral/Ok/Info/Warn/Err; `99+` a partir de 100 |
| Botón píldora | `Button(variant)` | Primary/Secondary/Ghost/Danger |
| Botón de icono | `IconButton` | tamaños 28/32/38/44, rellenos Ghost/Surface/Primary, `active` |
| Hoja inferior | `Sheet` | overlay real: hoja desde abajo en móvil, diálogo centrado en escritorio; cierra con ✕, backdrop y Escape |
| Pestañas | `Tabs` | navegación corta dentro de una pantalla |
| Toast | `Toast` | texto + deshacer + ✕ |
| Estado vacío | `EmptyState` + `EmptyHint` | pista en `muted` |
| Cargando | `Spinner` + `Skeleton` | anillo animado `kit-spin` |
| Aviso | `ErrorBanner` (base) + `ConnectionBanner` | `ConnectionBanner` reutiliza `ErrorBanner` para los estados de conexión |

Reglas propias de la web: el estilo va solo por clases `.kit-*` (un test tag propio nunca pierde el estilo) y la página `/kit` existe solo en dev (`import.meta.env.DEV`): enseña todos los componentes en claro y en oscuro y la cubre `web/e2e/kit.spec.ts` contra `vite dev`.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Pantallas conformes | Todas las pantallas usan componentes de `components/` (Compose) y `ui::kit` (GPUI) | `ComponentRuleTest` y `kit_rule_test` pasan en verde sin violaciones |
| 2 | Componente a mano en Compose | Dibujar a mano un patrón cubierto (`DropdownMenu`, `OutlinedTextField`, `ModalBottomSheet`, `IconButton`, `bubbleMe`, fondo de tono, tarjeta interior, pastilla o ancho `760.dp`) fuera de `components/` y `theme/` | `ComponentRuleTest.screensUseTheSharedComponents` falla indicando archivo, línea y el componente compartido que debe usarse |
| 3 | Componente a mano en GPUI | Dibujar a mano un patrón cubierto (`rounded(px(999.0))`, `fn pill(`, `fn chip(`, `fn icon_button(`, `fn empty_state(`, `max_w(px(860.0))`, `bg(c.bubble_me)`, `.label("✕")`) fuera de `ui/kit/` | `kit_rule_test::screens_use_the_kit_instead_of_hand_made_components` falla indicando archivo, línea y la función de `ui::kit` que debe usarse |
| 4 | Regla descalibrada | Una regex de `ComponentRuleTest` deja de detectar su ejemplo manual o genera falso positivo con el componente compartido | `ComponentRuleTest.everyRuleCatchesItsPattern` falla señalando la regla rota |
| 5 | Kit web incompleto o sin estilo | Una variante del kit web no tiene su clase CSS (p. ej. ghost igual que secondary, `active` sin estilo) o una pieza animada no gira; o un clicable no responde al teclado | `kit.test.tsx` («cada variante y pieza animada tiene su CSS», `clickOnKey`, fila sin `aria-selected`) falla; se ve en `/kit` (solo dev) en claro y en oscuro |

## Textos
Todo texto visible pasa por `tr()` en GPUI. Ninguna pantalla lleva el español escrito a mano.

## Evidencia
Capturas en `docs/evidence/componentes/`. En GPUI: chat con permiso, tablero, permisos, rutinas, memoria, ajustes, editor de personas y debate. En Android: inicio, tablero, detalle de tarjeta, ajustes y chat con permiso. En web: `/kit` en claro y en oscuro, en escritorio y a 390 px, en `.potion/runs/<tarjeta>/`.
