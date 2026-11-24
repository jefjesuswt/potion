# 0029 — Pipeline en el tablero (Fase D1)

## Contexto

Con A–C los gates, la revisión y los reintentos funcionan, pero en el tablero solo se veía la columna y un resumen de gates. Para saber si una tarjeta estaba atascada había que abrirla.

## Decisión

- **Tira de pipeline en cada tile:** Build · Gates · Review · Done, con un punto de color por nodo (verde hecho, rojo fallido, azul en curso, gris pendiente).
  - Sale de `pipelineSteps(card)`, función pura junto a `loopSteps`.
  - Los gates son un nodo propio porque es lo que más falla.
  - No sale en tarjetas de Backlog o Ready sin fallos.
- **Badge `↻n`:** n = `gateFailures` más los FAIL desde el último PASS. Ámbar desde 1 y rojo desde 3, el mismo umbral que pausa los gates de turno en el hub.
- **Mascota viva del owner:** la persona dueña sale en la fila de asignados con el estado de su sesión (`BoardLive`, que también abre su chat).
- **Clics:** Build abre el chat del owner; el resto abre el detalle.
- El detalle y el chat muestran ahora también "n× in a row" (`GateRunCard(failures)`).
- `StepState.colors()` es compartido por la tira y por `FeedbackLoopCard`.

## Descartado

- **Una pantalla de grafo DAG:** repetiría las columnas del kanban.
- **Gates en rojo abren el log en Terminal desde el tablero:** el tablero no tiene panel Terminal, y el detalle ya muestra la salida. Se queda en el chat (0027).

## Consecuencias

- Sin cambios de protocolo.
- Feature map: `docs/features/pipeline.md`.
