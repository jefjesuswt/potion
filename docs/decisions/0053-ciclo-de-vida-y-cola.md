# 0053 · Ciclo de vida de las sesiones y cola de tarjetas con dependencias

**Estado:** propuesta · 2026-12-06

## Contexto

El 2026-12-05 el coordinador pasó el día haciendo a mano lo que el hub ya sabe decidir:

- Hay 25 sesiones paradas en la lista. Las sesiones se quedan abiertas o en reposo después de acabar y el coordinador las cierra una a una.
- El coordinador espera a cada merge o veredicto y lanza a mano la siguiente tarjeta; también pide a mano cada revisión.
- Dos bugs de sesiones están abiertos y se cruzan con esto:
  - `b4de3052`: al reanudar se usa el runtime actual de la persona, no el guardado en la sesión → `runtime_error` en bucle.
  - `45060ae2`: una sesión marcada `stopped` en la BD seguía contando en `LiveSessions` y bloqueaba la cola; además, mensajes encolados que se contradicen causaron retrabajo.
- Piezas que ya existen y se reutilizan (no se reinventan):
  - Admisión y cola: `hub/src/sessions/session-scheduler.ts`, `session-queue.ts`, `queue-drainer.ts`, `capacity-guard.ts` (decisión 0017).
  - Tablero y reglas: `hub/src/board/board-service.ts`, `card-rules.ts`, `card-review.ts` (decisiones 0008, 0019, 0024).
  - El coordinador solo controla a las sesiones que lanzó (`parentSessionId`, 0008); el revisor no puede ser el autor (`hasIndependentPass`, 0019/0024).

Esta tarjeta es solo documentación; el código va en las tarjetas de implementación.

## Decisión

### 1. Cierre automático de sesiones

