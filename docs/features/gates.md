# Feature: Gates deterministas en la UI

## Propósito
Ver si una tarjeta pasó la verificación determinista del harness (`.potion/harness.json`, decisión 0024) antes de la revisión del agente: qué gate corre, cuál falló y su salida.

## Archivos
- `hub/src/gates/gate-runner.ts`, `hub/src/gates/gate-service.ts`, `hub/src/gates/worktree-guard.ts` — ejecución de gates, rechazo sobre worktree limpio y evidencia `log` (fallos y últimas 3 pasadas verdes por tarjeta)
- `hub/src/board/review-auto.ts` — revisión automática al entrar en review con gates en verde + aviso al coordinador con el resultado (tarjeta ac203f2d); `hub/src/board/card-review.ts` (`hasPending`); `hub/src/board/card-rules.ts` (`isGreenReview`, compartido); `hub/src/coordinator/coordinator-notifier.ts` (`coordinatorOf`, compartido)
- `hub/src/protocol/harness.ts` — `reviewers` opcional en `.potion/harness.json` (revisores por defecto en orden)
- `app/ui/src/commonMain/kotlin/dev/potion/ui/board/GateRunView.kt` — `GateDots`, `GateRunCard`, `gateSummary`, `gateDuration`
- `app/ui/src/commonMain/kotlin/dev/potion/ui/board/BoardTile.kt` — puntos + resumen en la tarjeta
- `app/ui/src/commonMain/kotlin/dev/potion/ui/board/CardDetail.kt` — `GateRunCard` antes del feedback loop; los veredictos van en "Agent review"
- `app/ui/src/commonMain/kotlin/dev/potion/ui/board/GateHistory.kt` — `GateHistory` ("Previous runs"), `gateChanges`
- `app/ui/src/commonMain/kotlin/dev/potion/ui/chat/ChatScreen.kt` — gates de las tarjetas de la sesión, con re-run y "abrir en terminal" (las filtra `ChatStateHolder` en `chat/ChatState.kt`)
- `app/ui/src/commonMain/kotlin/dev/potion/ui/panel/TerminalView.kt` — la salida del gate abierta, arriba (`gate_log`)
- `app/shared/src/commonMain/kotlin/dev/potion/shared/protocol/Board.kt` — `GateRun`, `GateStep`, `GateStatus`
- `gpui/src/state/pipeline.rs`, `gpui/src/ui/board/detail.rs`, `gpui/src/ui/board/tile.rs` — resumen, pasos, re-run e historial de gates en GPUI
- tests: `app/desktopApp/src/test/kotlin/dev/potion/desktop/GateRunViewTest.kt`, `gpui/src/ui/board/board_test.rs`, `hub/test/gates.test.ts`, `hub/test/review-auto.test.ts` (aviso en review + revisión automática, tarjeta ac203f2d)
- harness y scripts E2E del repo: `.potion/harness.json`, `hub/scripts/smoke-noclaude.ts`, `app/scripts/e2e-board.sh`
- Revisor por defecto: `.potion/harness.json` acepta `reviewers` (ids de persona en orden). Sin eso, la primera persona con rol revisor/verificador. Sin revisor, solo se avisa al coordinador.

## Datos de prueba
- Un proyecto con `.potion/harness.json` y una tarjeta en curso con owner. Mover a review lanza los gates.
- Revisor por defecto: `reviewers` en el harness (ids de persona en orden). Sin eso, la primera persona con rol revisor/verificador. El auto-review salta al autor; sin revisor, solo avisa.

## Gates funcionales (E2E) en Potion
Los gates estáticos son `invariants`, `hub typecheck` y `web typecheck` (cada turno) más `hub tests` y `web tests`, que solo corren con `on: ["review"]` (decisión de Pat al guardar el harness). No hay gates de Gradle (ahorran RAM): `app shared tests` (`./gradlew :shared:desktopTest -q`) se quitó del harness. Además `.potion/harness.json` incluye dos gates funcionales con `on: ["review"]`:
- `e2e hub smoke` (`hub/scripts/smoke-noclaude.ts`): levanta el hub real **sin Claude** (sin consumo de cuota) con un `POTION_HOME` temporal y comprueba por WebSocket `hello`, `personas.list`, `card.create`, `card.move` y `search.status`.
- `web e2e` (`bun run build && bunx playwright test`, `cwd: web`): compila la web y corre los specs de Playwright con navegador.

Los tests de GPUI y Compose siguen en el repo, pero ya no corren en cada tarjeta.

