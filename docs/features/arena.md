# Feature: arena best-of-N

## Propósito
Lanzar 2 o 3 intentos de la misma tarjeta a la vez, cada uno en su worktree. Un juez los puntúa a ciegas y tú te quedas con el mejor; los demás se borran.

## Archivos
- `hub/src/board/arena-service.ts`: `ArenaService`. Abre la arena, pasa los gates de cada intento al acabar, lanza el juicio, y hace promote y discard.
- `hub/src/evals/blind-judge.ts`: `blindJudge`, el juicio a ciegas de 2 o 3 respuestas. Lo comparte con `EvalRunner`.
- `hub/src/gates/gate-service.ts`: `probe`, que corre los gates en una carpeta sin tocar la tarjeta.
- `hub/src/workspace/worktree-manager.ts`: `remove` borra el worktree y la rama.
- `hub/src/protocol/board.ts`: `Card.arena`, `Arena` y `ArenaAttempt`. Mensajes `card.arena.start`, `.promote` y `.discard`.
- `app/ui/.../board/ArenaSection.kt`: el botón "Arena…", el diálogo y la sección con los intentos.
- `app/ui/.../board/CardDetail.kt` y `BoardRoute.kt`: los conectan.
- `gpui/src/ui/board/arena.rs`, `gpui/src/ui/board/view_evidence.rs`: sección Arena, selector de personas, promote y discard en GPUI.
- Tests: `hub/test/arena.test.ts`, `app/desktopApp/src/test/.../ArenaTest.kt`, `gpui/src/ui/board/board_test.rs`.

## Datos de prueba
- Hub de demo con `gates-proj` y una tarjeta en Ready. Lanza la arena con 2 workers; el juez es la persona con rol `revisor`.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Se puede lanzar | Tarjeta en Backlog o Ready, sin arena abierta | Botón `arena_start` "Arena…" |
| 2 | Elegir personas | Tocar "Arena…" | Diálogo sin el coordinador; `arena_go` se activa con 2 o 3 |
| 3 | En marcha | Lanzarla | Sección "Arena · 0/2 done"; un `arena_attempt_<id>` por intento, cada uno con "Working…" y su rama `potion/<id>` |
| 4 | Un intento acaba | Fin de turno de su sesión | Ese intento muestra "Gates n/n ✓ · +x −y" o "✕ gate · +x −y" |
| 5 | Juicio | Acaban todos | "Arena · judging…" y luego "judge picks X"; nota "n/10" y motivo; el ganador con borde verde |
| 5b | Solo uno en verde (0044) | Un único intento con gates en verde | Sin juez: "Arena · only X passed the gates"; ese intento con borde verde y "The only attempt whose gates passed."; los rojos "Gates failed: not judged." |
| 5c | Ninguno en verde (0044) | Todos los intentos con gates en rojo | Sin juez ni ganador: "Arena · no attempt passed the gates"; sin "The judge didn't answer" |
| 6 | El juez falla | Respuesta sin JSON | "The judge didn't answer: …"; se puede elegir igual |
| 7 | Promote | "Keep this one" (`promote_<id>`) | La tarjeta pasa a In progress con ese owner; "kept X"; los demás worktrees y ramas se borran |
| 8 | Discard | "Discard all" (`arena_discard`) | "discarded"; todos los worktrees y ramas se borran |

## Fuera de alcance
- Hacer merge de la rama ganadora a main: es irreversible y lo decides tú. La rama se ve en el intento.
- Más de un turno por intento antes del juicio: si un intento necesita más, se le escribe desde su chat antes de que acaben todos.
