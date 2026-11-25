# Feature: pipeline en el tablero

## Propósito
Ver de un vistazo, en cada tarjeta del tablero, dónde está su pipeline (Build · Gates · Review · Done), cuántas veces se ha reintentado y si su worker está trabajando, sin abrir el detalle.

## Archivos
- `app/ui/.../board/PipelineStrip.kt`: la tira y el badge `↻n`.
- `app/ui/.../board/FeedbackLoop.kt`: `pipelineSteps`, `retries`, `retryLevel`; lógica pura.
- `app/ui/.../board/BoardTile.kt`: `CardTile` y `BoardLive` (sesiones y abrir chat).
- `app/ui/.../board/BoardRoute.kt` y `app/ui/.../app/NavScreen.kt`: le pasan las sesiones y la navegación al chat.
- `gpui/src/state/pipeline.rs`, `gpui/src/ui/board/tile.rs`: `pipeline_steps`, `retries_count` y `PipelineStrip` en GPUI.
- Tests: `app/desktopApp/src/test/.../PipelineTest.kt`, `gpui/src/ui/board/board_test.rs`.

## Datos de prueba
- Hub de demo con `gates-proj`. La tarjeta "Login validates the email" tiene su gate `unit tests` (de turno) siempre rojo y `gateFailures = 3`, y su owner es Nova.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Sin empezar | Tarjeta en Backlog o Ready, sin fallos | Sin tira |
| 2 | En curso, gates rojos | Un gate de turno falla | `pipeline_<id>`: Build azul, Gates rojo; texto "Turn · ✕ unit tests · 3× in a row" |
| 3 | Reintentos | `gateFailures` más FAILs desde el último PASS ≥ 1 | `retries` "↻n": ámbar de 1 a 2, rojo desde 3 |
| 4 | Owner trabajando | Sesión owner en Running | Mascota del owner con estado vivo en la fila de asignados |
| 5 | Clic en Build | Tocar "Build" | Abre el chat de la sesión owner |
| 6 | Clic en Gates, Review o Done | Tocar el nodo | Abre el detalle de la tarjeta (con la salida del gate) |
| 7 | Columna estrecha (< 290dp, p. ej. con el detalle abierto) | Abrir una tarjeta o encoger la ventana | Solo puntos unidos por una línea y el nombre del paso en foco (el primero sin hacer), en su color; ningún texto se parte. Evidencia: `docs/evidence/fase-d/pipeline/01-tira-compacta.png` |

## Fuera de alcance
- Una pantalla de grafo aparte: el kanban ya es el grafo de etapas.
- Abrir el log del gate en Terminal desde el tablero: el detalle ya enseña la salida, y el chat tiene el botón.