`app/scripts/e2e-desktop.sh` usa Claude Haiku y consume cuota, por lo que **no** forma parte de `.potion/harness.json` y se lanza a mano cuando hace falta verificar una sesión real contra Claude.

## Gates fuera del tablero (pre-push)
Los gates no corren en GitHub. Para los commits que no pasan por el tablero, `.githooks/pre-push` corre antes de cada push los gates de `on: ["turn"]` y `hub tests`. Tarda unos 7 s y usa el mismo runner que el hub (`hub/scripts/run-gates.ts`).
- Se activa solo al instalar el hub (`bun install` en `hub/` corre `prepare`, que hace `git config core.hooksPath .githooks`).
- A mano: `bun hub/scripts/run-gates.ts [--on turn|review] [--gate "<nombre>"]`. Sin filtros, corre todos los gates.
- En un caso puntual se salta con `git push --no-verify`.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse |
|---|---|---|---|
| 1 | Sin harness | Tarjeta sin `gateRun` | Nada de gates en tarjeta ni detalle |
| 2 | Corriendo | Mover a review | Tarjeta: puntos + "Gates n/total…"; detalle: spinner en el gate actual |
| 3 | Pasó | Todos en verde | "Gates n/n ✓"; la tarjeta pasa a review y se adjunta en Evidence un log `gates-passed-<startedAt>.log` con cada gate (nombre, comando, `exitCode`, duración y final de su salida); se conservan como mucho las 3 últimas pasadas verdes por tarjeta |
| 4 | Falló | Un gate sale ≠ 0 | Tarjeta: "✕ <gate>"; detalle: salida del gate abierta (clic en la fila la cierra); solo el gate que falló se adjunta como log en Evidence |
| 5 | Fin de turno | El worker acaba un turno con código cambiado y hay gates `on: ["turn"]` | "Turn · Gates n/total…"; si pasa, se adjunta `gates-passed-<startedAt>.log` en Evidence (máx. 3 verdes por tarjeta); si falla, "Turn · ✕ <gate>", la salida del gate fallido va a Evidence como log y al worker |
| 7 | Re-run | Icono ↻ de una fila (detalle o chat) | Corre solo ese gate: "Re-ran <gate> · …"; la tarjeta no se mueve (review exige todos) |
| 8 | Historial | Más de una pasada | "Previous runs (n)" plegado; abierto: puntos, hace cuánto, tipo (turn / only x) y qué cambió ("unit ✕→✓") |
| 10 | Worktree limpio | Pedir review con el worktree de la sesión sin cambios respecto a `origin/main` (ni commits ni archivos sin confirmar) | Se rechaza: «Los gates correrían sobre main sin tu cambio: trabaja en <worktree>»; la tarjeta se queda en curso y ningún gate corre |
| 11 | Commit probado | Cualquier pasada terminada | El `GateRun` guarda el `head` (commit) sobre el que corrió y si había cambios sin confirmar (`dirty`); lo muestra la web UI (0054, Compose y GPUI congelados) y el prompt del revisor lo cita para compararlo con el PR |
| 9 | Log en terminal | Icono de terminal en un gate con salida, en el chat | Se abre el panel Terminal con la salida del gate arriba |
| 6 | Fallos seguidos | Falla varias pasadas | "✕ <gate> · n× in a row"; a las 3 los de fin de turno paran (comentario en la tarjeta) |
| 12 | Aviso al entrar en review | La tarjeta entra en review con gates en verde | El coordinador (padre de la sesión owner, si sigue vivo) recibe un solo aviso `[potion] «<título>» (<id>) is now in review (gates passed). …` que dice el resultado de la automática: `Auto-review started with <persona>` (o `(queued: no free slot)`), `No default reviewer: ask a review with card_review.` o `Auto-review couldn't start: …`. Así no pide una segunda revisión |
| 13 | Revisión automática | La tarjeta entra en review con gates en verde y el proyecto tiene revisor por defecto | El hub lanza `card_review` firmando como el coordinador (como un `card_review` suyo) con el primer revisor que no sea el autor: `reviewers` de `.potion/harness.json` (ids en orden) o, sin eso, la primera persona con rol revisor/verificador en cualquier mayúscula. Sin revisor, solo avisa. Sin hueco, la sesión queda encolada; si ni encolar se puede, queda un comentario y el coordinador la pide a mano |

## Fuera de alcance
Editar el harness desde la UI (lo hace el coordinador con `harness_save`). Gates en el chat: ver la tarjeta del owner.
