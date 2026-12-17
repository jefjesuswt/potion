# Comparación visual Compose ↔ Web (J1–J5)

Formato fijo de las tarjetas J1–J5: una fila por pareja, **misma pantalla, mismo
tema, mismo dispositivo y mismo estado**; cada captura sale en una sola pareja.
Compose en `compose/` (emulador, 1080×2400 y 1600×2560); web en
`web/<pantalla>-<light|dark>-<phone|tablet>.png`, capturas de Playwright de la
web real servida por un hub de prueba con los mismos datos (Ada, Kai, Vera y Rex;
«Contar commits», «Qué verificamos» esperando permiso y «De qué va demo-app»;
una tarea de agente parada). Teléfono 412×915 @2.625 y tableta 800×1280 @2, con
movimiento reducido. Se regeneran con
`cd web && bun run build && POTION_VISUAL_UPDATE=1 bunx playwright test e2e/visual-j1.spec.ts e2e/visual-j2.spec.ts e2e/visual-j3.spec.ts`
(datos en `web/e2e/visual/compose-hub.ts` y, para el tablero y el chat,
`compose-board.ts` y `chat-seed.ts`; reutilizables por J4–J5). Sin
`POTION_VISUAL_UPDATE=1` (el gate «web e2e») las capturas van a
`.potion/runs/j1-visual/` y el worktree queda limpio.

Lo que no puede coincidir nunca y no se cuenta como diferencia: la barra de
estado y la barra de gestos de Android (la web empieza arriba del todo) y la
hora relativa exacta.

Aviso sobre las referencias: las capturas Compose `*-light-*` se tomaron con el
emulador en oscuro (tarjeta c987cf2a del backlog). En las parejas «light» la web
sí sale en claro; se compara estructura, medidas y tipografía, no el color de fondo.

La pasada anterior (tarjeta c02c) queda como histórico en
`web-c02c/comparacion-c02c.md`.

## J1 · Portada (`home-*`) y shell

| Pareja | Compose | Web | Diferencias que quedan |
|---|---|---|---|
| home · light · phone | <img src="compose/home-light-phone.png" width="240"> | <img src="web/home-light-phone.png" width="240"> | Routines y Artifacts ya están (J7 y J6). Referencia en oscuro (ver aviso). |
| home · dark · phone | <img src="compose/home-dark-phone.png" width="240"> | <img src="web/home-dark-phone.png" width="240"> | Ninguna visible. |
| home · light · tablet | <img src="compose/home-light-tablet.png" width="240"> | <img src="web/home-light-tablet.png" width="240"> | Las vistas previas de Compose en tableta son de otra conversación (sus datos cambiaron entre capturas); la web usa los del teléfono. Referencia en oscuro. |
| home · dark · tablet | <img src="compose/home-dark-tablet.png" width="240"> | <img src="web/home-dark-tablet.png" width="240"> | Vistas previas como en la fila anterior. Ninguna otra visible. |

Shell: a 412 y 800 px Compose usa `PhoneLayout` (corte en 840 dp,
`PotionApp.kt:81`), así que el shell en teléfono y tableta **es** la portada de
arriba: sin barra de enlaces ni cajas con borde; cada pantalla entra a pantalla
completa con su cabecera de atrás redondo y título (`ScreenHeader`, como
`Header.kt`). Desde 840 px sale la barra lateral (`WideLayout` + `SidebarNav`).
Compose no tiene capturas de escritorio, así que esas van como evidencia extra
de la tarjeta, sin pareja (`.potion/runs/8a618ca3…/shell-*.png`).

Qué cambió en la base (para J2–J5):
- Kit: `Icon` (los iconos de `Icons.kt`), `Mascot` + `personaLook` (formas y
  ojos del SPEC único de `design/mascots`, sombreros de `MascotOutfit.kt`,
  estrella del coordinador, aviso de permiso), `Menu`/`Select` (sin `<select>`
  nativo), `SegmentChip`, `ScreenHeader`.
- Tema: Inter sin redondeo de avances (`text-rendering: geometricPrecision`, en
  controles también): el texto medía un 6 % más que en Compose.

## J2 · Tablero (`board-*`) y detalle de tarjeta (`card-detail-*`)

Datos (`compose-board.ts`), los del hub de demo de Compose: «Drawer de
personas» (en curso, feature `drawer`, Kai y Vera, 3 evidencias y un FAIL tuyo
de hace 8 min), «Pantalla de login» (en curso), «Pantalla de ajustes» (ready) y
«Notificaciones push con acciones» (backlog), cada una dos veces. Además, la
tarjeta de los datos de prueba de `pipeline.md`, «Login validates the email»
(en curso, gate de turno `unit tests` rojo tres veces seguidas), la más antigua
de lo vivo: sale la última, así que en teléfono queda por debajo del pliegue y en
tableta asoma al final. Compose no tiene capturas con gates, así que sus
capturas van como evidencia sin pareja (abajo).

Diferencia buscada en todas las parejas `board-*`: la web abre en la vista
**Live** (pipeline.md S1, «tablero sin spam»: backlog y ready van aparte), así
que la primera fila de píldoras es Live · Backlog · Closed · Archived en vez de
All · With verdict · Blocked · Archived, la segunda cuenta solo lo vivo
(«All 5 · In progress 5» en vez de «All 8 · Backlog 2 · Ready 2 · In progress 4»)
y salen las cinco en curso. Tile, tira, pastillas, mascotas y línea del loop
son los de Compose.

