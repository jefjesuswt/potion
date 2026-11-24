# Feature: Gates deterministas en la UI

## Propósito
Ver si una tarjeta pasó la verificación determinista del harness (`.potion/harness.json`, decisión 0024) antes de la revisión del agente: qué gate corre, cuál falló y su salida.

## Archivos
- `app/ui/src/commonMain/kotlin/dev/potion/ui/board/GateRunView.kt` — `GateDots`, `GateRunCard`, `gateSummary`, `gateDuration`
- `app/ui/src/commonMain/kotlin/dev/potion/ui/board/BoardTile.kt` — puntos + resumen en la tarjeta
- `app/ui/src/commonMain/kotlin/dev/potion/ui/board/CardDetail.kt` — `GateRunCard` antes del feedback loop; los veredictos van en "Agent review"
- `app/shared/src/commonMain/kotlin/dev/potion/shared/protocol/Board.kt` — `GateRun`, `GateStep`, `GateStatus`
- tests: `app/desktopApp/src/test/kotlin/dev/potion/desktop/GateRunViewTest.kt`

## Datos de prueba
- Un proyecto con `.potion/harness.json` y una tarjeta en curso con owner. Mover a review lanza los gates.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse |
|---|---|---|---|
| 1 | Sin harness | Tarjeta sin `gateRun` | Nada de gates en tarjeta ni detalle |
| 2 | Corriendo | Mover a review | Tarjeta: puntos + "Gates n/total…"; detalle: spinner en el gate actual |
| 3 | Pasó | Todos en verde | "Gates n/n ✓"; la tarjeta pasa a review |
| 4 | Falló | Un gate sale ≠ 0 | Tarjeta: "✕ <gate>"; detalle: salida del gate abierta (clic en la fila la cierra) |
| 5 | Fin de turno | El worker acaba un turno con código cambiado y hay gates `on: ["turn"]` | "Turn · Gates n/total…"; si falla, "Turn · ✕ <gate>", la salida va a Evidence como log y al worker |
| 6 | Fallos seguidos | Falla varias pasadas | "✕ <gate> · n× in a row"; a las 3 los de fin de turno paran (comentario en la tarjeta) |

## Fuera de alcance
Editar el harness desde la UI (lo hace el coordinador con `harness_save`). Gates en el chat: ver la tarjeta del owner.
