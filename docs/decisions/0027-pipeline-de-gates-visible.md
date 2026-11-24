# 0027 — Pipeline de gates visible: re-run, historial y log en el panel

## Contexto

Con 0026 los gates ya cierran el bucle, pero desde la UI no había forma de:

- volver a correr solo un gate;
- ver si el worker arregló un gate y rompió otro;
- leer una salida larga sin salir del chat.

## Decisión

- **`card.rerunGate {cardId, gate}`** corre solo ese gate del harness. La pasada queda con `only: <gate>` y no mueve la tarjeta. `gatesPassed` la rechaza para review, que exige la pasada completa.
- **`Card.gateHistory`** guarda las últimas 10 pasadas terminadas. `setGateRun` las añade al acabar.
- **En la UI:**
  - Cada fila de `GateRunCard` tiene ↻ (re-run).
  - En el chat, una fila con salida tiene además un botón que abre esa salida arriba del panel Terminal (`GateLog`).
  - El detalle de la tarjeta muestra "Previous runs" plegado, con qué cambió entre pasadas.

## Descartado

- **CI remoto vía `gh pr checks` como último nodo:** las tarjetas no saben su PR. Se hará cuando lo sepan.
- **"Open in diff" desde un `ruta:línea` de la salida:** el log en Terminal ya da el contexto. Se hará si se echa en falta.

## Consecuencias

Protocolo 0.16.0.