| Pareja | Compose | Web | Diferencias que quedan |
|---|---|---|---|
| board · light · phone | <img src="compose/board-light-phone.png" width="240"> | <img src="web/board-light-phone.png" width="240"> | Vista Live (ver arriba). Referencia en oscuro (ver aviso). |
| board · dark · phone | <img src="compose/board-dark-phone.png" width="240"> | <img src="web/board-dark-phone.png" width="240"> | Vista Live (ver arriba). Ninguna otra visible. |
| board · light · tablet | <img src="compose/board-light-tablet.png" width="240"> | <img src="web/board-light-tablet.png" width="240"> | Vista Live. Ninguna otra visible (esta referencia sí es clara). |
| board · dark · tablet | <img src="compose/board-dark-tablet.png" width="240"> | <img src="web/board-dark-tablet.png" width="240"> | Vista Live. En Compose la mascota de Kai de «Pantalla de ajustes» dormía (ojos cerrados): en la web esa tarjeta está en Backlog. |
| card-detail · light · phone | <img src="compose/card-detail-light-phone.png" width="240"> | <img src="web/card-detail-light-phone.png" width="240"> | La web añade «Assign…» junto a «Move to…» (pipeline.md 8; Compose no lo tiene). Referencia en oscuro (ver aviso). |
| card-detail · dark · phone | <img src="compose/card-detail-dark-phone.png" width="240"> | <img src="web/card-detail-dark-phone.png" width="240"> | «Assign…» de más. Ninguna otra visible. |
| card-detail · light · tablet | <img src="compose/card-detail-light-tablet.png" width="240"> | <img src="web/card-detail-light-tablet.png" width="240"> | «Assign…» de más. Ninguna otra visible (esta referencia sí es clara). |
| card-detail · dark · tablet | <img src="compose/card-detail-dark-tablet.png" width="240"> | <img src="web/card-detail-dark-tablet.png" width="240"> | «Assign…» de más. Ninguna otra visible. |

Gates sin pareja Compose (evidencia de la tarjeta, `visual-j2.spec.ts` «gates»):
`board-gates-tile-{dark,light}-phone.png` (tira con Gates en rojo, `↻3` en rojo y
«Turn · ✕ unit tests · 3× in a row») y `card-gates-{dark,light}-phone.png` /
`card-gates-dark-tablet.png` (tarjeta «Gates · deterministic» con ✓/✕/pendiente,
duraciones, re-run, la salida del gate rojo desplegada, el commit probado y las
dos pasadas previas desplegadas).

Estados sin pareja Compose (evidencia de la tarjeta, en
`.potion/runs/cc3fc67a…/`): backlog aparte, cerradas vacía, «New card», menú
«Move to…» con los candados en texto, hoja del motivo de bloqueo, visor de
evidencia y escritorio (rejilla de tiles y detalle a 1280 px).

Qué cambió (para J3–J5): `Menu` acepta `testid`; iconos `map`, `lock`,
`image` y `video`; en el tablero, `loop.ts` (feedback loop y resúmenes),
`Assignees`, `PromptBox` (campo con enviar redondo), `CardSections`
(GroupCard, SectionLabel, SectionTitle) y la hoja `NewCardSheet`.

## J3 · Chat (`chat-*`)

Datos en `web/e2e/visual/chat-seed.ts` (las mismas conversaciones que Compose);
se regeneran con `cd web && bun run build && POTION_VISUAL_UPDATE=1 bunx playwright test e2e/visual-j3.spec.ts`.
Mismas parejas que existen en Compose (13).

Diferencias de datos que valen para todas las filas: el hub de prueba anuncia
`voice`, así que sale el micrófono junto al «+» (en Compose aún no); el
catálogo del hub de prueba llama al modelo «Haiku» (Compose «Haiku 5.5»); la
carpeta de prueba no es un repo, así que no sale el icono de rama.

| Pareja | Compose | Web | Diferencias que quedan |
|---|---|---|---|
| chat-tools · light · phone | <img src="compose/chat-tools-light-phone.png" width="240"> | <img src="web/chat-tools-light-phone.png" width="240"> | La web añade el icono del tipo de herramienta (terminal) tras el punto de estado, como pidió el usuario. La sesión parada enseña la nota «Kai's session stopped · your next message resumes it» y la fila «Rex replied →» de su tarea de agente (dato del hub de prueba). La cabecera lleva el icono del panel del agente, como Compose, sin «⋯» (tarjeta a2e02b23). |
| chat-tools · dark · phone | <img src="compose/chat-tools-dark-phone.png" width="240"> | <img src="web/chat-tools-dark-phone.png" width="240"> | Las mismas que en la fila anterior. |
| chat-tools · light · tablet | <img src="compose/chat-tools-light-tablet.png" width="240"> | <img src="web/chat-tools-light-tablet.png" width="240"> | Compose tiene un tercer turno («dime la hora en una frase») que no sale en las capturas de teléfono; la web siembra solo los dos del teléfono. Ninguna otra visible. |
| chat-tools · dark · tablet | <img src="compose/chat-tools-dark-tablet.png" width="240"> | <img src="web/chat-tools-dark-tablet.png" width="240"> | Como la fila anterior. |
| chat-streaming · light · phone | <img src="compose/chat-streaming-light-phone.png" width="240"> | <img src="web/chat-streaming-light-phone.png" width="240"> | Compose sale con el teclado abierto; la web, sin teclado (enseña el feed desde arriba). Referencia en oscuro (ver aviso). |
| chat-streaming · dark · tablet | <img src="compose/chat-streaming-dark-tablet.png" width="240"> | <img src="web/chat-streaming-dark-tablet.png" width="240"> | Ninguna visible aparte del icono de herramienta y el micrófono. |
| chat-clarify · light · phone | <img src="compose/chat-clarify-light-phone.png" width="240"> | <img src="web/chat-clarify-light-phone.png" width="240"> | La herramienta dice «AskUserQuestion · ¿Qué plataforma…» en vez del JSON crudo de Compose (nada de JSON, pedido del usuario). El feed baja hasta el final, así que la píldora «Queued» queda arriba fuera de la vista. |
| chat-clarify · dark · phone | <img src="compose/chat-clarify-dark-phone.png" width="240"> | <img src="web/chat-clarify-dark-phone.png" width="240"> | Las mismas que en la fila anterior. |
| chat-clarify · light · tablet | <img src="compose/chat-clarify-light-tablet.png" width="240"> | <img src="web/chat-clarify-light-tablet.png" width="240"> | Sin JSON en la fila de la herramienta. Ninguna otra visible. |
| chat-clarify · dark · tablet | <img src="compose/chat-clarify-dark-tablet.png" width="240"> | <img src="web/chat-clarify-dark-tablet.png" width="240"> | Como la fila anterior. |
| chat-agent-notice · light · phone | <img src="compose/chat-agent-notice-light-phone.png" width="240"> | <img src="web/chat-agent-notice-light-phone.png" width="240"> | **A propósito:** en tu chat, el encargo de Ada sale como una fila «Ada replied →» que abre el hilo, en vez de la burbuja en línea de Compose (mensajes-del-sistema.md, estados 7–11; nunca la pared de enlaces de `web-0c19a42-chat-avisos-pared.png`). En línea con Settings → Chat → «Show agent messages in chat». Referencia en oscuro. |
| chat-agent-notice · dark · phone | <img src="compose/chat-agent-notice-dark-phone.png" width="240"> | <img src="web/chat-agent-notice-dark-phone.png" width="240"> | Fila «Ada replied →» en vez de la burbuja (ver fila anterior). |
| chat-agent-notice · light · tablet | <img src="compose/chat-agent-notice-light-tablet.png" width="240"> | <img src="web/chat-agent-notice-light-tablet.png" width="240"> | Como la fila anterior. |

