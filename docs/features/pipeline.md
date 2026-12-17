# Feature: pipeline en el tablero

## Propósito
Ver de un vistazo, en cada tarjeta del tablero, dónde está su pipeline (Build · Gates · Review · Done), cuántas veces se ha reintentado y si su worker está trabajando, sin abrir el detalle.

## Archivos
- `app/ui/.../board/PipelineStrip.kt`: la tira y el badge `↻n`.
- `app/ui/.../board/FeedbackLoop.kt`: `pipelineSteps`, `retries`, `retryLevel`; lógica pura.
- `app/ui/.../board/BoardTile.kt`: `CardTile` y `BoardLive` (sesiones y abrir chat).
- `app/ui/.../board/BoardRoute.kt` y `app/ui/.../app/NavScreen.kt`: le pasan las sesiones y la navegación al chat.
- `gpui/src/state/pipeline.rs`, `gpui/src/state/board_helpers.rs`, `gpui/src/ui/board/tile.rs`, `gpui/src/ui/board/detail_actions.rs`, `gpui/src/ui/board/evidence_viewer.rs`: `pipeline_steps`, `retries_count`, `PipelineStrip`, acciones del tablero (mover entre las 7 columnas, bloquear con motivo, asignar, pedir revisión, confirmar hecha, convertir en regla) y visor de evidencia a pantalla completa (imágenes grandes, logs con scroll, tablas TSV y veredicto) en GPUI.
- Web (la UI, 0054): `web/src/board/Board.tsx` (cabecera, vistas y chips de estado), `Tiles.tsx` (tile), `PipelineStrip.tsx`, `pipeline.ts` y `loop.ts` (lógica pura), `CardDetail.tsx` + `CardActions.tsx`, `CardSections.tsx`, `Gates.tsx`, `Evidence.tsx`, `EvidenceViewer.tsx` (visor, con `useEvidenceFile.ts` y `EvidenceImage.tsx`), `CardNotes.tsx`, `SteerCard.tsx`, `NewCardSheet.tsx`, `board.css`.
- Tests: `app/desktopApp/src/test/.../PipelineTest.kt`, `gpui/src/ui/board/board_test.rs`, `web/src/board/pipeline.test.ts`, `web/src/board/loop.test.tsx`, `web/e2e/board.spec.ts`, `web/e2e/evidence.spec.ts` y `web/e2e/visual-evidence.spec.ts` (visor), `web/e2e/visual-j2.spec.ts` (parejas `board-*` y `card-detail-*` de `docs/visual/comparacion.md`).

## Datos de prueba
- Hub de demo con `gates-proj`. La tarjeta "Login validates the email" tiene su gate `unit tests` (de turno) siempre rojo y `gateFailures = 3`, y su owner es Nova.
- Web, capturas contra Compose: `web/e2e/visual/compose-board.ts` («Drawer de personas» en curso con feature `drawer`, Kai y Vera, 3 evidencias y un FAIL tuyo; «Pantalla de login» en curso; «Pantalla de ajustes» en ready; «Notificaciones push con acciones» en backlog; cada una dos veces), más «Login validates the email» en curso con el gate de turno `unit tests` rojo, `gateFailures = 3`, salida del fallo, commit probado y dos pasadas previas (estados 2, 3 y W6 de gates).

