# Feature: ciclo de vida de las sesiones y cola de tarjetas

> Decisión: `docs/decisions/0053-ciclo-de-vida-y-cola.md` (propuesta). Amplía `sesiones.md` (listado y lectura) y `pipeline.md` (tira y acciones); no los duplica. Lo usan los verificadores (skill `verify-feature`). Los estados se cumplen en Android y GPUI; donde una parte solo aplica a una plataforma, se dice en la fila.

## Propósito
Que las sesiones se cierren y archiven solas al terminar su trabajo, y que las tarjetas con dependencias arranquen y se revisen sin que el coordinador las empuje a mano. El tablero enseña qué espera a qué y por qué algo no arranca. Cuando una sesión hija se para o cae, el coordinador recibe el motivo en vez de enterarse a ciegas.

## Archivos
- Hub: `hub/src/board/board-service.ts` (`after`, regla `needs_deps`), `hub/src/board/card-rules.ts`, `hub/src/board/card-review.ts` (cierre tras veredicto, revisión automática), `hub/src/sessions/session-service.ts` (admisión al reanudar, runtime guardado, un solo pendiente, motivo de parada y reenvío si un kill se lleva el mensaje), `hub/src/sessions/stop-reason.ts` (motivo legible de cada parada), `hub/src/sessions/session-scheduler.ts` + `queue-drainer.ts` (reintento del arranque), `hub/src/sessions/session-queries.ts` (archivo), `hub/src/coordinator/coordinator-notifier.ts` (aviso al coordinador), `hub/src/protocol/board.ts` (`after`), `hub/src/protocol/hub-messages.ts` (`stopReason`, `stoppedAt`), `hub/src/config/config.ts` (`sessions.idleCloseMin`).
- App y escritorio: lista de sesiones con archivadas (`session_list_archived`, filtros), chip `card_blocked_by`, tira en `Waiting`, notas y errores con tag común en ambos clientes: `session_stopped_note`, `card_queued_note`, `review_no_reviewer_note`, `session_runtime_error`, `send_pending_error`, `send_capacity_error`, `card_needs_deps`, `card_after_cycle` (textos en la tabla de abajo; GPUI los pinta con `tr()`).
- Tests: `hub/test/lifecycle-autoclose.test.ts`, `hub/test/card-deps.test.ts` (incluye el test de `b4de3052`: crear con runtime A, cambiar la persona a B, reanudar → usa A o error claro; y el de `45060ae2`: `stopped` en BD no cuenta en `LiveSessions`, la cola drena sola), `hub/test/session-stop-reason.test.ts` (motivo y hora de la parada, aviso al coordinador, `session_stop` silencioso y steer en carrera con un kill).