## J4 · Sesiones sueltas (`sessions-*`) y tareas de agentes (`agent-tasks-*`)

Se regeneran con `cd web && bun run build && POTION_VISUAL_UPDATE=1 bunx playwright test e2e/visual-j4.spec.ts`.
Datos: las 16 sesiones sueltas de Compose (Claude Code y opencode en potion,
potion-&lt;worktree&gt;, demo-app y sin environment) en un HOME falso
(`web/e2e/visual/loose-seed.ts`: jsonl de Claude Code y un `opencode` falso),
y la tarea «Plan: modo oscuro» de Ada, parada, lanzada por Kai.

| Pareja | Compose | Web | Diferencias que quedan |
|---|---|---|---|
| sessions · light · phone | <img src="compose/sessions-light-phone.png" width="240"> | <img src="web/sessions-light-phone.png" width="240"> | Referencia en oscuro (ver aviso). Ninguna otra visible. |
| sessions · dark · phone | <img src="compose/sessions-dark-phone.png" width="240"> | <img src="web/sessions-dark-phone.png" width="240"> | Ninguna visible. |
| sessions · light · tablet | <img src="compose/sessions-light-tablet.png" width="240"> | <img src="web/sessions-light-tablet.png" width="240"> | Referencia en oscuro. Las horas de Compose en tableta son de 7 min después (sus datos se movieron entre capturas); la web usa las del teléfono. Compose tiene una fila más al final (un duplicado de «Web 1.3 sesiones…»). |
| sessions · dark · tablet | <img src="compose/sessions-dark-tablet.png" width="240"> | <img src="web/sessions-dark-tablet.png" width="240"> | Horas y última fila como en la fila anterior. Ninguna otra visible. |
| agent-tasks · light · phone | <img src="compose/agent-tasks-light-phone.png" width="240"> | <img src="web/agent-tasks-light-phone.png" width="240"> | Referencia en oscuro. Ninguna otra visible. |
| agent-tasks · dark · phone | <img src="compose/agent-tasks-dark-phone.png" width="240"> | <img src="web/agent-tasks-dark-phone.png" width="240"> | Ninguna visible. |
| agent-tasks · light · tablet | <img src="compose/agent-tasks-light-tablet.png" width="240"> | <img src="web/agent-tasks-light-tablet.png" width="240"> | Referencia en oscuro; Compose dice «15 min ago» (otra hora de captura). Ninguna otra visible. |
| agent-tasks · dark · tablet | <img src="compose/agent-tasks-dark-tablet.png" width="240"> | <img src="web/agent-tasks-dark-tablet.png" width="240"> | Hora, como arriba. Ninguna otra visible. |

Sin pareja Compose (Compose no tiene captura; evidencia extra en
`.potion/runs/4fa2b48c…/`, claro y oscuro, teléfono): el hilo agente↔agente
con «Annotate» y «Send» (`thread-*`, `thread-annotate-*`), la lectura de una
suelta (`loose-read-*`), la nueva sesión y su explorador de carpetas
(`loose-new-*`, `loose-new-browse-*`), el filtro opencode
(`sessions-opencode-*`), tus chats archivados (`chats-archived-*`) y el menú de
environment sin `<select>` (`chats-env-menu-*`).

Qué cambió (para J5):
- Kit: `ChipStrip` (fila de píldoras de filtro con scroll, 16×6 y 8 entre ellas).
- `sessions/Transcript.tsx`: historial de solo lectura con burbuja a la derecha
  para quien pide y texto corrido para quien responde (lectura de suelta e hilo).
- `types.ts`: `ago` (hora corta de Compose), `stateTitle` (Ready, Working,
  Stopped…), `isNoEnvironment` / `folderLabel`.
- El hub de prueba sin `loose` corre con `POTION_LOOSE=off` (nunca lee el
  `~/.claude` real); con `loose: true`, HOME falso.

## J5 · Ajustes (`settings-*`), emparejar y personas