- Web, visor de evidencia: `web/e2e/visual/evidence-seed.ts` (una tarjeta con cuerpo largo y seis archivos reales en el HOME del hub: captura de teléfono, log de 400 líneas, vídeo webm, zip, un log que no existe y un log de más de 200.000 caracteres).

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Sin empezar | Tarjeta en Backlog sin fallos | Sin tira. En Ready sí hay tira, con Build en `Ready` (pulso): está preparada para empezar |
| 2 | En curso, gates rojos | Un gate de turno falla | `pipeline_<id>`: Build azul, Gates rojo; texto "Turn · ✕ unit tests · 3× in a row" |
| 3 | Reintentos | `gateFailures` más FAILs desde el último PASS ≥ 1 | `retries` "↻n": ámbar de 1 a 2, rojo desde 3 |
| 4 | Owner trabajando | Sesión owner en Running | Mascota del owner con estado vivo en la fila de asignados |
| 5 | Clic en Build | Tocar "Build" | Abre el chat de la sesión owner |
| 6 | Clic en Gates, Review o Done | Tocar el nodo | Abre el detalle de la tarjeta (con la salida del gate) |
| 7 | Columna estrecha (< 290dp, p. ej. con el detalle abierto) | Abrir una tarjeta o encoger la ventana | Solo puntos unidos por una línea y el nombre del paso en foco (el primero sin hacer), en su color; ningún texto se parte. Evidencia: `docs/evidence/fase-d/pipeline/01-tira-compacta.png` |
| 8 | Acciones de tarjeta | Abrir el detalle de una tarjeta | Mover a cualquiera de las 7 columnas (al elegir Blocked pide motivo), aviso de rechazo si el hub niega un movimiento, `assign_btn` («Assign…»), `ask_review_btn` («Ask for review…» en Review), `mark_done_btn` («Mark done» en Verified, y también en Review cuando el último veredicto es PASS de un agente distinto del owner: el clic humano es la verificación y el hub registra «Confirmed done»), `verdict_rule` / `comment_rule` («Turn into rule») y `arena_chat_<id>` («Open chat») |
| 9 | Visor de evidencia (Compose y GPUI, congelados; en la web, W9) | Pulsar una evidencia en el detalle | `evidence_viewer` a ancho completo: imagen grande (`evidence_image`), log/texto con scroll (`evidence_text_scroll`, p. ej. `gates-passed-*.log` y `gates-failed-*.log`), tabla TSV (`evidence_table_scroll`), panel derecho con veredicto, re-verificación (`evidence_reverify`), tu veredicto (`verdict_pick` + `verdict_submit_btn`) y lista de archivos (`ev_file_row`) |
| 10 | La tira usa todo el ancho | Cualquier tarjeta con tira, ancha o estrecha | Los 4 pasos (`pipeline_step_<paso>`) se reparten a lo ancho de la tarjeta, de borde a borde del contenido, unidos por la línea. No sobra aire a la derecha. Evidencia: captura ancha y estrecha |
| 11 | Qué paso es | Pasar el ratón por un paso (GPUI) o mantenerlo pulsado (Android) | Tooltip `pipeline_step_tip` con el nombre y su estado: «Build · in progress», «Gates · 3 failed», «Review · waiting for a reviewer», «Done · pending» (en español: «Build · en curso», etc.) |
| 12 | Cada estado se mueve distinto | Tarjetas en cada situación | El paso **actual** se anima según lo que pasa (`pipeline_step_<paso>` con `activity`). Los pasos futuros quedan quietos y apagados. Ver «Actividad de un paso» |
| 13 | La tarjeta te necesita | Tarjeta en Verified (falta tu «Mark done»), o en Review con PASS de un agente distinto del owner (falta tu «Mark done» directo: «Confirm it's done»), o con una sesión suya esperando un permiso o una pregunta tuya | Contorno de 1,5 px en el color de aviso que respira despacio: su opacidad sube y baja en 2 s. Sin halo por fuera: la columna lo recortaba y dejaba un cuadrado detrás de la tarjeta, más la pastilla `card_needs_you` con el motivo: «Confirm it's done», «Permission pending», «Question for you». Al resolverlo, desaparecen |
| 14 | Tablero en una ventana pequeña | GPUI con la ventana a 900×700 y a 1100×800, con y sin detalle abierto; Android en el móvil | Las columnas no se aplastan: mantienen su ancho mínimo (≥ 260 px) y el tablero se desplaza en horizontal. Ningún texto se parte a media palabra ni se sale de la tarjeta. Con el detalle abierto y poco ancho, el detalle se superpone en vez de comprimir las columnas. Evidencia: capturas a esos tamaños |
| 15 | Sin PASS no hay done directo | En Review sin PASS, con FAIL como último veredicto, con PASS del owner, o siendo agente quien lo intenta | El hub rechaza review → done con motivo claro (`needs_human` si lo intenta un agente: «Only you can mark a card as done»; `needs_pass` en los demás casos) y la tarjeta se queda en Review |
| 16 | FAIL sin atender | Pedir review sin cambiar nada tras un FAIL del revisor | El hub rechaza el paso en el acto: «Hay un FAIL de <revisor> sin atender (<id>): cambia algo antes de volver a review»; la tarjeta se queda en curso y no se relanzan los gates. Con un commit nuevo, el paso se acepta y los gates vuelven a correr |

## Cómo se ve en la web (J2, como Compose)
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| W1 | Cabecera | Abrir `/board` | `screen_header` «Board» con `screen_back` (solo móvil), `env_selector` (menú propio, filtra por `environment` o `projectDir`) y `board_new` («+» redondo de 44) |
| W2 | Vistas y estados | Tablero con tarjetas | Fila de `SegmentChip`: `board_tab_<vista>` (< 700 px) o `board_chip_<vista>` (≥ 700 px) para Live, Backlog, Closed y Archived; debajo, `board_status_all` «All N» y `board_status_<estado>` «In progress N»… solo con los estados que tienen tarjetas en esa vista; tocar uno filtra |
| W3 | Tile | Cualquier tarjeta | `card_tile_<id>` sin borde (surface, radio 20, padding 16): título semibold a la izquierda y `card_status` con texto humano («In progress», nunca `in_progress`) a la derecha; `card_needs_you`; `card_feature` con icono de mapa; tira; `gate_summary`; abajo `card_assignees` (mascotas de 22 solapadas, el owner con su estado vivo) y `card_loop` («no evidence», «3 evidence · waiting review», «attempt 2 · 1 FAIL», o el motivo de bloqueo en ámbar). Toda la tarjeta abre el detalle |
| W4 | Selección múltiple | Vista Closed, tarjetas done/verified | `board_multiselect`: círculo propio (`role="checkbox"`), nunca un checkbox nativo; la elegida lleva contorno de 2 |
| W5 | Nueva tarjeta | Tocar `board_new` | Hoja `new_card_sheet`: `new_card_title`, `new_card_body`, `new_card_env` (menú propio) y `new_card_create` «Create card»; la tarjeta entra en Backlog y la vista salta a Backlog |
| W6 | Detalle | Abrir una tarjeta | `card_header`: `screen_back`, «id · carpeta» y `card_status`. Debajo, título de 24 en negrita, `card_assignees` con nombres, cuerpo, `gate_run` («Gates · deterministic», ✓/✕/arco por gate, re-run de 28), `gate_history`, arena, `feedback_loop` (Build · Verify · Review · Done en círculos de 32 y «Attempt 1: FAIL by You»), `feature_map` (✓ por tipo de evidencia), `evidence_section` (rejilla de tres `ev_file_row` de 96 de alto; tocar una abre el visor, W9), acciones, `agent_review` (`verdict_chip` PASS/FAIL/BLOCKED, «You · 8 min ago», motivo, `verdict_rule`), `steer_card` y `card_comments` (`comment_field` + `comment_send_btn`, `card.comment`) |
| W7 | Acciones | Detalle no archivado | Píldoras de 40: `card_move` «Move to…» con menú propio `card_move_menu` (`card_move_<estado>`, Verified y Done con su candado en texto), `ask_review_btn` → `review_picker`, `assign_btn` → `assign_picker` (la asignada marcada con ✓, `aria-selected`), `arena_chat_<id>` «Open chat». Blocked abre la hoja `block_sheet` con `blocked_reason_field` y `card_move_go` «Block» (desactivado sin motivo) |
| W8 | Acción principal | Verified / review con PASS ajeno, done o backlog, archivada | Abajo a todo lo ancho (52 de alto): `mark_done_btn`, `archive_btn` (en backlog abre `archive_sheet` con `archive_reason_field` y `archive_go`) o `unarchive_btn` |
| W9 | Visor de evidencia | Tocar una evidencia del detalle (`ev_file_row`) | Se abre encima `evidence_viewer` (hoja del kit: nombre del archivo y ✕ `kit_sheet_close`) y carga solo, sin botón «Open» ni bloque en línea. Hasta 480 px, a pantalla completa; más ancho, centrado sobre el fondo oscurecido. Se cierra con ✕, Esc, tocando fuera y con atrás (del navegador o del móvil); el detalle sigue en el mismo scroll. El foco no sale del visor y al cerrar vuelve a la evidencia |
| W10 | Visor: contenido | Según la extensión del archivo | Imagen: `evidence_image` ajustada al ancho; tocarla o pulsar `evidence_zoom` («Zoom in» / «Zoom out») la amplía y se desplaza por dentro. Texto (`.log`, `.txt`, `.md`, `.tsv`, `.json`, código…, y todo lo adjuntado como `log`): `evidence_text_scroll` en mono con scroll propio; pasados 200.000 caracteres, `evidence_truncated` «Showing the first 200,000 characters.». Vídeo: `evidence_video` con sus controles. Cualquier otro: solo `evidence_download` «Download» |
| W11 | Visor: cargando y error | Hub lento; archivo borrado, imagen rota o sin hub | `evidence_loading` (spinner). Con error, `evidence_error`: «Couldn't open this file», el motivo y `evidence_retry` «Try again», que pide un enlace nuevo. Si es un vídeo que el navegador no sabe reproducir, además «Download» |

## Actividad de un paso
Una función pura (`step_activity` en GPUI, `stepActivity` en Compose) decide la actividad del paso actual a partir de la tarjeta y del estado de sus sesiones. Cada actividad tiene su animación:

| Actividad | Cuándo | Animación |
|---|---|---|
| `Running` | Su sesión trabaja (Build con el owner en Running, Gates ejecutándose, Review con el revisor en Running) | Arco que gira alrededor del punto (spinner), 1 vuelta/s |
| `Waiting` | Le toca, pero espera a otro: en cola de su runtime, Review sin revisor trabajando, o Blocked | Tres puntitos que laten en secuencia bajo el punto, lentos (1,5 s) |
| `Ready` | Preparada para empezar (columna Ready: el siguiente paso es Build) | Pulso suave de la opacidad del anillo (1,6 s) |
| `Passed` | El paso acaba de pasar a hecho | Una sola vez: el punto se llena con un «pop» (escala 1 → 1,25 → 1 en 300 ms) |
| `Failed` | El paso acaba de fallar (gate rojo, FAIL) | Una sola vez: sacudida corta (3 oscilaciones en 400 ms) |
| `Idle` | Paso futuro, o hecho/fallado desde antes | Quieto |

Reglas (decisión 0043):
- Nada dura más de lo indicado y nada tapa texto.
- Las animaciones de una sola vez se disparan solo al ver el cambio, no al abrir el tablero.
- El spinner y la espera siguen mientras dure el estado.
- Cuando exista el modo lúdico, en «Off» solo quedan el spinner y el contorno de «te necesita» (sin brillo).

## Tablero sin spam (vista principal + backlog aparte + limpieza rápida; solo web)
- **Vista principal = lo vivo.** En móvil, el tablero tiene tres pestañas: `board_tab_live` (por defecto: `in_progress`, `review` y lo que espera al usuario —`card_needs_you`: permiso, pregunta o «Confirm it's done»—), `board_tab_backlog` (backlog + `ready`: lo pendiente de empezar) y `board_tab_closed` (`done` + `verified` + `blocked`, con enlace a la vista Archived). En escritorio, las mismas tres vistas como chips (`board_chip_live`, `board_chip_backlog`, `board_chip_closed`).
- **Backlog aparte.** Backlog y `ready` viven en su propio apartado: la pestaña `board_tab_backlog`, fuera de la vista principal. Abrirla enseña las tarjetas en backlog y en ready con el mismo tile; mover una tarjeta a backlog la saca de la vista principal.
- **Limpieza rápida.** Botones en el tablero (pestaña `board_tab_closed`): «Archivar terminadas» (`archive_done_btn`: `done` y `verified` —las `verified` pasan por «Mark done» dentro de la misma confirmación; las que no se pueden confirmar salen en `archive_skipped` con su motivo—; con `pr_merged` del hub, las `done` con PR sin fusionar no entran en el conteo; sin ese campo, entran todas, ver `archivo-de-tarjetas.md` límites) y «Archivar bloqueadas…» (`archive_blocked_btn`: **pendiente de cambio en el hub** —ver `archivo-de-tarjetas.md` límites—; sin ese cambio enseña `archive_blocked_na`, no archiva). Ambos piden confirmación (`archive_confirm` con el conteo) y ofrecen deshacer (`archive_undo`, snackbar 10 s). Selección múltiple (`board_multiselect`): marcar varias (`done`/`verified`) → «Archivar» las archiva de golpe (mismo confirm + deshacer).
- Datos de prueba: tarjeta en done con `pr_merged: true`, done con `pr_merged: false` (fuera del conteo cuando el hub manda el campo), verified con PASS ajeno (se confirma en el lote), verified sin PASS (sale en `archive_skipped`), tarjeta en backlog, tarjeta en `in_progress`.

| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| S1 | Vista viva (móvil) | Abrir el tablero en el móvil | Pestaña `board_tab_live`: `in_progress`, `review` y `card_needs_you` (una `verified` que espera tu «Confirm it's done» sale aquí y también en closed); nada de backlog, ready, done ni blocked |
| S2 | Backlog aparte | Tocar `board_tab_backlog` (chip `board_chip_backlog` en escritorio) | Lista de backlog + ready plegada aparte; la vista principal no la enseña |
| S3 | Archivar terminadas | En `board_tab_closed`, pulsar `archive_done_btn` | `archive_confirm` («¿Archivar N terminadas?»); al confirmar, las `done` salen del tablero y las `verified` se confirman (Mark done) y se archivan; las que no se pueden confirmar salen en `archive_skipped` («N no se pudieron archivar: <motivo>»); `archive_undo` devuelve las archivadas a `done` |
| S4 | Archivar bloqueadas | En `board_tab_closed`, pulsar `archive_blocked_btn` | Pendiente del cambio de hub (`archivo-de-tarjetas.md` límites): sin él, `archive_blocked_na` («Archivar bloqueadas necesita el cambio de hub (ver notas)») en vez de archivar |
| S5 | Selección múltiple | En `board_tab_closed`, marcar 2 `done` + 1 `verified` con PASS ajeno (`board_multiselect`) → Archivar | Un solo confirm las confirma (Mark done a la `verified`) y archiva las 3; `archive_undo` las devuelve |

Textos: Archive done / Archivar terminadas · Archive blocked… / Archivar bloqueadas… · Archive N done? / ¿Archivar N terminadas? · Undo / Deshacer · Blocked archiving needs the hub change (see notes) / Archivar bloqueadas necesita el cambio de hub (ver notas) · {n} could not be archived: {reason} / {n} no se pudieron archivar: {motivo}.

## Fuera de alcance
- Una pantalla de grafo aparte: el kanban ya es el grafo de etapas.
- Abrir el log del gate en Terminal desde el tablero: el detalle ya enseña la salida, y el chat tiene el botón.

## Archivo de tarjetas

Las tarjetas en done se archivan (a mano o por barrido a los 7 días, `board.archiveAfterDays`): salen del tablero y se ven en el filtro «Archived». Contrato completo en `docs/features/archivo-de-tarjetas.md`.
