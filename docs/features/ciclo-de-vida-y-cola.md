# Feature: ciclo de vida de las sesiones y cola de tarjetas

> Decisión: `docs/decisions/0053-ciclo-de-vida-y-cola.md` (propuesta). Amplía `sesiones.md` (listado y lectura) y `pipeline.md` (tira y acciones); no los duplica. Lo usan los verificadores (skill `verify-feature`).

## Propósito
Que las sesiones se cierren y archiven solas al terminar su trabajo, y que las tarjetas con dependencias arranquen y se revisen sin que el coordinador las empuje a mano. El tablero enseña qué espera a qué y por qué algo no arranca.

## Archivos
- Hub: `hub/src/board/board-service.ts` (`after`, regla `needs_deps`), `hub/src/board/card-rules.ts`, `hub/src/board/card-review.ts` (cierre tras veredicto, revisión automática), `hub/src/sessions/session-service.ts` (admisión al reanudar, runtime guardado, un solo pendiente), `hub/src/sessions/session-scheduler.ts` + `queue-drainer.ts` (reintento del arranque), `hub/src/sessions/session-queries.ts` (archivo), `hub/src/protocol/board.ts` (`after`), `hub/src/config/config.ts` (`sessions.idleCloseMin`).
- App y escritorio: lista de sesiones con archivadas (`session_list_archived`, filtros), chip `card_blocked_by`, tira en `Waiting`, avisos `card_queued`, `review_no_reviewer`.
- Tests: `hub/test/lifecycle-autoclose.test.ts`, `hub/test/card-deps.test.ts` (incluye el test de `b4de3052`: crear con runtime A, cambiar la persona a B, reanudar → usa A o error claro; y el de `45060ae2`: `stopped` en BD no cuenta en `LiveSessions`, la cola drena sola).

## Datos de prueba
- Hub de demo con `maxConcurrentSessions = 1` (runtime `claude`) y `sessions.idleCloseMin = 30`.
- Tres tarjetas: `A` (sin dependencias), `B` con `after: [A]`, `C` con `after: [B]`. Persona `kai` asignada en las tres.
- Una sesión de revisión sobre una tarjeta en `review` con `gateRun` en verde.
- Una sesión parada de hace 10 días y una parada de ayer.
- Una sesión creada con `runtime = claude` cuya persona ahora usa `opencode`.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Revisión que termina cierra su sesión | El revisor registra PASS/FAIL/BLOCKED | La tarjeta se mueve por veredicto y la sesión del revisor queda en `stopped`; su conversación se sigue leyendo |
| 2 | Worker que termina cierra su sesión | La tarjeta del worker llega a `verified` o `done` | Su `ownerSessionId` queda en `stopped`; aviso corto en el tablero («Kai's session stopped: card verified») |
| 3 | Reposo sin tarjeta se cierra solo | Sesión de worker en `idle` 30 min sin ser owner de nada abierto | Queda en `stopped`; las del coordinador, las sueltas y los chats del humano no se cierran solos; con permiso o pregunta pendiente no se toca |
| 4 | Archivadas plegadas | Abrir la lista con paradas de 10 días y de ayer | Solo la de ayer a la vista; fila `session_list_archived`: «Stopped · 1 — Show archived». Filtros `session_filter_active` / `session_filter_archived` |
| 5 | Escribir a una parada pasa por admisión | Mensaje a sesión `stopped`: con hueco reanuda; con el runtime lleno devuelve `capacity` | No revive directa sin hueco y no se encola; con hueco reanuda con su runtime guardado y al arrancar drena la cola |
| 6 | Reanuda con su runtime | Mensaje a sesión creada con Claude cuya persona ahora usa opencode | Arranca con Claude o error claro: «This session is claude; the persona now uses opencode. Open a new session.» Nunca `runtime_error` en bucle (bug `b4de3052`) |
| 7 | Un solo pendiente por worker | Dos `session.send` en `queue` seguidos a un worker en turno | El segundo se rechaza con `pending`: «There is already a queued message for this session; wait for the turn or use interrupt». El humano siempre puede escribir (bug `45060ae2`) |
| 8 | Dependencia visible | Abrir `B` con `A` sin terminar | Chip `card_blocked_by`: «Waiting for <título de A>»; tira con Build en `Waiting` (tres puntitos que laten) |
| 9 | Sin dependencias no sale de Ready | Mover `B` a `in_progress` con `A` sin cumplir | Se niega con `needs_deps`: «Waiting on <id>…»; al cumplir `A`, sale |
| 10 | Arranque automático | `A` llega a `done` con `B` en `ready` y `kai` asignado | El hub lanza a `kai` (`ownerSessionId` marcado, prompt con título, cuerpo y `after`); sin hueco, aviso `card_queued`: «Waiting for a claude slot» y reintenta en cada `drain` |
| 11 | `verified` vale para seguir | `A` en `verified` (PASS ajeno con evidencia) | `B` arranca igual; el `done` humano puede llegar después |
| 12 | Revisión automática | Tarjeta entra en `review` con gates en verde | El hub pide revisión a un revisor que no hizo el trabajo; sin revisor, aviso «No reviewer available; the card waits in review» y la tarjeta espera sin bloquearse |

## Textos
| en | es |
|---|---|
| Stopped · N — Show archived | Paradas · N — Mostrar archivadas |
| Waiting on <id>… | Esperando a <id>… |
| Waiting for <title> | Espera a <título> |
| <Name>'s session stopped: card verified | Sesión de <Name> detenida: tarjeta verificada |
| <Name>'s session stopped: card done | Sesión de <Name> detenida: tarjeta terminada |
| Waiting for a <runtime> slot | Esperando un hueco de <runtime> |
| This session is <runtime>; the persona now uses <other>. Open a new session. | Esta sesión es de <runtime>; la persona ahora usa <other>. Abre una sesión nueva. |
| There is already a queued message for this session; wait for the turn or use interrupt | Ya hay un mensaje en cola para esta sesión; espera al turno o usa interrupt |
| No reviewer available; the card waits in review | No hay revisor disponible; la tarjeta espera en revisión |

## Fuera de alcance
- Prioridades, fechas y planificación con horas (solo dependencias y FIFO por runtime).
- Cerrar worktrees o borrar ramas al archivar.
- Reintentos con backoff propio (lo reintenta cada `drain`).
- Historial de notificaciones de lo que se cerró o arrancó solo.