Datos (`compose-settings.ts`), los de las capturas Compose: USER.md de Ana
(151/1375), MEMORY.md de Ada, Kai, Rex y Vera, Kai con las reglas de
`permisos-persona.md` y tres propuestas de reflect pendientes (Kai 2, Ada 1).
Se regeneran con
`cd web && bun run build && POTION_VISUAL_UPDATE=1 bunx playwright test e2e/visual-j5.spec.ts`.

Diferencia buscada en las cuatro parejas: en el móvil Compose enseña todos los
ajustes en una sola página larga (`AllSettings`). La web abre un **índice
corto** con una fila por sección y cada sección en su subpágina (`ajustes.md`
estados 1-2, «Ajustes cortos» que pidió el usuario). Por eso la pareja compara
la misma pantalla de entrada (abrir Ajustes): cabecera, etiquetas de sección
en mayúsculas, tarjetas de grupo de surface con radio 20 y filas con icono.
El contenido de la página de Compose está en las subpáginas General y
Knowledge. Esas capturas van abajo, sin pareja, y repiten sus medidas:
`SettingRow` 14/16, segmentos `SettingChoices`, interruptor de 52×32 y
`SettingSelect`.

| Pareja | Compose | Web | Diferencias que quedan |
|---|---|---|---|
| settings · light · phone | <img src="compose/settings-light-phone.png" width="240"> | <img src="web/settings-light-phone.png" width="240"> | Índice en vez de página única (ver arriba). Referencia en oscuro (ver aviso). |
| settings · dark · phone | <img src="compose/settings-dark-phone.png" width="240"> | <img src="web/settings-dark-phone.png" width="240"> | Índice en vez de página única. Ninguna otra visible. |
| settings · light · tablet | <img src="compose/settings-light-tablet.png" width="240"> | <img src="web/settings-light-tablet.png" width="240"> | Índice en vez de página única. Ninguna otra visible (esta referencia sí es clara). |
| settings · dark · tablet | <img src="compose/settings-dark-tablet.png" width="240"> | <img src="web/settings-dark-tablet.png" width="240"> | Índice en vez de página única. Ninguna otra visible. |

Subpáginas y pantallas sin captura Compose. Son evidencia de la tarjeta, en
`.potion/runs/5dd5275a…/`, y las saca `visual-j5.spec.ts`:
- **General.** `settings-general-{light,dark}-phone` y `settings-general-light-tablet`. Coincide con el bloque Appearance + Coming soon de Compose. No está «Playful mode», porque las mascotas de la web aún no reaccionan y no se pone un control muerto.
- **Chat.** `settings-chat-dark-phone`: el interruptor «Show agent messages in chat» (`ajustes.md` 6). Es el único sitio donde se cambia.
- **Knowledge.** `settings-knowledge-{light,dark}-phone`, `settings-knowledge-dark-tablet` y `settings-knowledge-edit-dark-phone` (MEMORY.md de Rex desplegado). Coincide con About you + Memory per persona de Compose.
- **Learnings.** `learnings-{light,dark}-phone` (plegado por persona y «Replaces 2 lines») y `learnings-empty-dark-phone`. Es una pantalla propia; en Compose la bandeja va dentro de Knowledge.
- **Hub.** `settings-hub-{light,dark}-phone`, `pair-device-{light,dark}-phone` y `pair-device-dark-tablet`. El diálogo es el de `PairDeviceDialog.kt` sin QR, porque la web no tiene cámara.
- **Personas.** `personas-{light,dark}-phone` (la ficha, como `PersonaSettings.kt`). Sin el interruptor «Notifications» de solo lectura de Compose.
- **Editor.** `persona-editor-dark-phone`, `persona-editor-tools-dark-phone`, `persona-editor-dark-tablet` y `persona-new-light-phone`. Es una pantalla completa con «Save» abajo; en Compose es una hoja.
- **Emparejar.** `pair-{light,dark}-phone` y `pair-error-dark-{phone,tablet}`, como `PairingScreen.kt`. No tiene campo de URL, porque la web la sirve el propio hub.

Qué cambió en la base: `kit/Page.tsx` (`SectionLabel`, `PageSection`,
`SettingRow`, `SettingChoices`, `SettingSwitch`, `SettingSelect`,
`ProgressBar`, `LabeledField`); iconos `monitor`, `book`, `sparkle` y `copy`;
`roleLabel` compartido en `persona/types.ts`; y el atributo
`data-reduce-motion` en `<html>`, que apaga animaciones como
`prefers-reduced-motion`.

## J6 · Artifacts (`artifacts-*`)

Datos: los dos artefactos de la captura Compose («Hola» v4, hace 31 min; «Demo»
v2, hace 2 h), con su vista previa, en un proyecto temporal con una sesión de Kai
(`web/e2e/visual-j6.spec.ts`). Se regeneran con
`cd web && bun run build && POTION_VISUAL_UPDATE=1 bunx playwright test e2e/visual-j6.spec.ts`.

Compose solo tiene una captura de esta pantalla: `compose/artifacts-light-phone.png`
(copia de `docs/evidence/browser/android-3-galeria.png`, emulador a 540×1212). No
saqué las otras tres: Compose/Android está congelado (0054) y regenerarlas pide
compilar la app con Gradle y el emulador compartido (~6 GB en una máquina de 16 GB)
para una pantalla que no cambia entre tema y dispositivo salvo los tokens, que ya
están comparados en J1–J3. Las tres web sin pareja van abajo como evidencia.

| Pareja | Compose | Web | Diferencias que quedan |
|---|---|---|---|
| artifacts · light · phone | <img src="compose/artifacts-light-phone.png" width="240"> | <img src="web/artifacts-light-phone.png" width="240"> | La tarjeta de Compose lleva un borde de 1 px; la web va sin borde (superficie sobre fondo, como el resto de la web en el móvil). La carpeta del proyecto es temporal en la web («potion-artifacts-…») y «proyecto» en Compose. Ninguna otra visible. |