- **Sesión de revisión:** `CardReview.settle()` registra el veredicto (`submitVerdict`) y después detiene la sesión del revisor (`session.stop`, que drena la cola). La nota lleva el veredicto real (`session_stopped_note`: «<Name>'s session stopped: <verdict> recorded»), no un «verified» genérico que sería falso con FAIL o BLOCKED. La conversación se conserva; si el humano sigue escribiendo en esa sesión, no se cierra (hay actividad posterior al veredicto).
- **Sesión del worker:** cuando su tarjeta llega a `verified` o `done` (`board.changed`), el hub detiene su `ownerSessionId` (si sigue viva). Punto único: el mismo sitio que hoy mueve la tarjeta por veredicto.
- **Reposo sin tarjeta abierta (solo worker y revisor):** una sesión `idle` de una persona con rol `worker` o revisor, durante más de `N` minutos sin ser owner de ninguna tarjeta abierta (`in_progress`/`review`), se detiene sola. `N = sessions.idleCloseMin`, por defecto 30, configurable en `config.yaml`. Nunca se cierran solas: las sesiones del coordinador, las sueltas (`kind: "loose"`) ni los chats del humano, aunque no tengan tarjeta; una sesión con permiso o pregunta pendiente tampoco se toca.
- Cerrar nunca borra: el registro queda en `stopped` con su historial, y la UI lo archiva (apartado 2). Nada de esto toca `harness.json` ni los gates.

### 2. Archivo en la UI (las paradas no saturan la lista)

- La lista de sesiones enseña por defecto las vivas, en cola y las paradas recientes (≤ 7 días). Las paradas más viejas o cerradas por el autocierre se pliegan bajo una fila `session_list_archived`: «Stopped · N — Show archived».
- Filtros: `session_filter_active`, `session_filter_archived`. Abrir una archivada la lee igual; escribirle la trata el apartado 3 (admisión + runtime guardado).
- Test tags: `session_row_<id>`, `session_list_archived`, `session_filter_archived`.

### 3. Escribir a una sesión parada: por admisión y con su runtime

Causa de los bugs `b4de3052` y `45060ae2`, así que va normado:

- `session.send` / `session.interrupt` a una sesión en `stopped`/`error` pasa por `QueueDrainer.admit` con el **runtime guardado en la sesión** (`record.runtime`), nunca el actual de la persona. Con hueco, reanuda en el acto; sin hueco, devuelve `capacity` y no se encola (quien llama reintenta o espera al `drain`). No revive procesos por la puerta de atrás.
- Reanuda con el **runtime y modelo guardados** en la sesión. Si ese runtime ya no está instalado, error claro y estable: «Esta sesión es de Claude; la persona ahora usa opencode. Abre una sesión nueva.» (texto exacto en el feature map).
- `session.send` a una sesión en `queued` sigue rechazado como hoy (ya lo hace `SessionService.send`).
- **Un solo mensaje pendiente por sesión de worker** (`45060ae2`): si la sesión está en `running`/`waiting_permission` y ya hay un `user_message` pendiente desde el último `turn_end`, otro `session.send` en modo `queue` se rechaza con `pending` (`send_pending_error`, texto en el feature map). Excepción: el humano (`actor.kind === "human"`) siempre puede escribir; el límite es para sesiones que se hablan entre sí.

### 4. Dependencias explícitas entre tarjetas

- `Card` gana `after: string[]` (ids de tarjeta, por defecto `[]`). Validación al crear/editar: sin auto-referencia y sin ciclos (el cierre que pasara por la propia tarjeta se rechaza con `invalid`, `card_after_cycle`, texto en el feature map, estado 13).
- Visible en el tablero: chip `card_blocked_by` con «Espera a <título>» por cada dependencia sin cumplir, y la tira de pipeline deja Build en `Waiting` (decisión 0043: tres puntitos que laten).
- Regla: una tarjeta con dependencias sin cumplir no sale de `ready` hacia `in_progress` (nuevo código `needs_deps`: «Waiting on <id>…»). El movimiento manual del humano la puede forzar solo llevándola de vuelta a `backlog` y quitando la dependencia; no hay bypass silencioso.

### 5. Arranque automático

- El hub escucha `board.changed`. Si una tarjeta está en `ready`, tiene al menos una persona en `assignees`, no tiene `ownerSessionId` vivo y **todas** sus dependencias están cumplidas, lanza la primera persona de `assignees` con `session.start({ personaId, projectDir: card.projectDir, title: card.title, text: prompt })`.
- **Dependencia cumplida** = la tarjeta está en `done` (solo la marca el humano, así que implica PR fusionado si lo había) o en `verified` (permite arrancar la siguiente en paralelo mientras se confirma el `done`). No hay un tercer estado «PR fusionado» en el hub porque el hub no ve el merge: el flujo del tablero es fusionar el PR y que el humano marque `done`, así que `done` ya significa «su PR está fusionado». El estado 10 lo prueba: `A` llega a `done` tras fusionar y `B` arranca.
- **Capacidad por runtime** (0017): el arranque pasa por la admisión con el runtime de la persona. Sin hueco, la tarjeta se queda en `ready` con nota `card_queued_note` («Waiting for a <runtime> slot», texto en el feature map) y se reintenta en cada `drain` (fin de turno, cierre, hueco libre). No se crean sesiones fantasma.
- Idempotencia: el arranque marca `ownerSessionId`; si ya hay uno vivo, no se lanza otra. El prompt incluye título, cuerpo, feature map y dependencias (`after` con su estado), para que el worker no trabaje a ciegas.
- `after` viaja en el protocolo (`card.create` / `card.update`, SPEC §11). Clientes viejos lo ignoran y ven la tarjeta normal.

### 6. Revisión automática

- Al entrar una tarjeta en `review` con `gateRun` en verde y sin veredicto posterior, el hub pide la revisión solo (`CardReview.request`) a una persona con rol revisor que **no** hizo el trabajo (ni owner ni autor de la tarjeta), sin esperar al coordinador. Sin revisor disponible: nota `review_no_reviewer_note` al coordinador y la tarjeta espera; no se bloquea nada.
- Idempotencia: una revisión por cada entrada en `review` (si vuelve a `in_progress` y regresa, se puede pedir otra).

### 7. Qué sigue haciendo el coordinador y qué deja de hacer

Deja de hacer (lo hace el hub): cerrar sesiones a mano, esperar a cada merge o veredicto para lanzar la siguiente, pedir cada revisión a mano, reintentar colas atascadas.

Sigue haciendo: partir el trabajo en tarjetas y sus dependencias, asignar personas, resolver bloqueos (`blocked` con motivo) y contradicciones entre mensajes, vigilar las notas (`card_queued_note`, `review_no_reviewer_note`, `send_pending_error`), dar el `done` humano y convertir fallos en reglas. El `done` sigue siendo solo humano (`needs_human`, 0008).

## Consecuencias

- Las 25 paradas dejan de tapar la lista sin perder historial; el autocierre usa el `stop` que ya drena la cola.
- El arreglo de `b4de3052` y `45060ae2` queda normado antes de picarlo: admisión con runtime guardado, error claro si falta, un solo pendiente por worker.
- El arranque y la revisión automáticos solo actúan en `ready`/`review` con condiciones cumplidas; con clientes o nodos viejos degradan a lo de hoy (sin línea, sin arranque) en vez de romper.
- Riesgo: un `after` mal puesto para el tablero entero. Lo mitiga que el grafo se valida (sin ciclos), se ve en el tablero y el humano puede devolver a `backlog`.

## Fuera de esta versión

- Prioridades, fechas o planificación con horas: solo dependencias y orden FIFO por runtime (lo que ya sabe `SessionQueue`).
- Cerrar worktrees o borrar ramas al archivar: las ramas las siguen borrando la arena (0031) o el humano.
- Reintentos con backoff del arranque automático: lo reintenta cada `drain`, sin temporizador propio.
- Adjuntar el `origin` del arranque (qué lo lanzó) más allá del `actor` sesión del hub.