## Datos de prueba
- Hub de demo con `maxConcurrentSessions = 1` (runtime `claude`) y `sessions.idleCloseMin = 30`.
- Tres tarjetas: `A` (sin dependencias), `B` con `after: [A]`, `C` con `after: [B]`. Persona `kai` asignada en las tres.
- Una sesión de revisión sobre una tarjeta en `review` con `gateRun` en verde.
- Una sesión parada de hace 10 días y una parada de ayer.
- Una sesión creada con `runtime = claude` cuya persona ahora usa `opencode`.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) | Android / GPUI |
|---|---|---|---|---|
| 1 | Revisión que termina cierra su sesión | El revisor registra PASS/FAIL/BLOCKED | La tarjeta se mueve por veredicto y la sesión del revisor queda en `stopped`; su conversación se sigue leyendo | Android: nota `session_stopped_note` en el transcript con el veredicto real («<Name>'s session stopped: FAIL recorded») / GPUI: la misma nota en el transcript (`tr()`) |
| 2 | Worker que termina cierra su sesión | La tarjeta del worker llega a `verified` o `done` | Su `ownerSessionId` queda en `stopped` | Android: nota `session_stopped_note` en el transcript («<Name>'s session stopped: card done»); la tira ya no marca owner trabajando (pipeline 4) / GPUI: lo mismo (`tr()`) |
| 3 | Reposo sin tarjeta se cierra solo | Sesión de worker en `idle` 30 min sin ser owner de nada abierto | Queda en `stopped`; las del coordinador, las sueltas y los chats del humano no se cierran solos; con permiso o pregunta pendiente no se toca | Android: la sesión sale de la lista visible y pasa a archivadas (`session_list_archived`) / GPUI: lo mismo |
| 4 | Archivadas plegadas | Abrir la lista con paradas de 10 días y de ayer | Solo la de ayer a la vista; fila `session_list_archived`: «Stopped · 1 — Show archived». Filtros `session_filter_active` / `session_filter_archived` (en la web solo dentro de archivadas y sin fila si no hay ninguna: `portada-y-shell.md` estado 8) | Android: fila plegable con ese tag y texto / GPUI: lo mismo (`tr()`) |
| 5 | Escribir a una parada pasa por admisión | Mensaje a sesión `stopped`: con hueco reanuda; con el runtime lleno devuelve `capacity` | No revive directa sin hueco y no se encola: el mensaje no se envía. Con hueco reanuda con su runtime guardado y al arrancar drena la cola | Android: con hueco se abre el chat; sin hueco el compositor muestra el error (`send_capacity_error`, «No free claude slot: your message was not sent. Try again later.») / GPUI: lo mismo (`tr()`) |
| 6 | Reanuda con su runtime | Mensaje a sesión creada con Claude cuya persona ahora usa opencode | Arranca con Claude o error claro (`session_runtime_error`): «This session is claude; the persona now uses opencode. Open a new session.» Nunca `runtime_error` en bucle (bug `b4de3052`) | Android: la sesión abre su chat, o el error con ese tag en el compositor / GPUI: lo mismo (`tr()`) |
| 7 | Un solo pendiente por worker | Dos `session.send` en `queue` seguidos a un worker en turno | El segundo se rechaza con `pending` (`send_pending_error`): «There is already a queued message for this session; wait for the turn or use interrupt». El humano siempre puede escribir (bug `45060ae2`) | Android: el rechazo se ve como error con ese tag en la sesión que lo mandó / GPUI: lo mismo |
| 8 | Dependencia visible | Abrir `B` con `A` sin terminar | Chip `card_blocked_by`: «Waiting for <título de A>»; tira con Build en `Waiting` (tres puntitos que laten) | Android: chip en la tarjeta y tira en `Waiting` (detalle y kanban) / GPUI: lo mismo |
| 9 | Sin dependencias no sale de Ready | Mover `B` a `in_progress` con `A` sin cumplir | Se niega con `needs_deps` (`card_needs_deps`): «Waiting on <id>…»; al cumplir `A`, sale | Android: el tablero muestra la negación con ese tag y texto / GPUI: lo mismo (`tr()`) |
| 10 | Arranque automático | `A` llega a `done` tras fusionar su PR, con `B` en `ready` y `kai` asignado | El hub lanza a `kai` (`ownerSessionId` marcado, prompt con título, cuerpo y `after`); sin hueco, nota `card_queued_note`: «Waiting for a claude slot» y reintenta en cada `drain` | Android: la nota con ese tag en la tarjeta; al arrancar, la tira y la mascota del owner (pipeline 2, 4) / GPUI: lo mismo |
| 11 | `verified` vale para seguir | `A` en `verified` (PASS ajeno con evidencia) | `B` arranca igual; el `done` humano puede llegar después | Android y GPUI: igual que el 10 |
| 12 | Revisión automática | Tarjeta entra en `review` con gates en verde | El hub pide revisión a un revisor que no hizo el trabajo; sin revisor, nota `review_no_reviewer_note`: «No reviewer available; the card waits in review» y la tarjeta espera sin bloquearse | Android: la nota con ese tag en el detalle de la tarjeta; con revisor, su sesión aparece trabajando (pipeline 4) / GPUI: lo mismo |
| 13 | Ciclo en `after` rechazado | Poner `after` que cierra un ciclo (`B` espera a `A` y `A` pasa a esperar a `B`) o que se incluye a sí misma | Se rechaza con `invalid` (`card_after_cycle`): «Dependencies can't include this card: it would close a cycle»; la tarjeta no cambia | Android: el tablero muestra el rechazo con ese tag y texto / GPUI: lo mismo (`tr()`) |
| 14 | Aviso al coordinador cuando una hija se para | Un worker con `parentSessionId` muere por error, kill/OOM, maxTurns o fin del proceso (no por `session_stop` del propio coordinador) | El coordinador recibe un mensaje `child_turn`: «[potion] «<título>» (<id>) stopped: killed (claude exited with code 137)». `sessions_list` y `session_status` devuelven `stopReason` y `stoppedAt`; el motivo se limpia al reanudar. Si muere con un steer/queue entregado y **sin su propio `turn_end`**, la sesión se relanza y el mensaje se reenvía sin duplicar el historial (la actividad del turno en curso no cuenta; un queue detrás de ese turno espera dos) | Web/hub: mensaje en el hilo del coordinador; API con `stopReason`/`stoppedAt` |

## Textos
| en | es |
|---|---|
| Stopped · N — Show archived | Paradas · N — Mostrar archivadas |
| Waiting on <id>… | Esperando a <id>… |
| Waiting for <title> | Espera a <título> |
| <Name>'s session stopped: card verified | Sesión de <Name> detenida: tarjeta verificada |
| <Name>'s session stopped: card done | Sesión de <Name> detenida: tarjeta terminada |
| <Name>'s session stopped: <verdict> recorded | Sesión de <Name> detenida: veredicto <veredicto> registrado |
| Waiting for a <runtime> slot | Esperando un hueco de <runtime> |
| No free <runtime> slot: your message was not sent. Try again later. | Sin hueco de <runtime>: tu mensaje no se envió. Inténtalo más tarde. |
| Dependencies can't include this card: it would close a cycle | Las dependencias no pueden incluir esta tarjeta: cerraría un ciclo |
| This session is <runtime>; the persona now uses <other>. Open a new session. | Esta sesión es de <runtime>; la persona ahora usa <other>. Abre una sesión nueva. |
| There is already a queued message for this session; wait for the turn or use interrupt | Ya hay un mensaje en cola para esta sesión; espera al turno o usa interrupt |
| No reviewer available; the card waits in review | No hay revisor disponible; la tarjeta espera en revisión |

## Fuera de alcance
- Prioridades, fechas y planificación con horas (solo dependencias y FIFO por runtime).
- Cerrar worktrees o borrar ramas al archivar.
- Reintentos con backoff propio (lo reintenta cada `drain`).
- Historial de notificaciones de lo que se cerró o arrancó solo.