Sin pareja Compose: `web/artifacts-dark-phone.png`, `web/artifacts-light-tablet.png`,
`web/artifacts-dark-tablet.png` (dos columnas desde 560 px, como `GridCells.Adaptive(260.dp)`).
Visor, versión nueva en vivo, sin vista previa, escritorio y vacío:
`.potion/runs/d6146314-16fb-49e9-a080-16ddbae0fb4c/`.


## J7 · Routines (`routines-*`) y su botón en la portada

Se regeneran con `cd web && bun run build && POTION_VISUAL_UPDATE=1 bunx playwright test e2e/visual-j1.spec.ts e2e/visual-j7.spec.ts`.
Datos: las personas y el environment de las capturas Compose (Ada, Kai, Vera, Rex; demo-app) con cinco
rutinas en `web/e2e/visual/routines-seed.ts`: «Dependency audit» (Kai, días laborables con zona y dos
comandos, 5 éxitos), «Repo status» (Vera, fallando), «Weekly cleanup» (Kai, viernes, edita, sin
corridas), «Gates check» (pausada) y «Nightly smoke» (Rex, en marcha).

El botón: la pareja es `home-*` (arriba). El reloj de Routines va entre la lupa y Artifacts (`home/HomeShortcuts.tsx`), en el
mismo sitio que en Compose; en escritorio, «Routines» en la barra lateral (`nav_routines`).

**Decisión del usuario (2026-12-12): «usa gradle para lo de compose».** En `compose/` no había
ninguna captura de Routines, así que se sacaron con Compose Desktop: `RoutinesShotsTest`
(`app/ui/src/desktopTest/kotlin/dev/potion/ui/routines/`) pinta el `RoutinesScreen` real (modo
teléfono, con atrás) con las mismas cinco rutinas de la semilla web, a 412×915 dp @2.625 y 800×1280 dp
@2. Se regeneran con
`POTION_ROUTINE_SHOTS=$PWD/../docs/visual/compose ./gradlew :ui:desktopTest --tests '*RoutinesShotsTest*' --rerun`
(desde `app/`; sin la variable el test no hace nada). Al ser Compose Desktop y no el emulador, estas
cuatro referencias **sí** salen en claro de verdad, y sin barra de estado ni de gestos.

| Pareja | Compose | Web | Diferencias que quedan |
|---|---|---|---|
| routines · light · phone | <img src="compose/routines-light-phone.png" width="240"> | <img src="web/routines-light-phone.png" width="240"> | La cabecera de Compose queda ~5 px más abajo y la primera tarjeta empieza ~5 px después; las horas de «Next …» son de otro momento de captura. Ninguna otra visible. |
| routines · dark · phone | <img src="compose/routines-dark-phone.png" width="240"> | <img src="web/routines-dark-phone.png" width="240"> | Igual que en claro (margen vertical de ~5 px; las horas de «Next …» son de otro momento de captura). Ninguna otra visible. |
| routines · light · tablet | <img src="compose/routines-light-tablet.png" width="240"> | <img src="web/routines-light-tablet.png" width="240"> | Mismo ancho (860 px de `ReadingWidth`, a 800 ocupa todo). Margen vertical de ~6 px y las horas de «Next …» son de otro momento de captura. Ninguna otra visible. |
| routines · dark · tablet | <img src="compose/routines-dark-tablet.png" width="240"> | <img src="web/routines-dark-tablet.png" width="240"> | Como la fila anterior. Ninguna otra visible. |

Diferencias de comportamiento con Compose (fuera de las capturas):
- El editor enseña además las 3 próximas corridas del cron (pide el feature map, estado 7; Compose no lo hace). Con una zona mal escrita avisa «Unknown time zone» y la vista previa sigue en la hora del dispositivo.
- «Delete» pide un segundo toque («Delete routine» / «Keep», `editor-delete-confirm-light-phone`); Compose borra al primero.

Resto de estados del feature map (sin pareja, en `.potion/runs/04f9818b…/`): pausada, fallando y en
marcha (`card-*`), historial con una perdida (`history-*`), editor nuevo, con error del hub y en
escritorio (`editor-*`), vacío (`empty-*`), error (`error-dark-phone`), escritorio a dos columnas
(`routines-dark-desktop`) y de la portada a Routines (`home-to-routines-light-phone`). «Vencida» solo se
prueba en unit tests: el reloj del hub lanzaría la rutina durante la prueba.

## Retoques del chat y archivadas (tarjeta ac320874)

Se regeneran con `cd web && bun run build && POTION_VISUAL_UPDATE=1 bunx playwright test e2e/visual-retouches.spec.ts`.
Datos: el hub de `compose-hub.ts` con `chat-seed.ts` más, en la propia spec, una sesión viva y larga de Kai
(«Long chat», 30 mensajes) y cinco tarjetas archivadas con títulos largos (una descartada desde backlog).
La spec captura primero y comprueba después: sobre la base (d44e4ee) deja las capturas «antes» y falla
los 8 tests; las «antes» y los logs están en `.potion/runs/ac320874…/antes/` y `e2e-antes.log`.

Compose no tiene captura de ninguno de estos cuatro estados (el chat largo con el botón, el compositor
enfocado, una sola pregunta ni la vista Archived): van **sin pareja**, contra el código de Compose.

| Estado | Web (después) | Referencia Compose (código) | Antes |
|---|---|---|---|
| chat-jump · light · phone | <img src="web/chat-jump-light-phone.png" width="240"> | `JumpToLatest` (`StickToBottom.kt`): círculo de 40, fondo surface, borde de 1, chevron de 18 y, si el agente trabaja, `CircularProgressIndicator` de 36 alrededor. | Botón de 44 con flecha y un spinner con punto **al lado**. |
| chat-jump · dark · phone | <img src="web/chat-jump-dark-phone.png" width="240"> | Igual. | Igual que en claro. |
| chat-composer-focus · light · phone | <img src="web/chat-composer-focus-light-phone.png" width="240"> | `Composer.kt`: sin anillo de foco dentro de la caja. | Rectángulo azul nativo (`:focus-visible` global de style.css, que se carga después). |
| chat-composer-focus · dark · phone | <img src="web/chat-composer-focus-dark-phone.png" width="240"> | Igual. | Igual que en claro. |
| chat-questions · light · phone | <img src="web/chat-questions-light-phone.png" width="240"> | — | «1 questions». |
| chat-questions · dark · phone | <img src="web/chat-questions-dark-phone.png" width="240"> | — | Igual. |
| board-archived · light · phone | <img src="web/board-archived-light-phone.png" width="240"> | `CardTile` (`BoardTile.kt`): surface, radio lg, padding 16, título semibold y pastilla de estado. | Filas de texto sin tarjeta; los títulos largos se salían por el borde (tarjeta de 765 px en 412). |
| board-archived · dark · phone | <img src="web/board-archived-dark-phone.png" width="240"> | Igual. | Igual que en claro. |

Qué no se miró: tableta y escritorio de estos estados (el cambio es el mismo CSS y no depende del ancho,
salvo la lista de archivadas, que en escritorio usa la rejilla de `.board-list`). Restaurar desde la lista no
se añadió: el mapa (estado 6) lo pone en el detalle («Unarchive»), no en la lista.

## Sesión nueva (`new-chat-*`, tarjeta eecd677d)

Se regeneran con `cd web && bun run build && POTION_VISUAL_UPDATE=1 bunx playwright test e2e/visual-new-chat.spec.ts`
(web) y `POTION_NEW_CHAT_SHOTS=$PWD/../docs/visual/compose ./gradlew :ui:desktopTest --tests '*NewChatShotsTest*' --rerun`
desde `app/` (Compose Desktop, como en la J7 por la decisión del usuario «usa gradle para lo de compose»; claro de verdad, sin
barras del sistema). Datos: Ada (coordinadora) con demo-app, potion y kitto recientes; el vacío, sin sesiones.

| Pareja | Compose | Web | Diferencias que quedan |
|---|---|---|---|
| new-chat · light · phone | <img src="compose/new-chat-light-phone.png" width="240"> | <img src="web/new-chat-light-phone.png" width="240"> | Web: la ruta de cada carpeta en gris bajo el nombre (lo pide la tarjeta), sin «Clone from GitHub…», «+» del compositor deshabilitado (Compose lo oculta sin la capacidad) y el modelo como «Haiku» (el hub de prueba no lista modelos; Compose dice «Haiku 5.5 Default»). |
| new-chat · dark · phone | <img src="compose/new-chat-dark-phone.png" width="240"> | <img src="web/new-chat-dark-phone.png" width="240"> | Web: la ruta de cada carpeta en gris bajo el nombre (lo pide la tarjeta), sin «Clone from GitHub…», «+» del compositor deshabilitado (Compose lo oculta sin la capacidad) y el modelo como «Haiku» (el hub de prueba no lista modelos; Compose dice «Haiku 5.5 Default»). |
| new-chat · light · tablet | <img src="compose/new-chat-light-tablet.png" width="240"> | <img src="web/new-chat-light-tablet.png" width="240"> | Web: la ruta de cada carpeta en gris bajo el nombre (lo pide la tarjeta), sin «Clone from GitHub…», «+» del compositor deshabilitado (Compose lo oculta sin la capacidad) y el modelo como «Haiku» (el hub de prueba no lista modelos; Compose dice «Haiku 5.5 Default»). |
| new-chat · dark · tablet | <img src="compose/new-chat-dark-tablet.png" width="240"> | <img src="web/new-chat-dark-tablet.png" width="240"> | Web: la ruta de cada carpeta en gris bajo el nombre (lo pide la tarjeta), sin «Clone from GitHub…», «+» del compositor deshabilitado (Compose lo oculta sin la capacidad) y el modelo como «Haiku» (el hub de prueba no lista modelos; Compose dice «Haiku 5.5 Default»). |
| new-chat-empty · light · phone | <img src="compose/new-chat-empty-light-phone.png" width="240"> | <img src="web/new-chat-empty-light-phone.png" width="240"> | Sin «Clone from GitHub…», «+» deshabilitado y etiqueta del modelo como en la fila de arriba. Ninguna otra visible. |
| new-chat-empty · dark · phone | <img src="compose/new-chat-empty-dark-phone.png" width="240"> | <img src="web/new-chat-empty-dark-phone.png" width="240"> | Sin «Clone from GitHub…», «+» deshabilitado y etiqueta del modelo como en la fila de arriba. Ninguna otra visible. |
| new-chat-empty · light · tablet | <img src="compose/new-chat-empty-light-tablet.png" width="240"> | <img src="web/new-chat-empty-light-tablet.png" width="240"> | Sin «Clone from GitHub…», «+» deshabilitado y etiqueta del modelo como en la fila de arriba. Ninguna otra visible. |
| new-chat-empty · dark · tablet | <img src="compose/new-chat-empty-dark-tablet.png" width="240"> | <img src="web/new-chat-empty-dark-tablet.png" width="240"> | Sin «Clone from GitHub…», «+» deshabilitado y etiqueta del modelo como en la fila de arriba. Ninguna otra visible. |

«Arrancando» (`new-chat-starting-*` en `web/`) no tiene pareja: Compose navega al chat en cuanto envías, sin estado
intermedio. Sin pareja también, en `.potion/runs/eecd677d…/`: el explorador de carpetas (`browse-light-phone`,
`browse-dark-phone`), el error con reintento (`error-dark-phone`) y escritorio con la barra lateral
(`new-chat-dark-desktop`). «Clone from GitHub…» queda fuera de esta tarjeta (el hub ya tiene `github.repos`/`github.clone`).

## Panel del agente (`panel-*`, `chat-no-strip-*`, tarjeta 1e37b64d)

Se regeneran con `cd web && bun run build && POTION_VISUAL_UPDATE=1 bunx playwright test e2e/visual-panel.spec.ts`.
Datos: `web/e2e/visual/panel-seed.ts` sobre el hub de `compose-hub.ts` (repo git real, plan, artefacto y seis hilos de
tres agentes). Las tareas y los conectores solo viven en la memoria del hub: la spec los contesta en el WebSocket.

**Sin pareja**: no hay ninguna captura de Compose del panel y la tarjeta pide no usar Gradle. La referencia es su código.

| Estado | Teléfono claro | Teléfono oscuro | Tableta clara | Tableta oscura | Referencia Compose (código) |
|---|---|---|---|---|---|
| panel-agent | <img src="web/panel-agent-light-phone.png" width="200"> | <img src="web/panel-agent-dark-phone.png" width="200"> | <img src="web/panel-agent-light-tablet.png" width="200"> | <img src="web/panel-agent-dark-tablet.png" width="200"> | `PanelSheet` (85 % del alto, pestañas con icono de 18 y fondo surface3), `PanelSection` (título 12/500, hueco 8, 18 debajo), `StatusCard` (mascota de 40), `EnvironmentView` (carpeta, rama, modelo, barra de contexto de 8) |
| panel-changes | <img src="web/panel-changes-light-phone.png" width="200"> | <img src="web/panel-changes-dark-phone.png" width="200"> | <img src="web/panel-changes-light-tablet.png" width="200"> | <img src="web/panel-changes-dark-tablet.png" width="200"> | `DiffView`: «Branch · …», «N files», archivo en mono con carpeta debajo, +/− y diff con okBg/errBg |
| chat-no-strip | <img src="web/chat-no-strip-light-phone.png" width="200"> | <img src="web/chat-no-strip-dark-phone.png" width="200"> | <img src="web/chat-no-strip-light-tablet.png" width="200"> | <img src="web/chat-no-strip-dark-tablet.png" width="200"> | `ChatScreen`: nada entre el feed y el compositor |

Diferencias buscadas: Compose reparte esto entre «Agent screen» y «Environment» y la web lo junta en «Agent», como pide
`panel-agente.md`. La hoja lleva título y ✕ (la del kit) en vez del tirador, y no se cierra arrastrando. «Agent threads»
enseña una fila por agente, no una por sesión.

Sin pareja también, en `.potion/runs/1e37b64d…/`: el final de la pestaña Agent (`panel-agent-end-*`), el plan abierto
(`panel-plan-*`), la sesión vacía (`panel-empty-*-phone`) y la columna de escritorio (`panel-{agent,changes}-*-desktop`).
Las `chat-*` de J3 se han regenerado: su cabecera tiene ahora el botón del panel y, en el teléfono, botones de 34 px.

## Terminal (`panel-terminal-*`, `panel-task-*`, tarjeta b01d4c61)

Se regeneran con `cd web && bun run build && POTION_VISUAL_UPDATE=1 bunx playwright test e2e/visual-terminal.spec.ts`.
Datos: `web/e2e/visual/terminal-seed.ts`: una bash real del hub de prueba; las tareas se contestan en el WebSocket.

**Sin pareja** en `compose/` (encargo sin Gradle). Se han comparado a ojo con las capturas antiguas de Compose, de otro
tamaño y con otros datos: `docs/evidence/terminal/{terminal-movil,tareas-sidebar,tarea-salida}.png`.

| Estado | Teléfono claro | Teléfono oscuro | Tableta clara | Tableta oscura | Referencia Compose |
|---|---|---|---|---|---|
| panel-terminal | <img src="web/panel-terminal-light-phone.png" width="200"> | <img src="web/panel-terminal-dark-phone.png" width="200"> | <img src="web/panel-terminal-light-tablet.png" width="200"> | <img src="web/panel-terminal-dark-tablet.png" width="200"> | `terminal-movil.png`, `tareas-sidebar.png`: fondo #1e1e1e, mono de 13, barra de teclas en surface2, punto de color por tarea |
| panel-task | <img src="web/panel-task-light-phone.png" width="200"> | <img src="web/panel-task-dark-phone.png" width="200"> | <img src="web/panel-task-light-tablet.png" width="200"> | <img src="web/panel-task-dark-tablet.png" width="200"> | `tarea-salida.png`: título, píldora de estado y salida en mono de 12 |

Diferencias buscadas: los colores ANSI son más claros (el azul de Compose casi no se lee sobre #1e1e1e). La salida de una
tarea se abre en la misma pestaña con botón atrás, como el plan, en vez de un diálogo sobre la hoja, y su estado va
también en palabras. La tecla del teclado es un icono de trazo, no un emoji.

Sin pareja también, en `.potion/runs/b01d4c61…/`: Ctrl pulsado, sin hub, shell terminada, tarea ilegible y `less` en la
columna de escritorio. Las `panel-agent-*` y `panel-changes-*` se han regenerado: ahora hay tres pestañas.

## Environment (`panel-environment-*`, tarjeta a2e02b23)

Se regeneran con `cd web && bun run build && POTION_VISUAL_UPDATE=1 bunx playwright test e2e/visual-environment.spec.ts`.
Datos: `web/e2e/visual/environment-seed.ts` (el demo-app de `panel-seed.ts` con un script de tests, dos notas en la memoria
de Kai y un repo completo). Todo lo contesta el hub de prueba; cargando y con error se fuerzan en el WebSocket.

**Sin pareja**: no hay captura de Compose de esta vista y el encargo es sin Gradle. La referencia es su código.

| Estado | Teléfono claro | Teléfono oscuro | Tableta clara | Tableta oscura | Referencia Compose (código) |
|---|---|---|---|---|---|
| panel-environment | <img src="web/panel-environment-light-phone.png" width="200"> | <img src="web/panel-environment-dark-phone.png" width="200"> | <img src="web/panel-environment-light-tablet.png" width="200"> | <img src="web/panel-environment-dark-tablet.png" width="200"> | `EnvironmentView`: etiqueta al 25 % y valor con la ruta en mono, notas en `InsetCard`; `RepoHealthSection`: n/5, ✓/✕ en ok/err, detalle de 2 líneas y `SecondaryPill` «Harden repo» |

Diferencias buscadas: «Context» es la misma tarjeta de la pestaña Agent («26 %» junto a la barra y los tokens arriba), y
«Background tasks» usa la fila de hilo de esa pestaña, con la hora. El aviso de «Harden repo» ocupa el sitio del botón, en
vez de salir abajo, para no crear la tarjeta dos veces. Si el hub falla hay «Retry»; Compose se queda en «Checking…».

Sin pareja también, en `.potion/runs/a2e02b23…/`: el final de la pestaña (`environment-end-*`), cargando, con error, repo
completo, 360 px de ancho y la columna de escritorio con el aviso (`environment-harden-*-desktop`).

## Browser (`panel-browser-*`, tarjeta 41ef5f18)

Se regeneran con `cd web && bun run build && POTION_VISUAL_UPDATE=1 bunx playwright test e2e/visual-browser.spec.ts`.
Datos: `web/e2e/visual/browser-seed.ts`: el Chromium real del hub de prueba con una página local (su puerto cambia).

**Sin pareja** en `compose/` (encargo sin Gradle). Se ha comparado a ojo con la captura antigua de Android, de otra
página: `docs/evidence/browser/android-1-navegador-en-vivo.png`.

| Estado | Teléfono claro | Teléfono oscuro | Tableta clara | Tableta oscura | Referencia Compose |
|---|---|---|---|---|---|
| panel-browser | <img src="web/panel-browser-light-phone.png" width="200"> | <img src="web/panel-browser-dark-phone.png" width="200"> | <img src="web/panel-browser-light-tablet.png" width="200"> | <img src="web/panel-browser-dark-tablet.png" width="200"> | `BrowserView.kt`: barra, pantalla con radio sm y «Type into the page»; huecos de 8 |

Diferencias buscadas: los botones de la barra van sin relleno, como el resto del panel (en la captura antigua eran
negros y faltaba «Forward»); la pestaña activa de la página es la píldora del kit. La imagen sale a 1x, como en Compose.

Sin pareja también, en `.potion/runs/41ef5f18…/`: sin navegador, Chromium caído, dirección mala, sin hub, dos pestañas,
columna de escritorio y el visor con «Open in browser». Las demás `panel-*` se han regenerado: ahora hay cuatro pestañas.

## Visor de evidencia (`evidence-*`, tarjeta f5ec9002)

Se regeneran con `cd web && bun run build && POTION_VISUAL_UPDATE=1 bunx playwright test e2e/visual-evidence.spec.ts`.
Datos: `web/e2e/visual/evidence-seed.ts`: archivos reales servidos por el hub de prueba; cargando se fuerza en el WebSocket.

**Sin pareja**: no hay captura de Compose del visor y el encargo es sin Gradle. La referencia es su código.

| Estado | Teléfono claro | Teléfono oscuro | Tableta clara | Tableta oscura | Referencia Compose (código) |
|---|---|---|---|---|---|
| evidence-image | <img src="web/evidence-image-light-phone.png" width="200"> | <img src="web/evidence-image-dark-phone.png" width="200"> | <img src="web/evidence-image-light-tablet.png" width="200"> | <img src="web/evidence-image-dark-tablet.png" width="200"> | `EvidenceContent`: imagen entera (`ContentScale.Fit`) |
| evidence-log | <img src="web/evidence-log-light-phone.png" width="200"> | <img src="web/evidence-log-dark-phone.png" width="200"> | <img src="web/evidence-log-light-tablet.png" width="200"> | <img src="web/evidence-log-dark-tablet.png" width="200"> | mono de `bodySmall`, 200.000 caracteres como mucho |
| evidence-video | <img src="web/evidence-video-light-phone.png" width="200"> | <img src="web/evidence-video-dark-phone.png" width="200"> | <img src="web/evidence-video-light-tablet.png" width="200"> | <img src="web/evidence-video-dark-tablet.png" width="200"> | `OpenOutside`: icono y «Play video» en el reproductor del sistema |
| evidence-other | <img src="web/evidence-other-light-phone.png" width="200"> | <img src="web/evidence-other-dark-phone.png" width="200"> | <img src="web/evidence-other-light-tablet.png" width="200"> | <img src="web/evidence-other-dark-tablet.png" width="200"> | `OpenOutside`: icono de 48, nombre y «Open file» |
| evidence-error | <img src="web/evidence-error-light-phone.png" width="200"> | <img src="web/evidence-error-dark-phone.png" width="200"> | <img src="web/evidence-error-light-tablet.png" width="200"> | <img src="web/evidence-error-dark-tablet.png" width="200"> | solo el motivo, en rojo |

Diferencias buscadas: es un modal con ✕ sobre el detalle, no una pantalla con panel lateral (lo pidió el usuario; veredicto y
re-verificación quedan fuera). La imagen se ajusta al ancho y tiene zoom; el vídeo se reproduce dentro; el texto parte las
líneas largas en vez de desplazarse en horizontal, y avisa si está cortado; el error tiene «Try again».

Sin pareja también, en `.potion/runs/f5ec9002…/`: zoom, texto cortado, cargando, escritorio y 360 px.
